-- Panel superadmin: 2FA obligatorio, «modo sudo», suspension con motivo e historial,
-- notas internas y plan/cobro por vidrieria.
--
-- 2FA y modo sudo (como GitHub):
--   - Todo el panel exige una sesion aal2 (contrasena + codigo de la app de 2FA). Lo dice
--     el claim `aal` del JWT, que firma Supabase Auth: no se puede falsificar desde el cliente.
--   - Las acciones delicadas (suspender, reactivar, ver datos de una vidrieria, plan y
--     pagos) exigen ademas el modo sudo: haber confirmado el codigo de 2FA hace poco.
--     plataforma_iniciar_sudo() solo lo abre si el JWT trae un `amr` totp de los ultimos
--     5 minutos, y dura 2 horas de inactividad: cada accion delicada reinicia el contador.
--   - Lo mas grave (suspender, reactivar) exige SIEMPRE un codigo nuevo: de los ultimos
--     2 minutos, aunque el modo sudo este activo.

-- ── 1. Sesion del superadmin ─────────────────────────────────────────────────

alter table public.plataforma_admins add column if not exists sudo_hasta timestamptz;

-- Para las funciones de lectura del panel (STABLE: corren en transacciones de solo lectura).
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
end;
$$;

-- Para las acciones delicadas. Reinicia el contador de 2 horas.
create or replace function public.plataforma_requiere_sudo()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  update public.plataforma_admins
  set sudo_hasta = now() + interval '2 hours'
  where user_id = auth.uid() and sudo_hasta > now();
  if not found then
    raise exception 'SUDO_REQUERIDO: confirma tu código de verificación para continuar';
  end if;
end;
$$;

-- Ultima vez que esta sesion confirmo un codigo de 2FA (claim `amr` del JWT).
create or replace function public.plataforma_ultimo_codigo()
returns timestamptz
language sql stable
set search_path = public
as $$
  select to_timestamp(max((a->>'timestamp')::bigint))
  from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a
  where a->>'method' = 'totp';
$$;

-- Para lo mas grave: modo sudo y ademas un codigo de los ultimos 2 minutos.
create or replace function public.plataforma_requiere_codigo_nuevo()
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_sudo();
  if coalesce(public.plataforma_ultimo_codigo() < now() - interval '2 minutes', true) then
    raise exception 'CODIGO_REQUERIDO: esta accion pide un codigo nuevo de tu app de autenticacion';
  end if;
end;
$$;

-- Abre el modo sudo justo despues de verificar un codigo de 2FA.
create or replace function public.plataforma_iniciar_sudo()
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v_hasta timestamptz;
begin
  perform public.plataforma_requiere_aal2();
  if coalesce(public.plataforma_ultimo_codigo() < now() - interval '5 minutes', true) then
    raise exception 'SUDO_REQUERIDO: el código de verificación tiene que ser reciente';
  end if;

  update public.plataforma_admins
  set sudo_hasta = now() + interval '2 hours'
  where user_id = auth.uid()
  returning sudo_hasta into v_hasta;
  return v_hasta;
end;
$$;

create or replace function public.plataforma_estado_sudo()
returns timestamptz
language sql stable security definer
set search_path = public
as $$
  select case when sudo_hasta > now() then sudo_hasta end
  from public.plataforma_admins where user_id = auth.uid();
$$;

-- Al cerrar sesion: que el modo sudo no sobreviva a la sesion.
create or replace function public.plataforma_terminar_sudo()
returns void
language sql security definer
set search_path = public
as $$
  update public.plataforma_admins set sudo_hasta = null where user_id = auth.uid();
$$;

-- «Ver como» tambien exige aal2: una contrasena robada no alcanza para leer datos.
create or replace function public.current_empresa_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select case
    when pa.empresa_vista is not null then
      case
        when current_setting('transaction_read_only') = 'on' and coalesce(auth.jwt()->>'aal', '') = 'aal2'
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
        then 'admin'::public.rol_usuario
      end
    else (select u.rol from public.usuarios u where u.id = auth.uid())
  end
  from (select 1) uno
  left join public.plataforma_admins pa on pa.user_id = auth.uid();
$$;

-- Entrar a ver una vidrieria es delicado (sudo); salir (null) no.
create or replace function public.plataforma_ver_empresa(p_empresa_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if p_empresa_id is null then
    if not public.es_admin_plataforma() then
      raise exception 'Solo los administradores de la plataforma pueden ver otras vidrierias';
    end if;
  else
    perform public.plataforma_requiere_sudo();
    if not exists (select 1 from public.empresas where id = p_empresa_id) then
      raise exception 'La vidrieria no existe';
    end if;
  end if;

  update public.plataforma_admins set empresa_vista = p_empresa_id where user_id = auth.uid();
end;
$$;

-- ── 2. Historial, suspension, plan y cobro ───────────────────────────────────

alter table public.empresas
  add column if not exists suspension_motivo text
    check (suspension_motivo in ('falta_pago', 'solicitud_cliente', 'uso_indebido', 'otro')),
  add column if not exists suspension_mensaje text,
  add column if not exists suspendida_at timestamptz,
  add column if not exists plan text not null default 'prueba'
    check (plan in ('prueba', 'mensual', 'anual', 'gratis')),
  add column if not exists valor_plan numeric(12,2) not null default 0 check (valor_plan >= 0),
  add column if not exists proximo_cobro date;

create table if not exists public.empresa_eventos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('suspendida', 'reactivada', 'nota', 'plan', 'pago')),
  titulo text not null,
  detalle text,
  autor_id uuid references auth.users(id) on delete set null,
  autor_email text,
  created_at timestamptz not null default now()
);
create index if not exists idx_empresa_eventos_empresa on public.empresa_eventos(empresa_id, created_at desc);
alter table public.empresa_eventos enable row level security;
revoke all on public.empresa_eventos from anon, authenticated;

create table if not exists public.empresa_pagos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  fecha date not null,
  valor numeric(12,2) not null check (valor > 0),
  metodo text not null,
  referencia text,
  cubre_hasta date not null,
  registrado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_empresa_pagos_empresa on public.empresa_pagos(empresa_id, fecha desc);
alter table public.empresa_pagos enable row level security;
revoke all on public.empresa_pagos from anon, authenticated;

create or replace function public.plataforma_registrar_evento(
  p_empresa_id uuid, p_tipo text, p_titulo text, p_detalle text
)
returns void
language sql security definer
set search_path = public
as $$
  insert into public.empresa_eventos (empresa_id, tipo, titulo, detalle, autor_id, autor_email)
  values (p_empresa_id, p_tipo, p_titulo, nullif(trim(p_detalle), ''), auth.uid(),
          (select email from auth.users where id = auth.uid()));
$$;
revoke execute on function public.plataforma_registrar_evento(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.plataforma_nombre_motivo(p_motivo text)
returns text
language sql immutable
as $$
  select case p_motivo
    when 'falta_pago' then 'Falta de pago'
    when 'solicitud_cliente' then 'Lo pidió el cliente'
    when 'uso_indebido' then 'Uso indebido'
    else 'Otro'
  end;
$$;

-- Suspender: motivo, nota interna, mensaje para sus usuarios y el nombre escrito.
create or replace function public.plataforma_suspender_empresa(
  p_empresa_id uuid, p_motivo text, p_nota text, p_mensaje text, p_confirmacion text
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
begin
  perform public.plataforma_requiere_codigo_nuevo();

  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if not v_empresa.activa then raise exception 'La vidrieria ya esta suspendida'; end if;
  if lower(trim(coalesce(p_confirmacion, ''))) <> lower(trim(v_empresa.nombre)) then
    raise exception 'El nombre escrito no coincide con el de la vidrieria';
  end if;
  if p_motivo is null or p_motivo not in ('falta_pago', 'solicitud_cliente', 'uso_indebido', 'otro') then
    raise exception 'Elige el motivo de la suspension';
  end if;
  if length(trim(coalesce(p_nota, ''))) < 5 then
    raise exception 'Escribe una nota que explique la suspension';
  end if;
  if length(trim(coalesce(p_mensaje, ''))) = 0 then
    raise exception 'Escribe el mensaje que veran sus usuarios';
  end if;

  update public.empresas
  set activa = false,
      suspension_motivo = p_motivo,
      suspension_mensaje = trim(p_mensaje),
      suspendida_at = now()
  where id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'suspendida', 'Suspendida: ' || public.plataforma_nombre_motivo(p_motivo),
    trim(p_nota) || E'\nMensaje a sus usuarios: ' || trim(p_mensaje));
end;
$$;

create or replace function public.plataforma_reactivar_empresa(p_empresa_id uuid, p_nota text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_codigo_nuevo();
  if length(trim(coalesce(p_nota, ''))) < 5 then
    raise exception 'Escribe una nota que explique la reactivacion';
  end if;

  update public.empresas
  set activa = true, suspension_motivo = null, suspension_mensaje = null, suspendida_at = null
  where id = p_empresa_id and not activa;
  if not found then raise exception 'La vidrieria no existe o ya esta activa'; end if;

  perform public.plataforma_registrar_evento(p_empresa_id, 'reactivada', 'Reactivada', p_nota);
end;
$$;

-- La reemplazan suspender/reactivar.
drop function if exists public.plataforma_set_empresa_activa(uuid, boolean);

create or replace function public.plataforma_agregar_nota(p_empresa_id uuid, p_texto text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'La nota esta vacia'; end if;
  if not exists (select 1 from public.empresas where id = p_empresa_id) then
    raise exception 'La vidrieria no existe';
  end if;
  perform public.plataforma_registrar_evento(p_empresa_id, 'nota', 'Nota', p_texto);
end;
$$;

create or replace function public.plataforma_eventos_empresa(p_empresa_id uuid)
returns table (id uuid, tipo text, titulo text, detalle text, autor_email text, created_at timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select ev.id, ev.tipo, ev.titulo, ev.detalle, ev.autor_email, ev.created_at
  from public.empresa_eventos ev
  where ev.empresa_id = p_empresa_id
  order by ev.created_at desc;
end;
$$;

create or replace function public.plataforma_guardar_plan(
  p_empresa_id uuid, p_plan text, p_valor numeric, p_proximo_cobro date
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_antes public.empresas;
begin
  perform public.plataforma_requiere_sudo();
  select * into v_antes from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if p_plan not in ('prueba', 'mensual', 'anual', 'gratis') then raise exception 'Plan invalido'; end if;
  if p_valor is null or p_valor < 0 then raise exception 'El valor no puede ser negativo'; end if;
  if p_plan in ('mensual', 'anual') and p_valor = 0 then
    raise exception 'Un plan de pago necesita un valor';
  end if;

  update public.empresas
  set plan = p_plan,
      valor_plan = case when p_plan in ('gratis', 'prueba') then 0 else p_valor end,
      proximo_cobro = case when p_plan = 'gratis' then null else p_proximo_cobro end
  where id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'plan', 'Plan actualizado',
    format('Antes: %s, %s, próximo cobro %s. Ahora: %s, %s, próximo cobro %s.',
      v_antes.plan, v_antes.valor_plan, coalesce(v_antes.proximo_cobro::text, '—'),
      p_plan, case when p_plan in ('gratis', 'prueba') then 0 else p_valor end,
      coalesce(case when p_plan = 'gratis' then null else p_proximo_cobro end::text, '—')));
end;
$$;

-- Registra un pago y corre el proximo cobro un periodo (mes o año) desde el que vencia.
create or replace function public.plataforma_registrar_pago(
  p_empresa_id uuid, p_fecha date, p_valor numeric, p_metodo text, p_referencia text
)
returns date
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
  v_desde date;
  v_hasta date;
begin
  perform public.plataforma_requiere_sudo();
  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if v_empresa.plan not in ('mensual', 'anual') then
    raise exception 'Primero asigna un plan mensual o anual';
  end if;
  if p_valor is null or p_valor <= 0 then raise exception 'El valor del pago debe ser mayor que cero'; end if;
  if p_fecha is null then raise exception 'Indica la fecha del pago'; end if;
  if length(trim(coalesce(p_metodo, ''))) = 0 then raise exception 'Indica el medio de pago'; end if;

  v_desde := coalesce(v_empresa.proximo_cobro, p_fecha);
  v_hasta := (v_desde + case when v_empresa.plan = 'anual' then interval '1 year' else interval '1 month' end)::date;

  insert into public.empresa_pagos (empresa_id, fecha, valor, metodo, referencia, cubre_hasta, registrado_por)
  values (p_empresa_id, p_fecha, p_valor, trim(p_metodo), nullif(trim(p_referencia), ''), v_hasta, auth.uid());

  update public.empresas set proximo_cobro = v_hasta where id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'pago', 'Pago registrado',
    format('%s por %s (%s). Próximo cobro: %s.', p_valor, trim(p_metodo),
      coalesce(nullif(trim(p_referencia), ''), 'sin referencia'), v_hasta));
  return v_hasta;
end;
$$;

create or replace function public.plataforma_pagos_empresa(p_empresa_id uuid)
returns table (id uuid, fecha date, valor numeric, metodo text, referencia text, cubre_hasta date, registrado_por_email text)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select p.id, p.fecha, p.valor, p.metodo, p.referencia, p.cubre_hasta, u.email::text
  from public.empresa_pagos p
  left join auth.users u on u.id = p.registrado_por
  where p.empresa_id = p_empresa_id
  order by p.fecha desc, p.created_at desc;
end;
$$;

-- Lo que ve un usuario de una vidrieria suspendida (no puede leer `empresas`).
create or replace function public.mi_estado_empresa()
returns table (activa boolean, mensaje text)
language sql stable security definer
set search_path = public
as $$
  select e.activa, e.suspension_mensaje
  from public.usuarios u
  join public.empresas e on e.id = u.empresa_id
  where u.id = auth.uid();
$$;

-- ── 3. Lecturas del panel, ahora con aal2 y los datos de plan ────────────────

drop function if exists public.plataforma_resumen_empresas();
create function public.plataforma_resumen_empresas()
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
  ultima_actividad timestamptz,
  plan text,
  valor_plan numeric,
  proximo_cobro date,
  suspension_motivo text,
  suspension_mensaje text,
  suspendida_at timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();

  return query
  select
    e.id, e.nombre, e.activa, e.created_at,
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
    ),
    e.plan, e.valor_plan, e.proximo_cobro, e.suspension_motivo, e.suspension_mensaje, e.suspendida_at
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

-- Por dia (hora de Colombia), de toda la plataforma o de una vidrieria.
drop function if exists public.plataforma_actividad_diaria(integer);
create function public.plataforma_actividad_diaria(p_dias integer default 30, p_empresa_id uuid default null)
returns table (dia date, cotizaciones bigint, vendidas bigint)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_dias integer := least(greatest(coalesce(p_dias, 30), 1), 365);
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
    select (coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date as dia, count(*) as n
    from public.cotizaciones c
    where c.estado = 'vendida'
      and coalesce(c.fecha_aprobacion, c.updated_at) >= (v_hoy - v_dias)::timestamp at time zone 'America/Bogota'
      and (p_empresa_id is null or c.empresa_id = p_empresa_id)
    group by 1
  )
  select d.dia, coalesce(cr.n, 0), coalesce(v.n, 0)
  from dias d
  left join creadas cr on cr.dia = d.dia
  left join vendidas v on v.dia = d.dia
  order by d.dia;
end;
$$;

-- Por mes (12 meses): cotizaciones, vendidas y valor vendido.
create or replace function public.plataforma_actividad_mensual(p_meses integer default 12, p_empresa_id uuid default null)
returns table (mes date, cotizaciones bigint, vendidas bigint, valor_vendido numeric)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_meses integer := least(greatest(coalesce(p_meses, 12), 1), 36);
  v_mes date := date_trunc('month', now() at time zone 'America/Bogota')::date;
begin
  perform public.plataforma_requiere_aal2();

  return query
  with meses as (
    select (v_mes - make_interval(months => g))::date as mes from generate_series(0, v_meses - 1) g
  )
  select
    m.mes,
    (select count(*) from public.cotizaciones c
      where date_trunc('month', c.created_at at time zone 'America/Bogota')::date = m.mes
        and (p_empresa_id is null or c.empresa_id = p_empresa_id)),
    (select count(*) from public.cotizaciones c
      where c.estado = 'vendida'
        and date_trunc('month', coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date = m.mes
        and (p_empresa_id is null or c.empresa_id = p_empresa_id)),
    (select coalesce(sum(c.total), 0) from public.cotizaciones c
      where c.estado = 'vendida'
        and date_trunc('month', coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date = m.mes
        and (p_empresa_id is null or c.empresa_id = p_empresa_id))
  from meses m
  order by m.mes;
end;
$$;

create or replace function public.plataforma_usuarios_empresa(p_empresa_id uuid)
returns table (
  id uuid, nombre text, apellido text, email text, rol public.rol_usuario,
  activo boolean, debe_cambiar_password boolean, ultimo_ingreso timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select u.id, u.nombre, u.apellido, u.email, u.rol, u.activo, u.debe_cambiar_password, au.last_sign_in_at
  from public.usuarios u
  join auth.users au on au.id = u.id
  where u.empresa_id = p_empresa_id
  order by u.rol, u.nombre;
end;
$$;

-- ── Permisos ─────────────────────────────────────────────────────────────────

do $$
declare
  f text;
begin
  foreach f in array array[
    'plataforma_requiere_aal2()', 'plataforma_requiere_sudo()', 'plataforma_iniciar_sudo()',
    'plataforma_estado_sudo()', 'plataforma_terminar_sudo()',
    'plataforma_suspender_empresa(uuid, text, text, text, text)',
    'plataforma_reactivar_empresa(uuid, text)', 'plataforma_agregar_nota(uuid, text)',
    'plataforma_eventos_empresa(uuid)', 'plataforma_guardar_plan(uuid, text, numeric, date)',
    'plataforma_registrar_pago(uuid, date, numeric, text, text)', 'plataforma_pagos_empresa(uuid)',
    'mi_estado_empresa()', 'plataforma_resumen_empresas()',
    'plataforma_actividad_diaria(integer, uuid)', 'plataforma_actividad_mensual(integer, uuid)',
    'plataforma_usuarios_empresa(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Las de control interno no se llaman desde la API.
revoke execute on function public.plataforma_requiere_sudo() from authenticated;
revoke execute on function public.plataforma_requiere_codigo_nuevo() from public, anon, authenticated;
revoke execute on function public.plataforma_ultimo_codigo() from public, anon;
