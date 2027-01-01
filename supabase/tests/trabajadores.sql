-- Pruebas de la libreta de trabajadores por quincena.
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la
-- base local. Mismo esquema de utilidades que categorias_gasto.sql.
--
--   npm run test:db

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;

begin;

create function pg_temp.id(k text) returns uuid language sql as
  $$ select current_setting('t.' || k)::uuid $$;

create function pg_temp.guardar(k text, v uuid) returns uuid language sql as
  $$ select set_config('t.' || k, v::text, true)::uuid $$;

create function pg_temp.como(k text) returns void language sql as
  $$ select set_config('request.jwt.claims',
       json_build_object('sub', current_setting('t.' || k), 'role', 'authenticated')::text, true) $$;

create function pg_temp.afirmar(p_ok boolean, p_mensaje text) returns void language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'FALLA: %', p_mensaje;
  end if;
end $$;

-- Corre un SQL y afirma que falla con un mensaje que contiene p_texto.
create function pg_temp.falla(p_sql text, p_texto text, p_mensaje text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_texto in sqlerrm) = 0 then
      raise exception 'FALLA: % (error inesperado: %)', p_mensaje, sqlerrm;
    end if;
    return;
  end;
  raise exception 'FALLA: % (no falló)', p_mensaje;
end $$;

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
end $$;

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid());
select pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Prueba trabajadores 1'),
  (pg_temp.id('e2'), 'Prueba trabajadores 2');

select pg_temp.guardar('admin', gen_random_uuid());
select pg_temp.guardar('vendedor', gen_random_uuid());
select pg_temp.guardar('admin2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin'), 'admin.trab@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Admin"}'),
  (pg_temp.id('vendedor'), 'vendedor.trab@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}'),
  (pg_temp.id('admin2'), 'admin2.trab@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"Admin 2"}');

-- Las quincenas de prueba son relativas a hoy para que liquidar no choque con
-- "aún no empieza".
select set_config('t.q0', public.quincena_actual()::text, true);
select set_config('t.q1', public.quincena_siguiente(public.quincena_actual())::text, true);
select set_config('t.q2', public.quincena_siguiente(public.quincena_siguiente(public.quincena_actual()))::text, true);
create function pg_temp.q(k text) returns date language sql as $$ select current_setting('t.' || k)::date $$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Quincenas
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.afirmar(public.quincena_de('2026-11-15') = '2026-11-01', 'el 15 es de la primera quincena');
select pg_temp.afirmar(public.quincena_de('2026-11-16') = '2026-11-16', 'el 16 abre la segunda');
select pg_temp.afirmar(public.quincena_de('2026-02-28') = '2026-02-16', 'fin de febrero');
select pg_temp.afirmar(public.quincena_siguiente('2026-11-16') = '2026-12-01', 'la segunda pasa al mes siguiente');
select pg_temp.afirmar(public.quincena_siguiente('2026-12-16') = '2027-01-01', 'cruza el año');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. El admin crea un trabajador; el vendedor no lo ve ni lo crea
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;
with x as (
  insert into public.empleados (nombre, cargo, salario_quincenal, tarifa_hora_extra)
  values ('Juan Instalador', 'Instalador', 700000, 8000) returning id
) select pg_temp.guardar('juan', id) from x;
reset role;

select pg_temp.afirmar(
  (select empresa_id from public.empleados where id = pg_temp.id('juan')) = pg_temp.id('e1'),
  'el trabajador queda en la empresa del admin');

select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar((select count(*) from public.empleados) = 0, 'el vendedor no ve trabajadores');
select pg_temp.falla(
  $$ insert into public.empleados (nombre) values ('Colado') $$,
  'row-level security', 'el vendedor no crea trabajadores');
select pg_temp.falla(
  format($$ select public.registrar_hora_extra(%L, %L, 2) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'Solo un administrador', 'el vendedor no registra horas extra');
reset role;

select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.afirmar((select count(*) from public.empleados) = 0, 'otra vidriería no ve el trabajador');
select pg_temp.falla(
  format($$ select public.registrar_hora_extra(%L, %L, 2) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'no existe', 'otra vidriería no le registra movimientos');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Movimientos
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;

select pg_temp.afirmar(
  (public.registrar_hora_extra(pg_temp.id('juan'), pg_temp.q('q0'), 5)).monto = 40000,
  'horas extra = horas × tarifa del trabajador');
select pg_temp.afirmar(
  (public.registrar_hora_extra(pg_temp.id('juan'), pg_temp.q('q0') + 3, 2, 'Domingo', 12000)).monto = 24000,
  'tarifa indicada a mano; la fecha se lleva a su quincena');
select pg_temp.afirmar(
  (select count(*) from public.empleado_movimientos where quincena = pg_temp.q('q0')) = 2,
  'ambas horas extra quedan en la misma quincena');

-- Movimientos directos prohibidos: todo pasa por RPC.
select pg_temp.falla(
  format($$ insert into public.empleado_movimientos (empleado_id, quincena, tipo, concepto, monto, usuario_id)
            values (%L, %L, 'bono', 'x', 1, %L) $$, pg_temp.id('juan'), pg_temp.q('q0'), pg_temp.id('admin')),
  'permission denied', 'no se insertan movimientos sin RPC');

select pg_temp.falla(
  format($$ select public.registrar_movimiento_empleado(%L, %L, 'salario', 'x', 1) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'no se registra a mano', 'el salario no se registra a mano');

select pg_temp.falla(
  format($$ select public.registrar_movimiento_empleado(%L, %L, 'adelanto', 'x', 1) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'salen de la caja', 'el adelanto no se anota a mano: va por la caja');

with x as (
  select (public.registrar_movimiento_empleado(pg_temp.id('juan'), pg_temp.q('q0'), 'otro_descuento', 'Descuento', 100000)).id
) select pg_temp.guardar('adelanto', id) from x;

with x as (
  select (public.registrar_movimiento_empleado(pg_temp.id('juan'), pg_temp.q('q0'), 'bono', 'Bono por error', 50000)).id
) select pg_temp.guardar('bono', id) from x;

select pg_temp.afirmar(
  (public.anular_movimiento_empleado(pg_temp.id('bono'), 'Se anotó mal')).anulado_at is not null,
  'un movimiento abierto se anula');

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Liquidar: salario + extras − adelanto
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.falla(
  format($$ select public.liquidar_quincena(%L, %L, 700000) $$, pg_temp.id('juan'), pg_temp.q('q1')),
  'aún no empieza', 'no se liquida una quincena futura');

with x as (
  select (public.liquidar_quincena(pg_temp.id('juan'), pg_temp.q('q0'), 700000)).id
) select pg_temp.guardar('liq0', id) from x;

select pg_temp.afirmar(
  (select total_a_favor = 764000 and total_en_contra = 100000 and neto = 664000
     from public.empleado_liquidaciones where id = pg_temp.id('liq0')),
  'neto = 700.000 + 40.000 + 24.000 − 100.000 (el bono anulado no cuenta)');

select pg_temp.afirmar(
  (select count(*) from public.empleado_movimientos
     where liquidacion_id = pg_temp.id('liq0')) = 4,
  'salario, dos extras y el adelanto quedan liquidados (el anulado también se marca)');

select pg_temp.falla(
  format($$ select public.registrar_hora_extra(%L, %L, 1) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'ya está liquidada', 'no se agregan movimientos a una quincena liquidada');
select pg_temp.falla(
  format($$ select public.anular_movimiento_empleado(%L, 'x') $$, pg_temp.id('adelanto')),
  'reabre la quincena', 'no se anula un movimiento liquidado');
select pg_temp.falla(
  format($$ select public.liquidar_quincena(%L, %L) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'ya está liquidada', 'no se liquida dos veces');

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Reabrir: el salario puesto por la liquidación se anula
-- ════════════════════════════════════════════════════════════════════════════
select public.reabrir_quincena(pg_temp.id('liq0'), 'Faltó un bono');

select pg_temp.afirmar(
  (select count(*) from public.empleado_movimientos
     where quincena = pg_temp.q('q0') and liquidacion_id is not null) = 0,
  'al reabrir, los movimientos quedan abiertos');
select pg_temp.afirmar(
  (select anulado_at is not null from public.empleado_movimientos
     where quincena = pg_temp.q('q0') and tipo = 'salario'),
  'el salario de la liquidación reabierta queda anulado');

-- Se vuelve a liquidar sin salario y con un descuento mayor: queda debiendo.
select public.registrar_movimiento_empleado(pg_temp.id('juan'), pg_temp.q('q0'), 'otro_descuento', 'Vidrio roto', 200000);

with x as (
  select (public.liquidar_quincena(pg_temp.id('juan'), pg_temp.q('q0'))).id
) select pg_temp.guardar('liq0b', id) from x;

select pg_temp.afirmar(
  (select neto = -236000 from public.empleado_liquidaciones where id = pg_temp.id('liq0b')),
  'neto negativo: 64.000 − 300.000');

-- ════════════════════════════════════════════════════════════════════════════
-- 6. El saldo negativo pasa a la siguiente quincena
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.afirmar(
  (select monto = 236000 and tipo = 'saldo_pendiente'
     from public.empleado_movimientos
     where quincena = pg_temp.q('q1') and origen_liquidacion_id = pg_temp.id('liq0b') and anulado_at is null),
  'el saldo en contra aparece en la quincena siguiente');

select pg_temp.falla(
  format($$ select public.anular_movimiento_empleado(id, 'x') from public.empleado_movimientos
            where origen_liquidacion_id = %L $$, pg_temp.id('liq0b')),
  'reabriendo esa quincena', 'el saldo pendiente no se anula a mano');

-- Reabrir la quincena se lleva el saldo que había pasado.
select public.reabrir_quincena(pg_temp.id('liq0b'), 'Revisar descuento');
select pg_temp.afirmar(
  (select count(*) from public.empleado_movimientos
     where quincena = pg_temp.q('q1') and anulado_at is null) = 0,
  'al reabrir, el saldo trasladado se anula');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 7. Liquidaciones fuera del alcance del vendedor
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar((select count(*) from public.empleado_movimientos) = 0, 'el vendedor no ve movimientos');
select pg_temp.afirmar((select count(*) from public.empleado_liquidaciones) = 0, 'el vendedor no ve liquidaciones');
select pg_temp.falla(
  format($$ select public.liquidar_quincena(%L, %L) $$, pg_temp.id('juan'), pg_temp.q('q0')),
  'Solo un administrador', 'el vendedor no liquida');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 8. Préstamo desde la libreta: sale de la caja y se descuenta en cuotas
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;

with x as (
  insert into public.empleados (nombre, salario_quincenal, tarifa_hora_extra)
  values ('Ana Cortadora', 500000, 7000) returning id
) select pg_temp.guardar('ana', id) from x;

select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 100000, 'x') $$, pg_temp.id('ana')),
  'abrir caja', 'sin caja abierta no se presta');

with x as (
  insert into public.cash_register_sessions (opened_by, opening_amount)
  values (pg_temp.id('admin'), 500000) returning id
) select pg_temp.guardar('caja', id) from x;
reset role;

select pg_temp.como('admin');
set local role authenticated;

select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 900000, 'Moto') $$, pg_temp.id('ana')),
  'No hay tanto efectivo', 'no se presta más efectivo del que hay en caja');

with x as (
  select (public.prestar_a_empleado(pg_temp.id('ana'), 100000, 'Arreglo moto', 3)).id
) select pg_temp.guardar('gasto_prestamo', id) from x;
reset role;

select pg_temp.afirmar(
  (select categoria = 'prestamo' and monto = 100000 and concepto like 'Ana Cortadora%'
     from public.caja_movimientos where id = pg_temp.id('gasto_prestamo')),
  'el préstamo queda como gasto de caja con el nombre del trabajador');
select pg_temp.afirmar(
  public.efectivo_disponible_caja(pg_temp.id('caja')) = 400000,
  'el préstamo en efectivo sale del cajón');
select pg_temp.afirmar(
  (select array_agg(monto order by quincena) = array[33333, 33333, 33334]::numeric[]
      and array_agg(quincena order by quincena) = array[pg_temp.q('q0'), pg_temp.q('q1'), pg_temp.q('q2')]
     from public.empleado_movimientos
     where caja_movimiento_id = pg_temp.id('gasto_prestamo')),
  'tres cuotas en pesos enteros, una por quincena, la última con el residuo');

-- El gasto de la libreta no se anula desde Caja.
select pg_temp.como('admin');
set local role authenticated;
select pg_temp.falla(
  format($$ select public.anular_movimiento_caja(%L, 'x') $$, pg_temp.id('gasto_prestamo')),
  'anúlalo desde Trabajadores', 'el préstamo no se anula desde Caja');

-- ════════════════════════════════════════════════════════════════════════════
-- 9. Liquidar con forma de pago
-- ════════════════════════════════════════════════════════════════════════════
-- Neto = 500.000 − 33.333 = 466.667, más de lo que queda en el cajón.
select pg_temp.falla(
  format($$ select public.liquidar_quincena(%L, %L, 500000, 'efectivo') $$, pg_temp.id('ana'), pg_temp.q('q0')),
  'No hay tanto efectivo', 'no se paga en efectivo lo que no hay');
select pg_temp.afirmar(
  not exists (select 1 from public.empleado_movimientos where empleado_id = pg_temp.id('ana') and tipo = 'salario'),
  'el intento fallido no deja salario ni liquidación');

with x as (
  select (public.liquidar_quincena(pg_temp.id('ana'), pg_temp.q('q0'), 500000, 'transferencia')).id
) select pg_temp.guardar('liq_ana', id) from x;
reset role;

select pg_temp.afirmar(
  (select l.forma_pago = 'transferencia' and m.categoria = 'nomina' and m.monto = 466667
          and m.metodo_pago = 'transferencia'
     from public.empleado_liquidaciones l join public.caja_movimientos m on m.id = l.caja_movimiento_id
     where l.id = pg_temp.id('liq_ana')),
  'pagar por transferencia registra el gasto de nómina por el neto');
select pg_temp.afirmar(
  public.efectivo_disponible_caja(pg_temp.id('caja')) = 400000,
  'la nómina por transferencia no toca el cajón');

-- Con cuotas ya descontadas, el préstamo no se anula.
select pg_temp.como('admin');
set local role authenticated;
select pg_temp.falla(
  format($$ select public.anular_movimiento_empleado(id, 'x') from public.empleado_movimientos
            where caja_movimiento_id = %L and quincena = %L $$, pg_temp.id('gasto_prestamo'), pg_temp.q('q1')),
  'Ya se descontaron cuotas', 'no se anula un préstamo con cuotas liquidadas');

-- Reabrir anula el gasto de nómina.
select public.reabrir_quincena(pg_temp.id('liq_ana'), 'Se pagó en efectivo');
reset role;
select pg_temp.afirmar(
  (select m.anulado_at is not null
     from public.empleado_liquidaciones l join public.caja_movimientos m on m.id = l.caja_movimiento_id
     where l.id = pg_temp.id('liq_ana')),
  'reabrir la quincena anula el pago en caja');

-- Pagado por fuera: se liquida sin tocar la caja.
select pg_temp.como('admin');
set local role authenticated;
with x as (
  select (public.liquidar_quincena(pg_temp.id('ana'), pg_temp.q('q0'), 300000, 'por_fuera')).id
) select pg_temp.guardar('liq_ana2', id) from x;
reset role;
select pg_temp.afirmar(
  (select forma_pago = 'por_fuera' and caja_movimiento_id is null and neto = 266667
     from public.empleado_liquidaciones where id = pg_temp.id('liq_ana2')),
  'por fuera: liquidada sin gasto de caja');

-- Efectivo con plata suficiente: sale del cajón.
select pg_temp.como('admin');
set local role authenticated;
select public.reabrir_quincena(pg_temp.id('liq_ana2'), 'Se paga desde caja');
with x as (
  select (public.liquidar_quincena(pg_temp.id('ana'), pg_temp.q('q0'), 200000, 'efectivo')).id
) select pg_temp.guardar('liq_ana3', id) from x;
reset role;
select pg_temp.afirmar(
  public.efectivo_disponible_caja(pg_temp.id('caja')) = 400000 - 166667,
  'la nómina en efectivo sale del cajón por el neto');

-- Si la quincena actual ya está liquidada, un préstamo nuevo empieza en la siguiente.
select pg_temp.como('admin');
set local role authenticated;
with x as (
  select (public.prestar_a_empleado(pg_temp.id('ana'), 50000, 'Adelanto', 1, 'transferencia')).id
) select pg_temp.guardar('gasto_p2', id) from x;
reset role;
select pg_temp.afirmar(
  (select quincena = pg_temp.q('q1') from public.empleado_movimientos where caja_movimiento_id = pg_temp.id('gasto_p2')),
  'el descuento cae en la primera quincena abierta');

-- Anular un préstamo abierto anula sus cuotas y su gasto.
select pg_temp.como('admin');
set local role authenticated;
select public.anular_movimiento_empleado(
  (select id from public.empleado_movimientos where caja_movimiento_id = pg_temp.id('gasto_p2')), 'Se devolvió');
reset role;
select pg_temp.afirmar(
  (select anulado_at is not null from public.caja_movimientos where id = pg_temp.id('gasto_p2')),
  'anular el préstamo anula el gasto de caja');

-- ════════════════════════════════════════════════════════════════════════════
-- Cobro mensual, quincena de inicio y reprogramación
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;
with x as (
  insert into public.empleados (nombre, salario_quincenal) values ('Luis Mensual', 500000) returning id
) select pg_temp.guardar('luis', id) from x;

with x as (
  select (public.prestar_a_empleado(pg_temp.id('luis'), 100000, 'Nevera', 3, 'transferencia', 'mensual', pg_temp.q('q1'))).id
) select pg_temp.guardar('gasto_mensual', id) from x;
reset role;
select pg_temp.afirmar(
  (select array_agg(monto order by quincena) = array[33333, 33333, 33334]::numeric[]
      and array_agg(quincena order by quincena) = array[pg_temp.q('q1'),
            (pg_temp.q('q1') + interval '1 month')::date, (pg_temp.q('q1') + interval '2 months')::date]
     from public.empleado_movimientos where caja_movimiento_id = pg_temp.id('gasto_mensual')),
  'mensual: una cuota al mes, en la misma mitad, desde la quincena elegida');

select pg_temp.como('admin');
set local role authenticated;
select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 1000, 'x', 1, 'transferencia', 'quincenal', %L) $$,
         pg_temp.id('luis'), pg_temp.q('q0') - 1),
  'que ya pasó', 'la primera cuota no cae en una quincena pasada');
select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 1000, 'x', 1, 'transferencia', 'quincenal', %L) $$,
         pg_temp.id('luis'), pg_temp.q('q0') + 400),
  'próximo año', 'la primera cuota no queda a más de un año');
select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 1000, 'x', 1, 'transferencia', 'semanal') $$, pg_temp.id('luis')),
  'cada quincena o cada mes', 'solo quincenal o mensual');
select pg_temp.falla(
  format($$ select public.prestar_a_empleado(%L, 10, 'x', 24, 'transferencia') $$, pg_temp.id('luis')),
  'demasiadas cuotas', 'no quedan cuotas en cero');

-- El caso real: seis cuotas quincenales que debían ser mensuales.
with x as (
  select (public.prestar_a_empleado(pg_temp.id('luis'), 600001, 'Moto', 6, 'transferencia')).id
) select pg_temp.guardar('gasto_moto', id) from x;
select pg_temp.guardar('cuota_moto', id) from public.empleado_movimientos
  where caja_movimiento_id = pg_temp.id('gasto_moto') and cuota = 1;

select pg_temp.falla(
  format($$ select public.reprogramar_prestamo(%L, 6, 'mensual', %L, ' ') $$, pg_temp.id('cuota_moto'), pg_temp.q('q1')),
  'Indica el motivo', 'reprogramar exige motivo');
select public.reprogramar_prestamo(pg_temp.id('cuota_moto'), 6, 'mensual', pg_temp.q('q1'), 'Se cobra al mes');
reset role;
select pg_temp.afirmar(
  (select count(*) = 6 and sum(monto) = 600001 and min(quincena) = pg_temp.q('q1')
      and max(quincena) = (pg_temp.q('q1') + interval '5 months')::date
      and count(distinct extract(day from quincena)) = 1
      and bool_and(concepto = 'Moto (cuota ' || cuota || '/6)')
     from public.empleado_movimientos
     where caja_movimiento_id = pg_temp.id('gasto_moto') and anulado_at is null),
  'reprogramar: seis cuotas mensuales por el mismo total y sin repetir el rótulo');
select pg_temp.afirmar(
  (select count(*) = 6 and bool_and(motivo_anulacion = 'Reprogramado: Se cobra al mes')
     from public.empleado_movimientos
     where caja_movimiento_id = pg_temp.id('gasto_moto') and anulado_at is not null),
  'las cuotas viejas quedan anuladas con su motivo');
select pg_temp.afirmar(
  (select anulado_at is null and monto = 600001 from public.caja_movimientos where id = pg_temp.id('gasto_moto')),
  'reprogramar no toca el gasto de caja');
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria
     where referencia = 'trabajador:' || pg_temp.id('luis') and accion = 'trabajador_reprogramado')
  and not exists (select 1 from public.empresa_auditoria
     where referencia = 'trabajador:' || pg_temp.id('luis') and accion = 'trabajador_anulado'),
  'la auditoría deja una sola línea');

-- Con una cuota ya liquidada, solo se reparte lo que falta.
select pg_temp.como('admin');
set local role authenticated;
with x as (
  select (public.prestar_a_empleado(pg_temp.id('luis'), 90000, 'Lentes', 3, 'transferencia')).id
) select pg_temp.guardar('gasto_lentes', id) from x;
select public.liquidar_quincena(pg_temp.id('luis'), pg_temp.q('q0'), 500000, 'por_fuera');
select pg_temp.guardar('cuota_lentes', id) from public.empleado_movimientos
  where caja_movimiento_id = pg_temp.id('gasto_lentes') and cuota = 2;
select pg_temp.falla(
  format($$ select public.reprogramar_prestamo(%L, 2, 'mensual', %L, 'x') $$, pg_temp.id('cuota_lentes'), pg_temp.q('q0')),
  'ya está liquidada', 'no se reprograma hacia una quincena liquidada');
select public.reprogramar_prestamo(pg_temp.id('cuota_lentes'), 4, 'quincenal', pg_temp.q('q1'), 'Más plazo');
reset role;
select pg_temp.afirmar(
  (select count(*) filter (where liquidacion_id is not null and monto = 30000 and cuota = 1) = 1
      and count(*) filter (where liquidacion_id is null and monto = 15000) = 4
      and min(cuota) filter (where liquidacion_id is null) = 2 and max(cuota) = 5
      and sum(monto) = 90000
     from public.empleado_movimientos
     where caja_movimiento_id = pg_temp.id('gasto_lentes') and anulado_at is null),
  'la cuota liquidada queda intacta y la numeración sigue');

-- Ni el vendedor ni otra vidriería reprograman.
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.falla(
  format($$ select public.reprogramar_prestamo(%L, 2, 'mensual', %L, 'x') $$, pg_temp.id('cuota_lentes'), pg_temp.q('q1')),
  'Solo un administrador', 'el vendedor no reprograma');
reset role;
select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.falla(
  format($$ select public.reprogramar_prestamo(%L, 2, 'mensual', %L, 'x') $$, pg_temp.id('cuota_lentes'), pg_temp.q('q1')),
  'El movimiento no existe', 'otra vidriería no reprograma');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- Datos personales: el admin los guarda; los checks y el aislamiento se cumplen
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;
update public.empleados set
  fecha_nacimiento = '1990-05-20', tipo_sangre = 'O+', eps = 'Sura',
  direccion = 'Calle 10 # 20-30', observaciones = 'Alérgico a la penicilina',
  contacto1_nombre = 'María', contacto1_parentesco = 'Esposa', contacto1_telefono = '3001234567',
  contacto2_nombre = 'Pedro', contacto2_parentesco = 'Hermano', contacto2_telefono = '3109876543'
where id = pg_temp.id('juan');
select pg_temp.afirmar(
  (select fecha_nacimiento = '1990-05-20' and tipo_sangre = 'O+' and eps = 'Sura'
      and direccion = 'Calle 10 # 20-30' and observaciones = 'Alérgico a la penicilina'
      and contacto1_telefono = '3001234567' and contacto2_nombre = 'Pedro'
   from public.empleados where id = pg_temp.id('juan')),
  'el admin guarda y lee los datos personales');
select pg_temp.falla(
  format($$ update public.empleados set tipo_sangre = 'X+' where id = %L $$, pg_temp.id('juan')),
  'empleados_tipo_sangre_valido', 'tipo de sangre fuera de la lista');
select pg_temp.falla(
  format($$ update public.empleados set fecha_nacimiento = current_date + 1 where id = %L $$, pg_temp.id('juan')),
  'empleados_fecha_nacimiento_valida', 'fecha de nacimiento en el futuro');
select pg_temp.falla(
  format($$ update public.empleados set observaciones = repeat('x', 1001) where id = %L $$, pg_temp.id('juan')),
  'empleados_datos_personales_largo', 'observaciones de más de 1000 caracteres');
reset role;

select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(
  (select count(*) from public.empleados where id = pg_temp.id('juan')) = 0,
  'el vendedor no ve los datos personales');
update public.empleados set tipo_sangre = 'AB-' where id = pg_temp.id('juan');
reset role;

select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.afirmar(
  (select count(*) from public.empleados where id = pg_temp.id('juan')) = 0,
  'el admin de otra vidriería no ve los datos personales');
update public.empleados set tipo_sangre = 'AB-' where id = pg_temp.id('juan');
reset role;

select pg_temp.afirmar(
  (select tipo_sangre = 'O+' from public.empleados where id = pg_temp.id('juan')),
  'ni el vendedor ni otra vidriería cambian los datos personales');

\echo 'OK: todas las pruebas de trabajadores pasaron'

rollback;
