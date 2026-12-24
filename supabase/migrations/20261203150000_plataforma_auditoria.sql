-- Auditoria del panel superadmin y lecturas para las secciones Cobros, Usuarios y la ficha
-- de cada vidrieria.
--
-- La auditoria se llena con triggers, no desde cada funcion: asi ninguna accion se escapa
-- aunque mañana se agregue otra funcion que escriba en el historial o abra una vista.
--   - empresa_eventos (suspender, reactivar, nota, plan, pago) → una fila por evento.
--   - plataforma_admins.empresa_vista → «entro a ver los datos de X» (son datos de los
--     clientes de esa vidrieria: tiene que quedar quien los miro).
--   - plataforma_admins.sudo_hasta → «abrio el modo sudo» (solo cuando estaba cerrado).
-- Nadie puede borrar ni editar la auditoria por la API: no hay permisos sobre la tabla.

create table if not exists public.plataforma_auditoria (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  accion text not null,
  empresa_id uuid references public.empresas(id) on delete set null,
  detalle text,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists idx_plataforma_auditoria_fecha on public.plataforma_auditoria(created_at desc);
create index if not exists idx_plataforma_auditoria_empresa on public.plataforma_auditoria(empresa_id, created_at desc);
alter table public.plataforma_auditoria enable row level security;
revoke all on public.plataforma_auditoria from anon, authenticated;

-- IP de quien hizo la peticion (la pone el proxy de Supabase en x-forwarded-for).
create or replace function public.plataforma_ip_peticion()
returns text
language sql stable
as $$
  select nullif(split_part(coalesce(
    current_setting('request.headers', true)::json->>'x-forwarded-for',
    current_setting('request.headers', true)::json->>'x-real-ip', ''), ',', 1), '')
$$;

create or replace function public.plataforma_auditar(p_accion text, p_empresa_id uuid, p_detalle text)
returns void
language sql security definer
set search_path = public
as $$
  insert into public.plataforma_auditoria (actor_id, actor_email, accion, empresa_id, detalle, ip)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_accion, p_empresa_id,
          p_detalle, public.plataforma_ip_peticion());
$$;
revoke execute on function public.plataforma_auditar(text, uuid, text) from public, anon, authenticated;

create or replace function public.trg_auditar_evento_empresa()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_auditar(new.tipo, new.empresa_id, new.titulo || coalesce(E'\n' || new.detalle, ''));
  return new;
end;
$$;

drop trigger if exists auditar_evento_empresa on public.empresa_eventos;
create trigger auditar_evento_empresa
  after insert on public.empresa_eventos
  for each row execute function public.trg_auditar_evento_empresa();

create or replace function public.trg_auditar_admin_plataforma()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.empresa_vista is not null and new.empresa_vista is distinct from old.empresa_vista then
    perform public.plataforma_auditar('ver_datos', new.empresa_vista, 'Entró a ver sus datos (solo lectura)');
  end if;
  if new.sudo_hasta is not null and (old.sudo_hasta is null or old.sudo_hasta <= now()) then
    perform public.plataforma_auditar('sudo', null, 'Confirmó su identidad con el código de 2FA');
  end if;
  return new;
end;
$$;

drop trigger if exists auditar_admin_plataforma on public.plataforma_admins;
create trigger auditar_admin_plataforma
  after update on public.plataforma_admins
  for each row execute function public.trg_auditar_admin_plataforma();

-- ── Lecturas ─────────────────────────────────────────────────────────────────

create or replace function public.plataforma_auditoria_listar(
  p_limite integer default 200, p_empresa_id uuid default null
)
returns table (
  id bigint, actor_email text, accion text, empresa_id uuid, empresa_nombre text,
  detalle text, ip text, created_at timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select a.id, a.actor_email, a.accion, a.empresa_id, e.nombre, a.detalle, a.ip, a.created_at
  from public.plataforma_auditoria a
  left join public.empresas e on e.id = a.empresa_id
  where p_empresa_id is null or a.empresa_id = p_empresa_id
  order by a.created_at desc
  limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end;
$$;

-- Todos los pagos de todas las vidrierias (seccion Cobros).
create or replace function public.plataforma_pagos_todos()
returns table (
  id uuid, empresa_id uuid, empresa_nombre text, fecha date, valor numeric, metodo text,
  referencia text, cubre_hasta date, registrado_por_email text
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select p.id, p.empresa_id, e.nombre, p.fecha, p.valor, p.metodo, p.referencia, p.cubre_hasta, u.email::text
  from public.empresa_pagos p
  join public.empresas e on e.id = p.empresa_id
  left join auth.users u on u.id = p.registrado_por
  order by p.fecha desc, p.created_at desc;
end;
$$;

-- Todos los usuarios de todas las vidrierias (seccion Usuarios y buscador).
create or replace function public.plataforma_usuarios_todos()
returns table (
  id uuid, nombre text, apellido text, email text, rol public.rol_usuario, activo boolean,
  debe_cambiar_password boolean, ultimo_ingreso timestamptz, created_at timestamptz,
  empresa_id uuid, empresa_nombre text, empresa_activa boolean
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select u.id, u.nombre, u.apellido, u.email, u.rol, u.activo, u.debe_cambiar_password,
         au.last_sign_in_at, u.created_at, e.id, e.nombre, e.activa
  from public.usuarios u
  join auth.users au on au.id = u.id
  join public.empresas e on e.id = u.empresa_id
  order by e.nombre, u.nombre;
end;
$$;

-- Cuanto usa cada modulo una vidrieria en los ultimos p_dias dias (ficha).
create or replace function public.plataforma_uso_modulos(p_empresa_id uuid, p_dias integer default 30)
returns table (modulo text, registros bigint, ultimo timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_desde timestamptz := now() - make_interval(days => least(greatest(coalesce(p_dias, 30), 1), 365));
begin
  perform public.plataforma_requiere_aal2();
  return query
  select 'cotizaciones', count(*), max(created_at) from public.cotizaciones
    where empresa_id = p_empresa_id and created_at >= v_desde
  union all
  select 'ordenes', count(*), max(created_at) from public.ordenes_trabajo
    where empresa_id = p_empresa_id and created_at >= v_desde
  union all
  select 'caja', count(*), max(created_at) from public.caja_movimientos
    where empresa_id = p_empresa_id and created_at >= v_desde
  union all
  select 'inventario', count(*), max(created_at) from public.movimientos_inventario
    where empresa_id = p_empresa_id and created_at >= v_desde
  union all
  select 'clientes', count(*), max(created_at) from public.clientes
    where empresa_id = p_empresa_id and created_at >= v_desde;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'plataforma_auditoria_listar(integer, uuid)', 'plataforma_pagos_todos()',
    'plataforma_usuarios_todos()', 'plataforma_uso_modulos(uuid, integer)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.plataforma_ip_peticion() from public, anon, authenticated;

-- ── Actividad diaria con valor vendido (graficos estilo YouTube Studio) ──────
drop function if exists public.plataforma_actividad_diaria(integer, uuid);
create function public.plataforma_actividad_diaria(p_dias integer default 30, p_empresa_id uuid default null)
returns table (dia date, cotizaciones bigint, vendidas bigint, valor_vendido numeric)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_dias integer := least(greatest(coalesce(p_dias, 30), 1), 400);
  v_hoy date := (now() at time zone 'America/Bogota')::date;
begin
  perform public.plataforma_requiere_aal2();

  return query
  with dias as (
    select (v_hoy - g)::date as dia from generate_series(0, v_dias - 1) g
  ),
  creadas as (
    select (c.created_at at time zone 'America/Bogota')::date as dia, count(*) as n
    from public.cotizaciones c
    where c.created_at >= (v_hoy - v_dias)::timestamp at time zone 'America/Bogota'
      and (p_empresa_id is null or c.empresa_id = p_empresa_id)
    group by 1
  ),
  vendidas as (
    select (coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date as dia,
           count(*) as n, sum(c.total) as valor
    from public.cotizaciones c
    where c.estado = 'vendida'
      and coalesce(c.fecha_aprobacion, c.updated_at) >= (v_hoy - v_dias)::timestamp at time zone 'America/Bogota'
      and (p_empresa_id is null or c.empresa_id = p_empresa_id)
    group by 1
  )
  select d.dia, coalesce(cr.n, 0), coalesce(v.n, 0), coalesce(v.valor, 0)
  from dias d
  left join creadas cr on cr.dia = d.dia
  left join vendidas v on v.dia = d.dia
  order by d.dia;
end;
$$;
revoke execute on function public.plataforma_actividad_diaria(integer, uuid) from public, anon;
grant execute on function public.plataforma_actividad_diaria(integer, uuid) to authenticated;
