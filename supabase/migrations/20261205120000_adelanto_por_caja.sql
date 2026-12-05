-- El adelanto a un trabajador sale de la caja.
--
-- Hasta aquí «Otro movimiento → Adelanto» solo lo anotaba en la libreta: se le
-- descontaba en la quincena, pero nunca salía de la caja. Al liquidar sale el
-- neto (ya con el adelanto restado), así que esa plata no quedaba como salida
-- en ningún lado y el cierre daba faltante (pasó en producción, 2026-12-05).
--
-- Un adelanto es plata entregada igual que un préstamo: ahora se registra con
-- prestar_a_empleado (botón «Préstamo o adelanto»), que hace el gasto en caja
-- y el descuento en la quincena. registrar_movimiento_empleado deja de aceptar
-- 'adelanto'. Los adelantos que ya existen no cambian: se liquidan y anulan
-- como siempre. El valor del enum se queda por ellos.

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
  if p_tipo = 'adelanto' then
    raise exception 'Los adelantos salen de la caja: regístralos con «Préstamo o adelanto»';
  end if;

  if p_tipo not in ('bono', 'otro_a_favor', 'otro_descuento') then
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
