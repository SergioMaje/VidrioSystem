-- Trabajadores ↔ caja: el préstamo y el pago de la quincena mueven la caja.
--
-- Hasta 20261128120000 la libreta solo calculaba: el préstamo se anotaba y el
-- pago de la quincena se registraba aparte, a mano, en Caja. Aquí:
--
--   · Prestar desde la libreta registra el gasto 'prestamo' en la caja abierta
--     (efectivo o transferencia) y anota el descuento en la quincena, o en
--     cuotas en las quincenas siguientes.
--   · Liquidar elige cómo se paga el neto:
--       efectivo      → gasto 'nomina' en la caja abierta, sale del cajón.
--       transferencia → gasto 'nomina' registrado, no toca el arqueo.
--       por_fuera     → solo se liquida, sin movimiento en caja.
--   · Anular el préstamo o reabrir la quincena anula también su gasto de caja.
--     Al revés no: un gasto de la libreta no se anula desde Caja, porque la
--     libreta quedaría descontando plata que nunca salió.
--
-- Préstamo (gasto) + nómina neta (gasto) = costo real del salario: el
-- préstamo ya salió de la caja cuando se hizo, por eso la nómina se paga por
-- el neto y no se cuenta dos veces (ver 20261126120000).

-- ── 1. Columnas ─────────────────────────────────────────────────────────────

do $$ begin
  create type public.forma_pago_liquidacion as enum ('efectivo', 'transferencia', 'por_fuera');
exception when duplicate_object then null;
end $$;

alter table public.empleado_movimientos
  add column if not exists caja_movimiento_id uuid references public.caja_movimientos(id),
  add column if not exists cuota smallint,
  add column if not exists cuotas smallint;

comment on column public.empleado_movimientos.caja_movimiento_id is
  'Gasto de caja que originó el préstamo. Todas las cuotas de un préstamo apuntan al mismo.';
comment on column public.empleado_movimientos.cuota is
  'Número de cuota (1..cuotas) de un préstamo repartido en varias quincenas.';

alter table public.empleado_movimientos drop constraint if exists empleado_movimientos_cuotas_validas;
alter table public.empleado_movimientos add constraint empleado_movimientos_cuotas_validas check (
  (cuota is null) = (cuotas is null) and (cuota is null or cuota between 1 and cuotas)
);

create index if not exists empleado_movimientos_caja
  on public.empleado_movimientos (caja_movimiento_id) where caja_movimiento_id is not null;

alter table public.empleado_liquidaciones
  add column if not exists forma_pago public.forma_pago_liquidacion not null default 'por_fuera',
  add column if not exists caja_movimiento_id uuid references public.caja_movimientos(id);

comment on column public.empleado_liquidaciones.forma_pago is
  'Cómo se pagó el neto. Efectivo y transferencia dejan un gasto de nómina en caja.';

create index if not exists empleado_liquidaciones_caja
  on public.empleado_liquidaciones (caja_movimiento_id) where caja_movimiento_id is not null;

-- ── 2. Un gasto de la libreta no se anula desde Caja ────────────────────────

create or replace function public.proteger_gasto_libreta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.anulado_at is not null and old.anulado_at is null and (
       exists (select 1 from public.empleado_movimientos
                where caja_movimiento_id = new.id and anulado_at is null)
    or exists (select 1 from public.empleado_liquidaciones
                where caja_movimiento_id = new.id and anulado_at is null)
  ) then
    raise exception 'Este gasto viene de la libreta de trabajadores: anúlalo desde Trabajadores';
  end if;
  return new;
end;
$$;

revoke execute on function public.proteger_gasto_libreta() from public, anon, authenticated;

drop trigger if exists trg_proteger_gasto_libreta on public.caja_movimientos;
create trigger trg_proteger_gasto_libreta
  before update of anulado_at on public.caja_movimientos
  for each row execute function public.proteger_gasto_libreta();

-- ── 3. Prestar desde la libreta ─────────────────────────────────────────────

-- Primera quincena abierta desde hoy: si la actual ya se liquidó, el
-- descuento cae en la siguiente.
create or replace function public.quincena_abierta_desde(p_empleado_id uuid, p_desde date)
returns date
language plpgsql stable
security definer
set search_path to 'public'
as $$
declare
  v_q date := public.quincena_de(p_desde);
begin
  while public.quincena_liquidada(p_empleado_id, v_q) loop
    v_q := public.quincena_siguiente(v_q);
  end loop;
  return v_q;
end;
$$;

revoke execute on function public.quincena_abierta_desde(uuid, date) from public, anon, authenticated;

create or replace function public.prestar_a_empleado(
  p_empleado_id uuid,
  p_monto numeric,
  p_concepto text,
  p_cuotas integer default 1,
  p_metodo_pago public.metodo_pago_venta default 'efectivo'
) returns public.caja_movimientos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_concepto text := coalesce(nullif(btrim(p_concepto), ''), 'Préstamo');
  v_gasto public.caja_movimientos;
  v_quincena date;
  v_cuota numeric;
  v_restante numeric;
begin
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto del préstamo debe ser mayor a cero';
  end if;

  if p_monto <> trunc(p_monto) then
    raise exception 'El préstamo va en pesos enteros';
  end if;

  if p_cuotas is null or p_cuotas < 1 or p_cuotas > 24 then
    raise exception 'Las cuotas deben ser entre 1 y 24';
  end if;

  if p_metodo_pago not in ('efectivo', 'transferencia') then
    raise exception 'El préstamo se entrega en efectivo o por transferencia';
  end if;

  -- Valida caja abierta y, en efectivo, que haya con qué.
  v_gasto := public.registrar_gasto_caja(
    'prestamo', v_empleado.nombre || ' – ' || v_concepto, p_monto, p_metodo_pago);

  -- Cuotas en pesos enteros; la última se lleva el residuo.
  v_cuota := trunc(p_monto / p_cuotas);
  v_restante := p_monto;
  v_quincena := public.quincena_abierta_desde(v_empleado.id, public.quincena_actual());

  for i in 1..p_cuotas loop
    insert into public.empleado_movimientos
      (empresa_id, empleado_id, quincena, tipo, concepto, monto, caja_movimiento_id, cuota, cuotas, usuario_id)
    values
      (v_empleado.empresa_id, v_empleado.id, v_quincena, 'prestamo',
       case when p_cuotas = 1 then v_concepto else v_concepto || ' (cuota ' || i || '/' || p_cuotas || ')' end,
       case when i = p_cuotas then v_restante else v_cuota end,
       v_gasto.id,
       case when p_cuotas = 1 then null else i end,
       case when p_cuotas = 1 then null else p_cuotas end,
       auth.uid());

    v_restante := v_restante - v_cuota;
    v_quincena := public.quincena_abierta_desde(v_empleado.id, public.quincena_siguiente(v_quincena));
  end loop;

  return v_gasto;
end;
$$;

-- ── 4. Anular: un préstamo se anula entero, con su gasto ────────────────────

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

  if v_movimiento.caja_movimiento_id is null then
    update public.empleado_movimientos
    set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = btrim(p_motivo)
    where id = p_movimiento_id
    returning * into v_movimiento;
    return v_movimiento;
  end if;

  -- Préstamo con salida de caja: todas sus cuotas y el gasto, o nada.
  if exists (
    select 1 from public.empleado_movimientos
    where caja_movimiento_id = v_movimiento.caja_movimiento_id
      and anulado_at is null and liquidacion_id is not null
  ) then
    raise exception 'Ya se descontaron cuotas de este préstamo en una quincena liquidada; no se puede anular';
  end if;

  update public.empleado_movimientos
  set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = btrim(p_motivo)
  where caja_movimiento_id = v_movimiento.caja_movimiento_id and anulado_at is null;

  -- Exige turno abierto: un préstamo de un turno ya cerrado no se deshace aquí.
  perform public.anular_movimiento_caja(v_movimiento.caja_movimiento_id, 'Préstamo anulado: ' || btrim(p_motivo));

  select * into v_movimiento from public.empleado_movimientos where id = p_movimiento_id;
  return v_movimiento;
end;
$$;

-- ── 5. Liquidar con forma de pago ───────────────────────────────────────────

drop function if exists public.liquidar_quincena(uuid, date, numeric);

create or replace function public.liquidar_quincena(
  p_empleado_id uuid,
  p_quincena date,
  p_salario numeric default null,
  p_forma_pago public.forma_pago_liquidacion default 'por_fuera'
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
  v_gasto public.caja_movimientos;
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

  if p_forma_pago is null then
    raise exception 'Indica cómo se paga';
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

  -- Sin neto a pagar no hay qué sacar de la caja.
  if v_a_favor - v_en_contra > 0 and p_forma_pago <> 'por_fuera' then
    v_gasto := public.registrar_gasto_caja(
      'nomina',
      v_empleado.nombre || ' – quincena ' || to_char(v_quincena, 'DD/MM/YYYY'),
      v_a_favor - v_en_contra,
      p_forma_pago::text::public.metodo_pago_venta);
  end if;

  insert into public.empleado_liquidaciones
    (empresa_id, empleado_id, quincena, total_a_favor, total_en_contra, neto,
     forma_pago, caja_movimiento_id, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, v_quincena, v_a_favor, v_en_contra, v_a_favor - v_en_contra,
     case when v_gasto.id is null then 'por_fuera' else p_forma_pago end, v_gasto.id, auth.uid())
  returning * into v_liquidacion;

  update public.empleado_movimientos
  set liquidacion_id = v_liquidacion.id
  where empleado_id = v_empleado.id and quincena = v_quincena and anulado_at is null;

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

-- ── 6. Reabrir también anula el pago en caja ────────────────────────────────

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

  -- El pago que salió de caja se devuelve. Exige turno abierto: si el turno ya
  -- se cerró, falla y no se reabre nada.
  if v_liquidacion.caja_movimiento_id is not null then
    perform public.anular_movimiento_caja(v_liquidacion.caja_movimiento_id, 'Quincena reabierta: ' || btrim(p_motivo));
  end if;

  return v_liquidacion;
end;
$$;

-- ── 7. Permisos ─────────────────────────────────────────────────────────────

revoke execute on function public.prestar_a_empleado(uuid, numeric, text, integer, public.metodo_pago_venta) from public, anon;
revoke execute on function public.liquidar_quincena(uuid, date, numeric, public.forma_pago_liquidacion) from public, anon;
grant execute on function public.prestar_a_empleado(uuid, numeric, text, integer, public.metodo_pago_venta) to authenticated;
grant execute on function public.liquidar_quincena(uuid, date, numeric, public.forma_pago_liquidacion) to authenticated;
