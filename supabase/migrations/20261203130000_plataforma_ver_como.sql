-- «Ver como vidrieria», solo lectura, para los administradores de la plataforma.
--
-- El superadmin elige una vidrieria en su panel y la app le muestra los datos de esa
-- vidrieria con las mismas pantallas de siempre. No puede cambiar nada, y eso lo
-- garantiza la base, no la pantalla:
--
--   PostgREST corre las lecturas (GET y funciones STABLE) en una transaccion READ ONLY
--   y las escrituras (POST/PATCH/DELETE y funciones VOLATILE) en una de lectura y
--   escritura. Se comprobo en local el 2026-12-03. Asi que mientras el superadmin esta
--   "viendo", current_empresa_id() devuelve la vidrieria vista SOLO en transacciones de
--   solo lectura, y null en las de escritura: el RLS y todas las RPC que escriben ven
--   "sin empresa" y fallan. Todas las RPC de escritura de la app son VOLATILE (default).

alter table public.plataforma_admins
  add column if not exists empresa_vista uuid references public.empresas(id) on delete set null;

-- ── Vidrieria y rol efectivos ────────────────────────────────────────────────

create or replace function public.current_empresa_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select case
    -- Superadmin viendo una vidrieria: solo para leer.
    when pa.empresa_vista is not null then
      case when current_setting('transaction_read_only') = 'on' then pa.empresa_vista end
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

-- Viendo, el superadmin lee como admin (para ver tambien Trabajadores, Configuracion…);
-- en escritura no tiene rol.
create or replace function public.get_user_rol()
returns public.rol_usuario
language sql stable security definer
set search_path = public
as $$
  select case
    when pa.empresa_vista is not null then
      case when current_setting('transaction_read_only') = 'on' then 'admin'::public.rol_usuario end
    else (select u.rol from public.usuarios u where u.id = auth.uid())
  end
  from (select 1) uno
  left join public.plataforma_admins pa on pa.user_id = auth.uid();
$$;

-- ── Entrar y salir de una vidrieria ──────────────────────────────────────────

-- p_empresa_id null = volver al panel.
create or replace function public.plataforma_ver_empresa(p_empresa_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden ver otras vidrierias';
  end if;

  if p_empresa_id is not null and not exists (select 1 from public.empresas where id = p_empresa_id) then
    raise exception 'La vidrieria no existe';
  end if;

  update public.plataforma_admins set empresa_vista = p_empresa_id where user_id = auth.uid();
end;
$$;

-- La vidrieria que esta viendo el superadmin (ninguna fila si no esta viendo ninguna).
create or replace function public.plataforma_empresa_vista()
returns table (id uuid, nombre text, activa boolean)
language sql stable security definer
set search_path = public
as $$
  select e.id, e.nombre, e.activa
  from public.plataforma_admins pa
  join public.empresas e on e.id = pa.empresa_vista
  where pa.user_id = auth.uid();
$$;

revoke execute on function public.plataforma_ver_empresa(uuid) from public, anon;
revoke execute on function public.plataforma_empresa_vista() from public, anon;
grant execute on function public.plataforma_ver_empresa(uuid) to authenticated;
grant execute on function public.plataforma_empresa_vista() to authenticated;
