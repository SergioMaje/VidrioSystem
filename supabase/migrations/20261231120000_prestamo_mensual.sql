-- Préstamos a trabajadores: cobro mensual, quincena de inicio y reprogramación.
--
-- Hasta aquí las cuotas caían siempre en quincenas seguidas desde la primera
-- abierta. Un préstamo acordado «una cuota al mes desde enero» descontaba desde
-- la quincena en curso y dejaba al trabajador casi sin pago (pasó en
-- producción, 2026-12-31). Ahora:
--
--   · prestar_a_empleado recibe la frecuencia (quincenal o mensual) y la
--     quincena de la primera cuota. Sin esos datos reparte igual que antes.
--   · reprogramar_prestamo vuelve a repartir lo que falta por descontar. No toca
--     la caja (la plata ya salió) ni las cuotas ya liquidadas.

-- ── 1. Reparto de cuotas ────────────────────────────────────────────────────

-- Inserta p_cuotas cuotas que suman p_monto. p_previas = cuotas ya descontadas
-- de ese préstamo: la numeración sigue desde ahí.
create or replace function public.repartir_cuotas_prestamo(
  p_empleado public.empleados,
  p_gasto_id uuid,
  p_concepto text,
  p_monto numeric,
  p_cuotas integer,
  p_previas integer,
  p_frecuencia text,
  p_desde date
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actual date := public.quincena_actual();
  v_quincena date;
  v_total integer := p_previas + p_cuotas;
  -- Cuotas en pesos enteros; la última se lleva el residuo.
  v_cuota numeric := trunc(p_monto / p_cuotas);
begin
  if p_frecuencia is null or p_frecuencia not in ('quincenal', 'mensual') then
    raise exception 'El préstamo se cobra cada quincena o cada mes';
  end if;

  if v_cuota <= 0 then
    raise exception 'Son demasiadas cuotas para ese monto';
  end if;

  if p_desde is null then
    v_quincena := public.quincena_abierta_desde(p_empleado.id, v_actual);
  else
    v_quincena := public.quincena_de(p_desde);
    if v_quincena < v_actual then
      raise exception 'La primera cuota no puede caer en una quincena que ya pasó';
    end if;
    if v_quincena >= v_actual + interval '1 year' then
      raise exception 'La primera cuota debe caer dentro del próximo año';
    end if;
    if public.quincena_liquidada(p_empleado.id, v_quincena) then
      raise exception 'Esa quincena ya está liquidada; elige otra para la primera cuota';
    end if;
  end if;

  for i in 1..p_cuotas loop
    insert into public.empleado_movimientos
      (empresa_id, empleado_id, quincena, tipo, concepto, monto, caja_movimiento_id, cuota, cuotas, usuario_id)
    values
      (p_empleado.empresa_id, p_empleado.id, v_quincena, 'prestamo',
       case when v_total = 1 then p_concepto
            else p_concepto || ' (cuota ' || (p_previas + i) || '/' || v_total || ')' end,
       case when i = p_cuotas then p_monto - v_cuota * (p_cuotas - 1) else v_cuota end,
       p_gasto_id,
       case when v_total = 1 then null else p_previas + i end,
       case when v_total = 1 then null else v_total end,
       auth.uid());

    -- Mensual: la misma mitad del mes siguiente (el 1 o el 16). Una quincena
    -- futura no se puede liquidar, así que solo hay que mirar la primera.
    v_quincena := case when p_frecuencia = 'mensual'
                       then (v_quincena + interval '1 month')::date
                       else public.quincena_siguiente(v_quincena) end;
  end loop;
end;
$$;

revoke execute on function public.repartir_cuotas_prestamo(public.empleados, uuid, text, numeric, integer, integer, text, date)
  from public, anon, authenticated;

-- ── 2. Prestar con frecuencia y quincena de inicio ──────────────────────────

-- Cambia la firma: se borra la anterior para que no queden dos versiones.
drop function if exists public.prestar_a_empleado(uuid, numeric, text, integer, public.metodo_pago_venta);

create or replace function public.prestar_a_empleado(
  p_empleado_id uuid,
  p_monto numeric,
  p_concepto text,
  p_cuotas integer default 1,
  p_metodo_pago public.metodo_pago_venta default 'efectivo',
  p_frecuencia text default 'quincenal',
  p_desde date default null
) returns public.caja_movimientos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_concepto text := coalesce(nullif(btrim(p_concepto), ''), 'Préstamo');
  v_gasto public.caja_movimientos;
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
  v_gasto := public.registrar_gasto_caja_interno(
    'prestamo', v_empleado.nombre || ' – ' || v_concepto, p_monto, p_metodo_pago);

  perform public.repartir_cuotas_prestamo(
    v_empleado, v_gasto.id, v_concepto, p_monto, p_cuotas, 0, p_frecuencia, p_desde);

  return v_gasto;
end;
$$;

revoke execute on function public.prestar_a_empleado(uuid, numeric, text, integer, public.metodo_pago_venta, text, date) from public, anon;
grant execute on function public.prestar_a_empleado(uuid, numeric, text, integer, public.metodo_pago_venta, text, date) to authenticated;

-- ── 3. Reprogramar lo que falta ─────────────────────────────────────────────

-- p_movimiento_id: cualquier cuota del préstamo. Las cuotas pendientes se anulan
-- con el motivo (quedan tachadas en la libreta) y su suma se reparte de nuevo.
create or replace function public.reprogramar_prestamo(
  p_movimiento_id uuid,
  p_cuotas integer,
  p_frecuencia text,
  p_desde date,
  p_motivo text
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_movimiento public.empleado_movimientos;
  v_empleado public.empleados;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_pendiente numeric;
  v_previas integer;
begin
  select * into v_movimiento
  from public.empleado_movimientos
  where id = p_movimiento_id and empresa_id = public.current_empresa_id();

  if not found then
    raise exception 'El movimiento no existe';
  end if;

  -- Valida admin y bloquea al trabajador: nadie liquida mientras se reparte.
  v_empleado := public.empleado_para_operar(v_movimiento.empleado_id);

  if v_movimiento.tipo <> 'prestamo' or v_movimiento.caja_movimiento_id is null then
    raise exception 'Solo se reprograman préstamos entregados desde la caja';
  end if;

  if v_motivo is null then
    raise exception 'Indica el motivo para reprogramar el préstamo';
  end if;

  if p_cuotas is null or p_cuotas < 1 or p_cuotas > 24 then
    raise exception 'Las cuotas deben ser entre 1 y 24';
  end if;

  if p_desde is null then
    raise exception 'Indica desde qué quincena se descuenta';
  end if;

  select coalesce(sum(monto) filter (where liquidacion_id is null), 0),
         count(*) filter (where liquidacion_id is not null)
    into v_pendiente, v_previas
  from public.empleado_movimientos
  where caja_movimiento_id = v_movimiento.caja_movimiento_id and anulado_at is null;

  if v_pendiente = 0 then
    raise exception 'Este préstamo no tiene cuotas pendientes';
  end if;

  -- La auditoría deja una sola línea (abajo), no una anulación y un préstamo nuevo.
  perform set_config('vidriosystem.reprogramando_prestamo', 'on', true);

  update public.empleado_movimientos
  set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = 'Reprogramado: ' || v_motivo
  where caja_movimiento_id = v_movimiento.caja_movimiento_id
    and anulado_at is null and liquidacion_id is null;

  perform public.repartir_cuotas_prestamo(
    v_empleado, v_movimiento.caja_movimiento_id,
    regexp_replace(v_movimiento.concepto, ' \(cuota \d+/\d+\)$', ''),
    v_pendiente, p_cuotas, v_previas, p_frecuencia, p_desde);

  perform set_config('vidriosystem.reprogramando_prestamo', 'off', true);

  perform public.auditar_empresa(v_empleado.empresa_id, 'trabajador_reprogramado',
    format('Reprogramó el préstamo de %s: %s en %s %s desde el %s. Motivo: %s',
           v_empleado.nombre, public.auditoria_cop(v_pendiente), p_cuotas,
           case when p_cuotas = 1 then 'cuota'
                when p_frecuencia = 'mensual' then 'cuotas mensuales'
                else 'cuotas quincenales' end,
           to_char(public.quincena_de(p_desde), 'DD/MM/YYYY'), v_motivo),
    'trabajador:' || v_empleado.id);
end;
$$;

revoke execute on function public.reprogramar_prestamo(uuid, integer, text, date, text) from public, anon;
grant execute on function public.reprogramar_prestamo(uuid, integer, text, date, text) to authenticated;

-- ── 4. Auditoría: callada mientras se reprograma ────────────────────────────
-- Igual que en 20261206180000, más la primera condición.

create or replace function public.auditoria_empleado_movimientos()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_nombre text;
  v_ref text := 'trabajador:' || new.empleado_id;
begin
  if current_setting('vidriosystem.reprogramando_prestamo', true) = 'on' then
    return null; -- reprogramar_prestamo deja su propia línea
  end if;
  if new.liquidacion_id is not null and tg_op = 'UPDATE' and new.anulado_at is not distinct from old.anulado_at then
    return null; -- solo se asignó a una liquidación
  end if;
  select nombre into v_nombre from public.empleados where id = new.empleado_id;
  if tg_op = 'INSERT' and new.tipo in ('prestamo', 'adelanto', 'bono', 'otro_descuento', 'otro_a_favor')
     and (new.cuota is null or new.cuota = 1) and new.origen_liquidacion_id is null then
    perform public.auditar_empresa(new.empresa_id, 'trabajador_' || new.tipo,
      format('%s a %s: %s%s', case new.tipo when 'prestamo' then 'Préstamo' when 'adelanto' then 'Adelanto'
                                when 'bono' then 'Bono' when 'otro_descuento' then 'Descuento' else 'Pago adicional' end,
             coalesce(v_nombre, 'un trabajador'), public.auditoria_cop(new.monto),
             coalesce(' (' || nullif(trim(new.concepto), '') || ')', '')), v_ref);
  elsif tg_op = 'UPDATE' and new.anulado_at is not null and old.anulado_at is null
        and (new.cuota is null or new.cuota = 1) then
    perform public.auditar_empresa(new.empresa_id, 'trabajador_anulado',
      format('Anuló un %s de %s (%s). Motivo: %s', new.tipo, coalesce(v_nombre, 'un trabajador'),
             public.auditoria_cop(new.monto), coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')), v_ref);
  end if;
  return null;
end;
$$;
