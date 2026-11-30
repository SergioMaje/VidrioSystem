-- Nómina y préstamos solo desde Trabajadores.
--
-- Hasta aquí los gastos 'nomina' y 'prestamo' se podían registrar a mano en
-- Caja. Hechos ahí no quedan en la cuenta del trabajador (nadie le descuenta
-- el préstamo), y una nómina anotada a mano y luego liquidada desde caja se
-- contaría dos veces en Reportes → Resultado.
--
-- registrar_gasto_caja (el RPC del gasto manual) ahora las rechaza. La
-- libreta las sigue creando con registrar_gasto_caja_interno, que tiene el
-- cuerpo de siempre y no se expone a los clientes. prestar_a_empleado y
-- liquidar_quincena se redefinen solo para llamar a la interna; el resto de su
-- cuerpo es igual al de 20261129120000.
--
-- Los gastos de esas categorías que ya existen no cambian.

-- ── 1. Gasto interno y gasto manual ─────────────────────────────────────────

-- El cuerpo es el de registrar_gasto_caja en 20261106120100. Lo llaman el
-- RPC público y la libreta; no se expone a los clientes.
create or replace function public.registrar_gasto_caja_interno(
  p_categoria public.categoria_gasto,
  p_concepto text,
  p_monto numeric,
  p_metodo_pago public.metodo_pago_venta
) returns public.caja_movimientos
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_usuario uuid := auth.uid();
  v_sesion public.cash_register_sessions;
  v_disponible numeric;
  v_movimiento public.caja_movimientos;
begin
  if v_usuario is null then
    raise exception 'Debes iniciar sesión para registrar un gasto';
  end if;

  if p_categoria = 'reverso_anulacion'::public.categoria_gasto then
    raise exception 'Los reversos de anulación solo los genera la anulación de una venta';
  end if;

  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto del gasto debe ser mayor a cero';
  end if;

  if p_concepto is null or length(trim(p_concepto)) = 0 then
    raise exception 'Describe el gasto';
  end if;

  -- El lock serializa contra otro gasto simultáneo: sin él, dos retiros podrían
  -- validar cada uno contra el mismo disponible y vaciar el cajón de más.
  select * into v_sesion
  from public.cash_register_sessions
  where status = 'open'::public.estado_caja and empresa_id = public.current_empresa_id()
  for update;

  if not found then
    raise exception 'Debes abrir caja antes de registrar un gasto';
  end if;

  if p_metodo_pago = 'efectivo'::public.metodo_pago_venta then
    v_disponible := public.efectivo_disponible_caja(v_sesion.id);

    if p_monto > v_disponible then
      raise exception 'No hay tanto efectivo en caja: disponible %', v_disponible;
    end if;
  end if;

  insert into public.caja_movimientos (session_id, categoria, concepto, monto, metodo_pago, usuario_id)
  values (v_sesion.id, p_categoria, trim(p_concepto), p_monto, p_metodo_pago, v_usuario)
  returning * into v_movimiento;

  return v_movimiento;
end;
$function$;

revoke execute on function public.registrar_gasto_caja_interno(public.categoria_gasto, text, numeric, public.metodo_pago_venta)
  from public, anon, authenticated;

-- El gasto manual de Caja: todo menos nómina y préstamo.
create or replace function public.registrar_gasto_caja(
  p_categoria public.categoria_gasto,
  p_concepto text,
  p_monto numeric,
  p_metodo_pago public.metodo_pago_venta
) returns public.caja_movimientos
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_categoria in ('nomina'::public.categoria_gasto, 'prestamo'::public.categoria_gasto) then
    raise exception 'La nómina y los préstamos a trabajadores se registran desde Trabajadores';
  end if;

  return public.registrar_gasto_caja_interno(p_categoria, p_concepto, p_monto, p_metodo_pago);
end;
$function$;

-- ── 2. La libreta usa el gasto interno ──────────────────────────────────────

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
  v_gasto := public.registrar_gasto_caja_interno(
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
    v_gasto := public.registrar_gasto_caja_interno(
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
