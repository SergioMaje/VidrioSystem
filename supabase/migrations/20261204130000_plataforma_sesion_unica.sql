-- Panel superadmin: una sola sesión abierta a la vez.
--
-- La última que entra gana: al abrir el panel (ya con el 2FA), la app llama a
-- plataforma_tomar_sesion() y esa sesión queda como «la activa». Desde ese momento
-- todas las funciones del panel (pasan por plataforma_requiere_aal2) y el «ver como»
-- rechazan cualquier otra sesión del mismo superadmin con SESION_REEMPLAZADA; la app
-- del otro aparato lo nota, cierra su sesión local y vuelve a pedir contraseña y código.
--
-- Tomar el panel desde otro aparato exige un código de 2FA de los últimos 10 minutos:
-- una sesión vieja (o robada) no puede recuperarlo solo con recargar la página.
--
-- Se hace en la base y no con «Single session per user» de Supabase Auth porque esa
-- opción es solo del plan Pro, vale para TODOS los usuarios (sacaría a los vendedores
-- que usan celular y computador) y solo corta la sesión vieja al renovar el token.

alter table public.plataforma_admins
  add column if not exists sesion_activa uuid,
  add column if not exists sesion_desde timestamptz;

-- Id de la sesión de Supabase Auth de esta petición (claim `session_id` del JWT, firmado).
create or replace function public.plataforma_sesion_actual()
returns uuid
language sql stable
set search_path = public
as $$
  select nullif(auth.jwt()->>'session_id', '')::uuid;
$$;

-- ¿Esta sesión es la que tiene el panel?
create or replace function public.plataforma_sesion_vigente()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.plataforma_admins
    where user_id = auth.uid()
      and sesion_activa is not null
      and sesion_activa = public.plataforma_sesion_actual()
  );
$$;

-- Guarda central de todo el panel: ahora también exige ser la sesión activa.
create or replace function public.plataforma_requiere_aal2()
returns void
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden usar este panel';
  end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    raise exception 'MFA_REQUERIDO: confirma tu código de verificación en dos pasos';
  end if;
  if not public.plataforma_sesion_vigente() then
    raise exception 'SESION_REEMPLAZADA: el panel se abrió en otro dispositivo';
  end if;
end;
$$;

-- La llama la app al abrir el panel. Sin cambios si esta sesión ya es la activa.
create or replace function public.plataforma_tomar_sesion()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_sesion uuid := public.plataforma_sesion_actual();
  v_antes uuid;
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden usar este panel';
  end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    raise exception 'MFA_REQUERIDO: confirma tu código de verificación en dos pasos';
  end if;
  if v_sesion is null then
    raise exception 'Sesión sin identificador: vuelve a iniciar sesión';
  end if;

  select sesion_activa into v_antes
  from public.plataforma_admins
  where user_id = auth.uid()
  for update;

  if v_antes = v_sesion then
    return;
  end if;

  -- Quitarle el panel a otra sesión pide un código reciente (recién entraste con él).
  if v_antes is not null
     and coalesce(public.plataforma_ultimo_codigo() < now() - interval '10 minutes', true) then
    raise exception 'CODIGO_REQUERIDO: el panel está abierto en otro dispositivo; vuelve a entrar con tu código';
  end if;

  -- El modo sudo y el «ver como» eran de la otra sesión: no pasan a esta.
  update public.plataforma_admins
  set sesion_activa = v_sesion, sesion_desde = now(), sudo_hasta = null, empresa_vista = null
  where user_id = auth.uid();

  if v_antes is not null then
    perform public.plataforma_auditar('sesion_reemplazada', null, 'Abrió el panel en otro dispositivo; la sesión anterior se cerró');
  end if;
end;
$$;

-- Al cerrar sesión: solo la sesión activa apaga el sudo y suelta el panel. Una sesión
-- ya reemplazada que cierra no debe tocar lo de la nueva.
create or replace function public.plataforma_terminar_sudo()
returns void
language sql security definer
set search_path = public
as $$
  update public.plataforma_admins
  set sudo_hasta = null, sesion_activa = null, sesion_desde = null
  where user_id = auth.uid()
    and sesion_activa = public.plataforma_sesion_actual();
$$;

-- «Ver como» también exige ser la sesión activa.
create or replace function public.current_empresa_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select case
    when pa.empresa_vista is not null then
      case
        when current_setting('transaction_read_only') = 'on' and coalesce(auth.jwt()->>'aal', '') = 'aal2'
             and pa.sesion_activa = public.plataforma_sesion_actual()
        then pa.empresa_vista
      end
    else (
      select u.empresa_id
      from public.usuarios u
      join public.empresas e on e.id = u.empresa_id
      where u.id = auth.uid() and u.activo and e.activa
    )
  end
  from (select 1) uno
  left join public.plataforma_admins pa on pa.user_id = auth.uid();
$$;

create or replace function public.get_user_rol()
returns public.rol_usuario
language sql stable security definer
set search_path = public
as $$
  select case
    when pa.empresa_vista is not null then
      case
        when current_setting('transaction_read_only') = 'on' and coalesce(auth.jwt()->>'aal', '') = 'aal2'
             and pa.sesion_activa = public.plataforma_sesion_actual()
        then 'admin'::public.rol_usuario
      end
    else (select u.rol from public.usuarios u where u.id = auth.uid())
  end
  from (select 1) uno
  left join public.plataforma_admins pa on pa.user_id = auth.uid();
$$;

revoke execute on function public.plataforma_sesion_actual() from public, anon;
revoke execute on function public.plataforma_sesion_vigente() from public, anon;
grant execute on function public.plataforma_sesion_vigente() to authenticated;
revoke execute on function public.plataforma_tomar_sesion() from public, anon;
grant execute on function public.plataforma_tomar_sesion() to authenticated;
