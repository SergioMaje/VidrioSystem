-- Cuentas de usuario y panel de la plataforma.
--
-- Las vidrierias y sus cuentas las dan de alta Roman y Sergio (no hay registro publico).
-- Esta migracion agrega:
--   1. `usuarios.debe_cambiar_password`: quien recibe una contrasena temporal (alta por
--      script, por el admin de su vidrieria o restablecida) la cambia al primer ingreso.
--   2. `plataforma_admins`: los duenos del sistema. Ven todas las vidrierias en /plataforma.
--   3. Funciones de lectura del panel (resumen por vidrieria, actividad diaria, usuarios)
--      y activar/desactivar una vidrieria. Todas verifican es_admin_plataforma() adentro.

-- ── 1. Cambio de contrasena obligatorio ──────────────────────────────────────

-- Las cuentas que ya existen no se fuerzan: su contrasena ya la eligieron ellos.
alter table public.usuarios
  add column if not exists debe_cambiar_password boolean not null default false;

-- Las que se creen de aqui en adelante nacen con contrasena temporal.
alter table public.usuarios alter column debe_cambiar_password set default true;

-- La app la llama despues de supabase.auth.updateUser({ password }). Solo toca la fila
-- propia; un usuario no puede volver a ponerse la marca a otro.
create or replace function public.marcar_password_cambiada()
returns void
language sql security definer
set search_path = public
as $$
  update public.usuarios set debe_cambiar_password = false where id = auth.uid();
$$;

revoke execute on function public.marcar_password_cambiada() from public, anon;
grant execute on function public.marcar_password_cambiada() to authenticated;

-- ── 2. Administradores de la plataforma ──────────────────────────────────────

-- Sin politicas: nadie la lee por la API. Se consulta solo por es_admin_plataforma().
-- Se llena a mano desde el SQL Editor (ver docs/CUENTAS.md); no lleva correos en el repo.
create table if not exists public.plataforma_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.plataforma_admins enable row level security;
-- RLS sin politicas ya no devuelve filas; ademas se quitan los permisos para que ni
-- siquiera se pueda consultar desde la API.
revoke all on public.plataforma_admins from anon, authenticated;

create or replace function public.es_admin_plataforma()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.plataforma_admins where user_id = auth.uid());
$$;

revoke execute on function public.es_admin_plataforma() from public, anon;
grant execute on function public.es_admin_plataforma() to authenticated;

-- ── 3. Panel de la plataforma ────────────────────────────────────────────────

-- Una fila por vidrieria con sus cifras. "Ultima actividad" es la mas reciente entre
-- cotizaciones, movimientos de caja y el ultimo ingreso de cualquiera de sus usuarios.
create or replace function public.plataforma_resumen_empresas()
returns table (
  id uuid,
  nombre text,
  activa boolean,
  created_at timestamptz,
  usuarios_activos bigint,
  usuarios_total bigint,
  clientes bigint,
  cotizaciones_total bigint,
  cotizaciones_30d bigint,
  vendidas_30d bigint,
  valor_vendido_30d numeric,
  ultimo_ingreso timestamptz,
  ultima_actividad timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden ver este panel';
  end if;

  return query
  select
    e.id,
    e.nombre,
    e.activa,
    e.created_at,
    (select count(*) from public.usuarios u where u.empresa_id = e.id and u.activo),
    (select count(*) from public.usuarios u where u.empresa_id = e.id),
    (select count(*) from public.clientes c where c.empresa_id = e.id),
    (select count(*) from public.cotizaciones c where c.empresa_id = e.id),
    (select count(*) from public.cotizaciones c
      where c.empresa_id = e.id and c.created_at >= now() - interval '30 days'),
    (select count(*) from public.cotizaciones c
      where c.empresa_id = e.id and c.estado = 'vendida'
        and coalesce(c.fecha_aprobacion, c.updated_at) >= now() - interval '30 days'),
    (select coalesce(sum(c.total), 0) from public.cotizaciones c
      where c.empresa_id = e.id and c.estado = 'vendida'
        and coalesce(c.fecha_aprobacion, c.updated_at) >= now() - interval '30 days'),
    ingreso.ultimo,
    greatest(
      ingreso.ultimo,
      (select max(c.created_at) from public.cotizaciones c where c.empresa_id = e.id),
      (select max(m.created_at) from public.caja_movimientos m where m.empresa_id = e.id)
    )
  from public.empresas e
  cross join lateral (
    select max(au.last_sign_in_at) as ultimo
    from public.usuarios u
    join auth.users au on au.id = u.id
    where u.empresa_id = e.id
  ) ingreso
  order by e.created_at;
end;
$$;

-- Cotizaciones creadas y vendidas por dia (hora de Colombia) en toda la plataforma, con
-- los dias sin movimiento en 0.
create or replace function public.plataforma_actividad_diaria(p_dias integer default 30)
returns table (dia date, cotizaciones bigint, vendidas bigint)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_dias integer := least(greatest(coalesce(p_dias, 30), 1), 365);
  v_hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden ver este panel';
  end if;

  return query
  with dias as (
    select (v_hoy - g)::date as dia from generate_series(0, v_dias - 1) g
  ),
  creadas as (
    select (c.created_at at time zone 'America/Bogota')::date as dia, count(*) as n
    from public.cotizaciones c
    where c.created_at >= (v_hoy - v_dias)::timestamp at time zone 'America/Bogota'
    group by 1
  ),
  vendidas as (
    select (coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date as dia, count(*) as n
    from public.cotizaciones c
    where c.estado = 'vendida'
      and coalesce(c.fecha_aprobacion, c.updated_at) >= (v_hoy - v_dias)::timestamp at time zone 'America/Bogota'
    group by 1
  )
  select d.dia, coalesce(cr.n, 0), coalesce(v.n, 0)
  from dias d
  left join creadas cr on cr.dia = d.dia
  left join vendidas v on v.dia = d.dia
  order by d.dia;
end;
$$;

create or replace function public.plataforma_usuarios_empresa(p_empresa_id uuid)
returns table (
  id uuid,
  nombre text,
  apellido text,
  email text,
  rol public.rol_usuario,
  activo boolean,
  debe_cambiar_password boolean,
  ultimo_ingreso timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden ver este panel';
  end if;

  return query
  select u.id, u.nombre, u.apellido, u.email, u.rol, u.activo, u.debe_cambiar_password,
         au.last_sign_in_at
  from public.usuarios u
  join auth.users au on au.id = u.id
  where u.empresa_id = p_empresa_id
  order by u.rol, u.nombre;
end;
$$;

-- Desactivar una vidrieria corta el acceso de todos sus usuarios en el acto:
-- current_empresa_id() exige e.activa, asi que el RLS deja de devolverles filas.
create or replace function public.plataforma_set_empresa_activa(p_empresa_id uuid, p_activa boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma pueden cambiar una vidrieria';
  end if;

  update public.empresas set activa = p_activa where id = p_empresa_id;
  if not found then
    raise exception 'La vidrieria no existe';
  end if;
end;
$$;

revoke execute on function public.plataforma_resumen_empresas() from public, anon;
revoke execute on function public.plataforma_actividad_diaria(integer) from public, anon;
revoke execute on function public.plataforma_usuarios_empresa(uuid) from public, anon;
revoke execute on function public.plataforma_set_empresa_activa(uuid, boolean) from public, anon;
grant execute on function public.plataforma_resumen_empresas() to authenticated;
grant execute on function public.plataforma_actividad_diaria(integer) to authenticated;
grant execute on function public.plataforma_usuarios_empresa(uuid) to authenticated;
grant execute on function public.plataforma_set_empresa_activa(uuid, boolean) to authenticated;

-- ── 4. Alta con app_metadata en dos pasos ────────────────────────────────────

-- auth.admin.createUser() inserta el usuario y DESPUES escribe app_metadata (empresa y
-- rol) en un UPDATE aparte. El trigger de INSERT lo veia sin empresa y lo dejaba
-- "pendiente": el usuario entraba y no veia nada. Se probo en local con la Edge
-- Function usuarios-empresa el 2026-12-03. Ahora handle_new_user() tambien corre
-- cuando llega la empresa por UPDATE, y no hace nada si la fila ya existe (el caso de
-- vincular_usuario(), que inserta la fila antes de escribir app_metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa uuid := nullif(new.raw_app_meta_data->>'empresa_id', '')::uuid;
  v_rol public.rol_usuario := coalesce(nullif(new.raw_app_meta_data->>'rol', ''), 'vendedor')::public.rol_usuario;
begin
  -- Creado desde el dashboard: queda pendiente hasta vincular_usuario().
  if v_empresa is null then
    return new;
  end if;

  if exists (select 1 from public.usuarios where id = new.id) then
    return new;
  end if;

  if not exists (select 1 from public.empresas where id = v_empresa and activa) then
    raise exception 'El empresa_id de app_metadata no corresponde a una empresa activa';
  end if;

  insert into public.usuarios (id, nombre, apellido, email, rol, activo, empresa_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', 'Sin nombre'),
    coalesce(new.raw_user_meta_data->>'apellido', ''),
    new.email,
    v_rol,
    true,
    v_empresa
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_empresa_asignada on auth.users;
create trigger on_auth_user_empresa_asignada
  after update of raw_app_meta_data on auth.users
  for each row
  when (
    new.raw_app_meta_data->>'empresa_id' is not null
    and (old.raw_app_meta_data->>'empresa_id') is distinct from (new.raw_app_meta_data->>'empresa_id')
  )
  execute function public.handle_new_user();
