-- Trabajadores: la cuenta de cada empleado por quincena.
--
-- Hasta ahora la nómina y los préstamos eran solo categorías de gasto de caja
-- (20261126120000): salía la plata, pero nadie sabía cuánto le debía cada
-- trabajador al negocio ni cuánto se le debía a él. Aquí cada trabajador tiene
-- una libreta por quincena:
--
--   a favor del trabajador (por pagar): salario, horas extra, bonos, otros.
--   en contra (por cobrar):            préstamos, adelantos, descuentos y el
--                                       saldo que quedó debiendo de la quincena
--                                       anterior.
--
-- Liquidar la quincena congela sus movimientos y deja el neto a pagar. Si el
-- neto da negativo (debe más de lo que gana) la diferencia pasa como
-- 'saldo_pendiente' a la quincena siguiente.
--
-- Los trabajadores son una lista aparte de `usuarios`: hay instaladores y
-- cortadores que nunca entran a la app.
--
-- Todo es solo del admin. Las tablas de movimientos y liquidaciones se escriben
-- únicamente por RPC; la de empleados la edita el admin directamente.

-- ── 1. Quincenas ────────────────────────────────────────────────────────────
-- Una quincena se identifica por su primer día: el 1 (del 1 al 15) o el 16
-- (del 16 a fin de mes).

create or replace function public.quincena_de(p_fecha date)
returns date
language sql immutable
as $$
  select case when extract(day from p_fecha) <= 15
              then date_trunc('month', p_fecha)::date
              else (date_trunc('month', p_fecha) + interval '15 days')::date end;
$$;

create or replace function public.quincena_siguiente(p_quincena date)
returns date
language sql immutable
as $$
  select case when extract(day from p_quincena) = 1
              then (p_quincena + interval '15 days')::date
              else (date_trunc('month', p_quincena) + interval '1 month')::date end;
$$;

-- La quincena de hoy, en hora de Colombia (mismo criterio que el cierre diario).
create or replace function public.quincena_actual()
returns date
language sql stable
as $$
  select public.quincena_de((now() at time zone 'America/Bogota')::date);
$$;

-- ── 2. Empleados ────────────────────────────────────────────────────────────

create table if not exists public.empleados (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default public.current_empresa_id() references public.empresas(id),
  nombre            text not null,
  documento         text,
  cargo             text,
  telefono          text,
  salario_quincenal numeric(12,2),
  tarifa_hora_extra numeric(12,2),
  activo            boolean not null default true,
  created_at        timestamptz not null default now(),
  constraint empleados_nombre_valido check (length(btrim(nombre)) between 1 and 80),
  constraint empleados_salario_valido check (salario_quincenal is null or salario_quincenal >= 0),
  constraint empleados_tarifa_valida check (tarifa_hora_extra is null or tarifa_hora_extra >= 0),
  constraint empleados_empresa_id_id_key unique (empresa_id, id)
);

comment on table public.empleados is
  'Trabajadores de la vidriería. Lista aparte de usuarios: no todos entran a la app.';
comment on column public.empleados.salario_quincenal is
  'Lo que se le paga por quincena. Se propone al liquidar; vacío = no se liquida salario aquí.';
comment on column public.empleados.tarifa_hora_extra is
  'Valor de una hora extra. Se copia al movimiento al registrarla: cambiarla no altera lo ya anotado.';
comment on column public.empleados.activo is
  'Retirado = false: deja de aparecer en la lista, pero su historial se conserva.';

create or replace trigger trg_00_forzar_empresa_id
  before insert or update or delete on public.empleados
  for each row execute function public.forzar_empresa_id();

alter table public.empleados enable row level security;

create policy admin_select_empleados on public.empleados
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
create policy admin_insert_empleados on public.empleados
  for insert with check (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
create policy admin_update_empleados on public.empleados
  for update using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
-- Sin política de DELETE: un trabajador con historial no se borra, se retira.

-- ── 3. Movimientos ──────────────────────────────────────────────────────────

do $$ begin
  create type public.tipo_movimiento_empleado as enum
    ('salario', 'hora_extra', 'bono', 'otro_a_favor',
     'prestamo', 'adelanto', 'otro_descuento', 'saldo_pendiente');
exception when duplicate_object then null;
end $$;

-- A favor del trabajador = lo que el negocio le debe pagar.
create or replace function public.movimiento_empleado_a_favor(p_tipo public.tipo_movimiento_empleado)
returns boolean
language sql immutable
as $$
  select p_tipo in ('salario', 'hora_extra', 'bono', 'otro_a_favor');
$$;

create table if not exists public.empleado_liquidaciones (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default public.current_empresa_id() references public.empresas(id),
  empleado_id     uuid not null,
  quincena        date not null,
  total_a_favor   numeric(12,2) not null,
  total_en_contra numeric(12,2) not null,
  neto            numeric(12,2) not null,
  usuario_id      uuid not null references public.usuarios(id),
  created_at      timestamptz not null default now(),
  anulado_at      timestamptz,
  anulado_por     uuid references public.usuarios(id),
  motivo_anulacion text,
  constraint empleado_liquidaciones_empleado_fkey
    foreign key (empresa_id, empleado_id) references public.empleados (empresa_id, id),
  constraint empleado_liquidaciones_quincena_valida check (extract(day from quincena) in (1, 16)),
  constraint empleado_liquidaciones_neto_cuadra check (neto = total_a_favor - total_en_contra),
  constraint empleado_liquidaciones_empresa_id_id_key unique (empresa_id, id)
);

comment on table public.empleado_liquidaciones is
  'Cierre de la quincena de un trabajador. Neto positivo = se le paga; negativo = pasa como saldo a la siguiente.';

-- Una sola liquidación viva por trabajador y quincena.
create unique index if not exists empleado_liquidaciones_una_viva
  on public.empleado_liquidaciones (empleado_id, quincena) where anulado_at is null;

create table if not exists public.empleado_movimientos (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default public.current_empresa_id() references public.empresas(id),
  empleado_id      uuid not null,
  quincena         date not null,
  tipo             public.tipo_movimiento_empleado not null,
  concepto         text not null,
  horas            numeric(6,2),
  tarifa           numeric(12,2),
  monto            numeric(12,2) not null,
  liquidacion_id   uuid,
  -- La liquidación que dejó este saldo (solo en 'saldo_pendiente').
  origen_liquidacion_id uuid,
  usuario_id       uuid not null references public.usuarios(id),
  created_at       timestamptz not null default now(),
  anulado_at       timestamptz,
  anulado_por      uuid references public.usuarios(id),
  motivo_anulacion text,
  constraint empleado_movimientos_empleado_fkey
    foreign key (empresa_id, empleado_id) references public.empleados (empresa_id, id),
  constraint empleado_movimientos_liquidacion_fkey
    foreign key (empresa_id, liquidacion_id) references public.empleado_liquidaciones (empresa_id, id),
  constraint empleado_movimientos_origen_fkey
    foreign key (empresa_id, origen_liquidacion_id) references public.empleado_liquidaciones (empresa_id, id),
  constraint empleado_movimientos_quincena_valida check (extract(day from quincena) in (1, 16)),
  constraint empleado_movimientos_monto_positivo check (monto > 0),
  constraint empleado_movimientos_concepto_no_vacio check (length(btrim(concepto)) > 0),
  constraint empleado_movimientos_horas_extra check (
    (tipo = 'hora_extra') = (horas is not null and tarifa is not null)
    and (tipo <> 'hora_extra' or (horas > 0 and monto = round(horas * tarifa, 2)))
  ),
  constraint empleado_movimientos_saldo_origen check (
    (tipo = 'saldo_pendiente') = (origen_liquidacion_id is not null)
  )
);

comment on table public.empleado_movimientos is
  'Libreta del trabajador: lo que se le debe (a favor) y lo que debe (en contra), por quincena.';
comment on column public.empleado_movimientos.quincena is
  'Primer día de la quincena en que se paga o se descuenta: el 1 o el 16 del mes.';
comment on column public.empleado_movimientos.liquidacion_id is
  'Liquidación que lo incluyó. Un movimiento liquidado ya no se anula ni se mueve.';

create index if not exists empleado_movimientos_empleado_quincena
  on public.empleado_movimientos (empleado_id, quincena);
create index if not exists empleado_movimientos_quincena
  on public.empleado_movimientos (empresa_id, quincena);

alter table public.empleado_movimientos enable row level security;
alter table public.empleado_liquidaciones enable row level security;

create policy admin_select_empleado_movimientos on public.empleado_movimientos
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
create policy admin_select_empleado_liquidaciones on public.empleado_liquidaciones
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);

-- Solo se escriben por RPC: las reglas de la quincena viven ahí.
revoke insert, update, delete, truncate on public.empleado_movimientos from anon, authenticated;
revoke insert, update, delete, truncate on public.empleado_liquidaciones from anon, authenticated;

-- ── 4. Utilidades internas ──────────────────────────────────────────────────

-- Valida admin y devuelve el empleado bloqueado. El lock serializa contra otra
-- operación simultánea sobre el mismo trabajador (dos liquidaciones a la vez).
create or replace function public.empleado_para_operar(p_empleado_id uuid)
returns public.empleados
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión';
  end if;

  if public.get_user_rol() is distinct from 'admin'::public.rol_usuario then
    raise exception 'Solo un administrador maneja la cuenta de los trabajadores';
  end if;

  select * into v_empleado
  from public.empleados
  where id = p_empleado_id and empresa_id = public.current_empresa_id()
  for update;

  if not found then
    raise exception 'El trabajador no existe';
  end if;

  return v_empleado;
end;
$$;

revoke execute on function public.empleado_para_operar(uuid) from public, anon, authenticated;

create or replace function public.quincena_liquidada(p_empleado_id uuid, p_quincena date)
returns boolean
language sql stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from public.empleado_liquidaciones
    where empleado_id = p_empleado_id and quincena = p_quincena and anulado_at is null
  );
$$;

revoke execute on function public.quincena_liquidada(uuid, date) from public, anon, authenticated;

-- ── 5. Registrar movimientos ────────────────────────────────────────────────

-- Horas extra: horas × tarifa. La tarifa es la del trabajador salvo que se
-- indique otra (dominical, nocturna).
create or replace function public.registrar_hora_extra(
  p_empleado_id uuid,
  p_quincena date,
  p_horas numeric,
  p_concepto text default null,
  p_tarifa numeric default null
) returns public.empleado_movimientos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_quincena date := public.quincena_de(p_quincena);
  v_tarifa numeric := coalesce(p_tarifa, v_empleado.tarifa_hora_extra);
  v_movimiento public.empleado_movimientos;
begin
  if p_horas is null or p_horas <= 0 then
    raise exception 'Las horas deben ser mayores a cero';
  end if;

  if v_tarifa is null or v_tarifa <= 0 then
    raise exception 'Configura la tarifa de hora extra de % o indica una', v_empleado.nombre;
  end if;

  if public.quincena_liquidada(v_empleado.id, v_quincena) then
    raise exception 'Esa quincena ya está liquidada';
  end if;

  insert into public.empleado_movimientos
    (empresa_id, empleado_id, quincena, tipo, concepto, horas, tarifa, monto, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, v_quincena, 'hora_extra',
     coalesce(nullif(btrim(p_concepto), ''), 'Horas extra'),
     p_horas, v_tarifa, round(p_horas * v_tarifa, 2), auth.uid())
  returning * into v_movimiento;

  return v_movimiento;
end;
$$;

-- Bonos, adelantos y otros. El salario lo pone la liquidación, el saldo
-- pendiente también, y las horas extra y los préstamos tienen su propia RPC.
create or replace function public.registrar_movimiento_empleado(
  p_empleado_id uuid,
  p_quincena date,
  p_tipo public.tipo_movimiento_empleado,
  p_concepto text,
  p_monto numeric
) returns public.empleado_movimientos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_quincena date := public.quincena_de(p_quincena);
  v_movimiento public.empleado_movimientos;
begin
  if p_tipo not in ('bono', 'otro_a_favor', 'adelanto', 'otro_descuento') then
    raise exception 'Ese tipo de movimiento no se registra a mano';
  end if;

  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto debe ser mayor a cero';
  end if;

  if p_concepto is null or length(btrim(p_concepto)) = 0 then
    raise exception 'Describe el movimiento';
  end if;

  if public.quincena_liquidada(v_empleado.id, v_quincena) then
    raise exception 'Esa quincena ya está liquidada';
  end if;

  insert into public.empleado_movimientos
    (empresa_id, empleado_id, quincena, tipo, concepto, monto, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, v_quincena, p_tipo, btrim(p_concepto), p_monto, auth.uid())
  returning * into v_movimiento;

  return v_movimiento;
end;
$$;

-- Soft-delete, como en caja: lo anulado queda como evidencia. Lo liquidado no
-- se toca; primero hay que reabrir la quincena.
create or replace function public.anular_movimiento_empleado(p_movimiento_id uuid, p_motivo text)
returns public.empleado_movimientos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_movimiento public.empleado_movimientos;
begin
  select * into v_movimiento
  from public.empleado_movimientos
  where id = p_movimiento_id and empresa_id = public.current_empresa_id();

  if not found then
    raise exception 'El movimiento no existe';
  end if;

  perform public.empleado_para_operar(v_movimiento.empleado_id);

  -- Releer con el empleado ya bloqueado.
  select * into v_movimiento from public.empleado_movimientos where id = p_movimiento_id;

  if p_motivo is null or length(btrim(p_motivo)) = 0 then
    raise exception 'Indica el motivo de la anulación';
  end if;

  if v_movimiento.anulado_at is not null then
    raise exception 'Este movimiento ya fue anulado';
  end if;

  if v_movimiento.liquidacion_id is not null then
    raise exception 'El movimiento ya está liquidado; reabre la quincena para anularlo';
  end if;

  if v_movimiento.tipo = 'saldo_pendiente' then
    raise exception 'El saldo de la quincena anterior se quita reabriendo esa quincena';
  end if;

  update public.empleado_movimientos
  set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = btrim(p_motivo)
  where id = p_movimiento_id
  returning * into v_movimiento;

  return v_movimiento;
end;
$$;

-- ── 6. Liquidar y reabrir ───────────────────────────────────────────────────

-- p_salario: lo que se le paga de salario esta quincena (el formulario propone
-- el salario_quincenal del trabajador). Null o 0 = sin línea de salario.
create or replace function public.liquidar_quincena(
  p_empleado_id uuid,
  p_quincena date,
  p_salario numeric default null
) returns public.empleado_liquidaciones
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_quincena date := public.quincena_de(p_quincena);
  v_a_favor numeric;
  v_en_contra numeric;
  v_liquidacion public.empleado_liquidaciones;
begin
  if v_quincena > public.quincena_actual() then
    raise exception 'No se puede liquidar una quincena que aún no empieza';
  end if;

  if public.quincena_liquidada(v_empleado.id, v_quincena) then
    raise exception 'Esa quincena ya está liquidada';
  end if;

  if p_salario is not null and p_salario < 0 then
    raise exception 'El salario no puede ser negativo';
  end if;

  if coalesce(p_salario, 0) > 0 then
    insert into public.empleado_movimientos
      (empresa_id, empleado_id, quincena, tipo, concepto, monto, usuario_id)
    values
      (v_empleado.empresa_id, v_empleado.id, v_quincena, 'salario', 'Salario de la quincena', p_salario, auth.uid());
  end if;

  select coalesce(sum(monto) filter (where public.movimiento_empleado_a_favor(tipo)), 0),
         coalesce(sum(monto) filter (where not public.movimiento_empleado_a_favor(tipo)), 0)
    into v_a_favor, v_en_contra
  from public.empleado_movimientos
  where empleado_id = v_empleado.id and quincena = v_quincena and anulado_at is null;

  if v_a_favor = 0 and v_en_contra = 0 then
    raise exception 'La quincena no tiene movimientos para liquidar';
  end if;

  insert into public.empleado_liquidaciones
    (empresa_id, empleado_id, quincena, total_a_favor, total_en_contra, neto, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, v_quincena, v_a_favor, v_en_contra, v_a_favor - v_en_contra, auth.uid())
  returning * into v_liquidacion;

  update public.empleado_movimientos
  set liquidacion_id = v_liquidacion.id
  where empleado_id = v_empleado.id and quincena = v_quincena and anulado_at is null;

  -- Quedó debiendo: la diferencia se le descuenta la quincena siguiente.
  if v_liquidacion.neto < 0 then
    if public.quincena_liquidada(v_empleado.id, public.quincena_siguiente(v_quincena)) then
      raise exception 'Queda un saldo en contra y la quincena siguiente ya está liquidada; reábrela primero';
    end if;

    insert into public.empleado_movimientos
      (empresa_id, empleado_id, quincena, tipo, concepto, monto, origen_liquidacion_id, usuario_id)
    values
      (v_empleado.empresa_id, v_empleado.id, public.quincena_siguiente(v_quincena), 'saldo_pendiente',
       'Saldo de la quincena anterior', -v_liquidacion.neto, v_liquidacion.id, auth.uid());
  end if;

  return v_liquidacion;
end;
$$;

-- Deshace una liquidación hecha por error: los movimientos vuelven a quedar
-- abiertos, el salario que puso la liquidación se anula y el saldo que pasó a
-- la quincena siguiente también (si esa no se liquidó ya).
create or replace function public.reabrir_quincena(p_liquidacion_id uuid, p_motivo text)
returns public.empleado_liquidaciones
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_liquidacion public.empleado_liquidaciones;
begin
  select * into v_liquidacion
  from public.empleado_liquidaciones
  where id = p_liquidacion_id and empresa_id = public.current_empresa_id();

  if not found then
    raise exception 'La liquidación no existe';
  end if;

  perform public.empleado_para_operar(v_liquidacion.empleado_id);

  select * into v_liquidacion from public.empleado_liquidaciones where id = p_liquidacion_id;

  if p_motivo is null or length(btrim(p_motivo)) = 0 then
    raise exception 'Indica el motivo para reabrir la quincena';
  end if;

  if v_liquidacion.anulado_at is not null then
    raise exception 'Esta liquidación ya fue reabierta';
  end if;

  if exists (
    select 1 from public.empleado_movimientos
    where origen_liquidacion_id = v_liquidacion.id and anulado_at is null and liquidacion_id is not null
  ) then
    raise exception 'El saldo de esta quincena ya se liquidó en la siguiente; reabre primero esa';
  end if;

  update public.empleado_movimientos
  set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = 'Quincena reabierta: ' || btrim(p_motivo)
  where anulado_at is null
    and (origen_liquidacion_id = v_liquidacion.id
         or (liquidacion_id = v_liquidacion.id and tipo = 'salario'));

  update public.empleado_movimientos
  set liquidacion_id = null
  where liquidacion_id = v_liquidacion.id;

  update public.empleado_liquidaciones
  set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = btrim(p_motivo)
  where id = v_liquidacion.id
  returning * into v_liquidacion;

  return v_liquidacion;
end;
$$;

-- ── 7. Permisos de las RPC ──────────────────────────────────────────────────

revoke execute on function public.registrar_hora_extra(uuid, date, numeric, text, numeric) from public, anon;
revoke execute on function public.registrar_movimiento_empleado(uuid, date, public.tipo_movimiento_empleado, text, numeric) from public, anon;
revoke execute on function public.anular_movimiento_empleado(uuid, text) from public, anon;
revoke execute on function public.liquidar_quincena(uuid, date, numeric) from public, anon;
revoke execute on function public.reabrir_quincena(uuid, text) from public, anon;

grant execute on function public.registrar_hora_extra(uuid, date, numeric, text, numeric) to authenticated;
grant execute on function public.registrar_movimiento_empleado(uuid, date, public.tipo_movimiento_empleado, text, numeric) to authenticated;
grant execute on function public.anular_movimiento_empleado(uuid, text) to authenticated;
grant execute on function public.liquidar_quincena(uuid, date, numeric) to authenticated;
grant execute on function public.reabrir_quincena(uuid, text) to authenticated;
