-- Pruebas de la planilla de asistencia de los trabajadores.
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la
-- base local. Mismo esquema de utilidades que trabajadores.sql.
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
-- Fechas fijas del pasado: 2 nov 2026 es lunes, 7 nov sábado y 8 nov domingo.

select pg_temp.guardar('e1', gen_random_uuid());
select pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Prueba asistencia 1'),
  (pg_temp.id('e2'), 'Prueba asistencia 2');

select pg_temp.guardar('admin', gen_random_uuid());
select pg_temp.guardar('vendedor', gen_random_uuid());
select pg_temp.guardar('admin2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin'), 'admin.asis@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Admin"}'),
  (pg_temp.id('vendedor'), 'vendedor.asis@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}'),
  (pg_temp.id('admin2'), 'admin2.asis@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"Admin 2"}');

select pg_temp.como('admin');
set local role authenticated;
with x as (
  insert into public.empleados (nombre, tarifa_hora_extra) values ('Ana', 10000) returning id
) select pg_temp.guardar('ana', id) from x;
with x as (
  insert into public.empleados (nombre, tarifa_hora_extra) values ('Beto', 8000) returning id
) select pg_temp.guardar('beto', id) from x;

-- Horario de la empresa: lunes a viernes 7:00–17:00, sábado 7:00–12:00.
select public.guardar_horario(null, (
  select jsonb_agg(jsonb_build_object('dia', d, 'entrada', '07:00', 'salida', case when d = 6 then '12:00' else '17:00' end))
  from generate_series(1, 6) d
));
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Cálculo puro
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.afirmar(
  (select minutos_tarde = 12 and horas_extra = 1.5
   from public.calcular_asistencia('asistio', '07:12', '18:40', '07:00', '17:00')),
  '7:12 → 18:40 contra 7:00–17:00 da 12 min tarde y 1,5 h extra');
select pg_temp.afirmar(
  (select minutos_tarde = 0 and horas_extra = 0
   from public.calcular_asistencia('asistio', '06:30', '17:20', '07:00', '17:00')),
  'llegar antes no suma y 20 min no alcanzan media hora');
select pg_temp.afirmar(
  (select horas_extra = 4 from public.calcular_asistencia('asistio', '08:00', '12:10', null, null)),
  'en día no laboral todo es extra (4 h 10 min → 4 h)');
select pg_temp.afirmar(
  (select minutos_tarde = 0 and horas_extra = 0
   from public.calcular_asistencia('permiso', '09:00', '20:00', '07:00', '17:00')),
  'solo «asistió» cuenta tarde y extras');

-- Horario partido: 7:00–12:00 y 13:00–17:00.
select pg_temp.afirmar(
  (select minutos_tarde = 30 and horas_extra = 1
   from public.calcular_asistencia('asistio', '07:10', '12:00', '07:00', '12:00', '13:20', '18:00', '13:00', '17:00')),
  'la llegada tarde de cada jornada se suma (10 + 20) y las extras salen de la salida final');
select pg_temp.afirmar(
  (select minutos_tarde = 10 and horas_extra = 0
   from public.calcular_asistencia('asistio', '07:10', '12:00', '07:00', '12:00', '13:00', null, '13:00', '17:00')),
  'con la segunda jornada sin salida aún no hay extras');
select pg_temp.afirmar(
  (select horas_extra = 3
   from public.calcular_asistencia('asistio', '07:00', '12:00', '07:00', '12:00', '13:00', '16:00', null, null)),
  'con turno de una jornada, una segunda jornada es extra sin contar el almuerzo');
select pg_temp.afirmar(
  (select horas_extra = 7
   from public.calcular_asistencia('asistio', '08:00', '12:00', null, null, '13:00', '16:00', null, null, false)),
  'día no laboral sin almuerzo pagado: 4 h + 3 h');
select pg_temp.afirmar(
  (select horas_extra = 8
   from public.calcular_asistencia('asistio', '08:00', '12:00', null, null, '13:00', '16:00', null, null, true)),
  'día no laboral con almuerzo pagado: de 8:00 a 16:00');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Planilla
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;

select pg_temp.guardar('a_lunes', (public.guardar_asistencia(pg_temp.id('ana'), '2026-11-02', 'asistio', '07:12', '18:40', 'Instalación')).id);
select pg_temp.afirmar(
  (select turno_entrada = '07:00' and turno_salida = '17:00' and minutos_tarde = 12 and horas_extra = 1.5
   from public.asistencias where id = pg_temp.id('a_lunes')),
  'el lunes copia el turno y calcula tarde y extras');

select public.guardar_asistencia(pg_temp.id('ana'), '2026-11-07', 'asistio', '07:00', '13:00');
select pg_temp.afirmar(
  (select horas_extra = 1 from public.asistencias where empleado_id = pg_temp.id('ana') and fecha = '2026-11-07'),
  'el sábado el turno es hasta las 12');

select public.guardar_asistencia(pg_temp.id('ana'), '2026-11-08', 'asistio', '08:00', '12:00');
select pg_temp.afirmar(
  (select turno_entrada is null and horas_extra = 4 and minutos_tarde = 0
   from public.asistencias where empleado_id = pg_temp.id('ana') and fecha = '2026-11-08'),
  'el domingo no es laboral: todo es extra');

select public.guardar_asistencia(pg_temp.id('beto'), '2026-11-02', 'falto', '07:00', '17:00', 'No avisó');
select pg_temp.afirmar(
  (select llegada is null and salida is null and observaciones = 'No avisó'
   from public.asistencias where empleado_id = pg_temp.id('beto') and fecha = '2026-11-02'),
  'una falta no guarda horas');

select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-03', 'asistio', '17:00', '07:00') $$, pg_temp.id('ana')),
  'después de la de llegada', 'la salida no puede ir antes de la llegada');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-03', 'asistio', null, '17:00') $$, pg_temp.id('ana')),
  'hora de llegada', 'no hay salida sin llegada');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, current_date + 3, 'asistio', '07:00') $$, pg_temp.id('ana')),
  'aún no llega', 'no se anota asistencia de un día futuro');

-- Festivo: el lunes deja de ser laboral y se recalcula lo anotado.
select public.marcar_festivo('2026-11-02', true);
select pg_temp.afirmar(
  (select turno_entrada is null and minutos_tarde = 0 and horas_extra = 11
   from public.asistencias where id = pg_temp.id('a_lunes')),
  'en festivo todo lo trabajado (7:12–18:40) es extra');
select public.marcar_festivo('2026-11-02', false);
select pg_temp.afirmar(
  (select horas_extra = 1.5 from public.asistencias where id = pg_temp.id('a_lunes')),
  'al desmarcar el festivo vuelve al turno normal');

-- Horario propio: Beto entra a las 8 y sale a las 18.
select public.guardar_horario(pg_temp.id('beto'), '[{"dia":2,"entrada":"08:00","salida":"18:00"}]');
select pg_temp.afirmar((select horario_propio from public.empleados where id = pg_temp.id('beto')), 'queda con horario propio');
select public.guardar_asistencia(pg_temp.id('beto'), '2026-11-03', 'asistio', '08:00', '18:30');
select pg_temp.afirmar(
  (select turno_salida = '18:00' and horas_extra = 0.5 and minutos_tarde = 0
   from public.asistencias where empleado_id = pg_temp.id('beto') and fecha = '2026-11-03'),
  'el horario propio prevalece sobre el de la empresa');
select public.guardar_asistencia(pg_temp.id('beto'), '2026-11-04', 'asistio', '08:00', '10:00');
select pg_temp.afirmar(
  (select turno_entrada is null and horas_extra = 2
   from public.asistencias where empleado_id = pg_temp.id('beto') and fecha = '2026-11-04'),
  'un día fuera de su horario propio no es laboral');
select public.guardar_horario(pg_temp.id('beto'), null);
select pg_temp.afirmar(
  not (select horario_propio from public.empleados where id = pg_temp.id('beto'))
  and not exists (select 1 from public.horarios_trabajo where empleado_id = pg_temp.id('beto')),
  'vuelve al horario de la empresa');

-- Horario partido propio: Cami trabaja el miércoles 7:00–12:00 y 13:00–17:00.
with x as (
  insert into public.empleados (nombre, tarifa_hora_extra) values ('Cami', 9000) returning id
) select pg_temp.guardar('cami', id) from x;
select pg_temp.falla(
  format($$ select public.guardar_horario(%L, '[{"dia":3,"entrada":"07:00","salida":"12:00","entrada_2":"11:00","salida_2":"17:00"}]') $$, pg_temp.id('cami')),
  'después de la salida de la primera', 'la segunda jornada no se cruza con la primera');
select pg_temp.falla(
  format($$ select public.guardar_horario(%L, '[{"dia":3,"entrada":"07:00","salida":"12:00","entrada_2":"13:00"}]') $$, pg_temp.id('cami')),
  'segunda jornada', 'la segunda jornada va completa');
select public.guardar_horario(pg_temp.id('cami'),
  '[{"dia":3,"entrada":"07:00","salida":"12:00","entrada_2":"13:00","salida_2":"17:00"},{"dia":6,"entrada":"07:00","salida":"12:00"}]');
select pg_temp.afirmar(
  (select entrada_2 = '13:00' and salida_2 = '17:00' from public.horarios_trabajo where empleado_id = pg_temp.id('cami') and dia_semana = 3)
  and (select entrada_2 is null from public.horarios_trabajo where empleado_id = pg_temp.id('cami') and dia_semana = 6),
  'un día con dos jornadas y otro con una');

select pg_temp.guardar('c_mie', (public.guardar_asistencia(pg_temp.id('cami'), '2026-11-04', 'asistio', '07:05', '12:00', null, '13:15', '17:40')).id);
select pg_temp.afirmar(
  (select turno_entrada_2 = '13:00' and turno_salida_2 = '17:00' and minutos_tarde = 20 and horas_extra = 0.5
   from public.asistencias where id = pg_temp.id('c_mie')),
  'copia las dos jornadas del turno, suma la llegada tarde y cuenta extras desde las 17:00');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-04', 'asistio', '07:00', null, null, '13:00') $$, pg_temp.id('cami')),
  'salida de la primera jornada', 'no hay segunda jornada sin cerrar la primera');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-04', 'asistio', '07:00', '12:00', null, '11:30') $$, pg_temp.id('cami')),
  'después de la salida de la primera', 'el regreso va después de la salida');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-04', 'asistio', '07:00', '12:00', null, null, '17:00') $$, pg_temp.id('cami')),
  'llegada de la segunda jornada', 'no hay salida de la segunda jornada sin su llegada');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-04', 'asistio', '07:00', '12:00', null, '13:00', '13:00') $$, pg_temp.id('cami')),
  'después de su llegada', 'la segunda salida va después de la segunda llegada');

select public.guardar_asistencia(pg_temp.id('cami'), '2026-11-07', 'asistio', '07:00', '12:00', null, '13:00', '15:00');
select pg_temp.afirmar(
  (select turno_entrada_2 is null and horas_extra = 2
   from public.asistencias where empleado_id = pg_temp.id('cami') and fecha = '2026-11-07'),
  'el sábado de una jornada, la tarde trabajada es extra sin el almuerzo');

select public.guardar_asistencia(pg_temp.id('cami'), '2026-11-08', 'falto', '08:00', '12:00', null, '13:00', '16:00');
select pg_temp.afirmar(
  (select llegada is null and llegada_2 is null and salida_2 is null
   from public.asistencias where empleado_id = pg_temp.id('cami') and fecha = '2026-11-08'),
  'una falta no guarda las horas de ninguna jornada');
select public.guardar_asistencia(pg_temp.id('cami'), '2026-11-08', 'asistio', '08:00', '12:00', null, '13:00', '16:00');
select pg_temp.afirmar(
  (select horas_extra = 7 and not almuerzo_pagado
   from public.asistencias where empleado_id = pg_temp.id('cami') and fecha = '2026-11-08'),
  'domingo partido: el almuerzo no se paga por defecto');
reset role;
insert into public.configuracion_empresa (empresa_id, nombre)
  select pg_temp.id('e1'), 'Prueba asistencia 1'
  where not exists (select 1 from public.configuracion_empresa where empresa_id = pg_temp.id('e1'));
update public.configuracion_empresa set almuerzo_pagado_no_laboral = true where empresa_id = pg_temp.id('e1');
select pg_temp.como('admin');
set local role authenticated;
select pg_temp.afirmar(
  (select horas_extra = 7 from public.asistencias where empleado_id = pg_temp.id('cami') and fecha = '2026-11-08'),
  'cambiar la opción no altera lo ya anotado');
select public.guardar_asistencia(pg_temp.id('cami'), '2026-11-08', 'asistio', '08:00', '12:00', 'Domingo', '13:00', '16:00');
select pg_temp.afirmar(
  (select horas_extra = 8 and almuerzo_pagado
   from public.asistencias where empleado_id = pg_temp.id('cami') and fecha = '2026-11-08'),
  'al volver a guardar toma la opción de la empresa: con almuerzo pagado son 8 h');
reset role;
update public.configuracion_empresa set almuerzo_pagado_no_laboral = false where empresa_id = pg_temp.id('e1');
select pg_temp.como('admin');
set local role authenticated;

select public.pasar_horas_extra(pg_temp.id('c_mie'));
select pg_temp.afirmar(
  (select m.concepto = 'Horas extra 4 nov (5:00 p. m.–5:40 p. m.)'
   from public.empleado_movimientos m join public.asistencias a on a.movimiento_id = m.id
   where a.id = pg_temp.id('c_mie')),
  'el concepto va del fin de la segunda jornada a la salida final');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-04', 'asistio', '07:05', '12:00', null, '13:15', '18:00') $$, pg_temp.id('cami')),
  'anula ese movimiento', 'pasadas, tampoco cambia la segunda jornada');

-- Borrar la anotación.
select public.guardar_asistencia(pg_temp.id('beto'), '2026-11-04', null);
select pg_temp.afirmar(
  not exists (select 1 from public.asistencias where empleado_id = pg_temp.id('beto') and fecha = '2026-11-04'),
  'estado vacío borra la anotación');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Pasar horas extra a la libreta
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.afirmar(
  (select movimiento_id is not null from public.pasar_horas_extra(pg_temp.id('a_lunes'))),
  'pasar crea el movimiento');
select pg_temp.afirmar(
  (select tipo = 'hora_extra' and horas = 1.5 and tarifa = 10000 and monto = 15000
     and quincena = '2026-11-01' and concepto = 'Horas extra 2 nov (5:00 p. m.–6:40 p. m.)'
   from public.empleado_movimientos m join public.asistencias a on a.movimiento_id = m.id
   where a.id = pg_temp.id('a_lunes')),
  'el movimiento lleva horas, tarifa, quincena y concepto del día');
select pg_temp.falla(
  format($$ select public.pasar_horas_extra(%L) $$, pg_temp.id('a_lunes')),
  'ya están en la libreta', 'no se pasa dos veces');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-02', 'asistio', '07:00', '18:40') $$, pg_temp.id('ana')),
  'anula ese movimiento', 'pasadas, las horas no se cambian');
select pg_temp.afirmar(
  (select observaciones = 'Obra en Chía'
   from public.guardar_asistencia(pg_temp.id('ana'), '2026-11-02', 'asistio', '07:12', '18:40', 'Obra en Chía')),
  'pasadas, las observaciones sí se editan');

-- Anular el movimiento en la libreta deja el día pendiente otra vez.
select public.anular_movimiento_empleado(
  (select movimiento_id from public.asistencias where id = pg_temp.id('a_lunes')), 'Se pasó mal');
select pg_temp.afirmar(
  (select m.anulado_at is not null from public.asistencias a join public.empleado_movimientos m on m.id = a.movimiento_id
   where a.id = pg_temp.id('a_lunes')),
  'con el movimiento anulado vuelve a quedar pendiente');
select public.pasar_horas_extra(pg_temp.id('a_lunes'), 2, 15000);
select pg_temp.afirmar(
  (select horas = 2 and tarifa = 15000 and monto = 30000
   from public.empleado_movimientos m join public.asistencias a on a.movimiento_id = m.id
   where a.id = pg_temp.id('a_lunes')),
  'se pueden pasar con otras horas y otra tarifa');

-- Pendientes de la quincena: sábado (1 h) y domingo (4 h).
select pg_temp.afirmar(
  public.pasar_horas_extra_pendientes(pg_temp.id('ana'), '2026-11-01') = 2,
  'pasa las dos pendientes de la quincena');
select pg_temp.afirmar(
  public.pasar_horas_extra_pendientes(pg_temp.id('ana'), '2026-11-01') = 0,
  'ya no quedan pendientes');

-- Quincena liquidada: no entra nada.
select public.guardar_asistencia(pg_temp.id('beto'), '2026-11-05', 'asistio', '07:00', '19:00');
select public.liquidar_quincena(pg_temp.id('beto'), '2026-11-01', 500000);
select pg_temp.falla(
  format($$ select public.pasar_horas_extra(id) from public.asistencias where empleado_id = %L and fecha = '2026-11-05' $$, pg_temp.id('beto')),
  'ya está liquidada', 'una quincena liquidada no recibe horas extra');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Permisos y aislamiento
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar((select count(*) from public.asistencias) = 0, 'el vendedor no ve asistencias');
select pg_temp.afirmar((select count(*) from public.horarios_trabajo) = 0, 'el vendedor no ve horarios');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-06', 'asistio', '07:00') $$, pg_temp.id('ana')),
  'Solo un administrador', 'el vendedor no anota asistencia');
select pg_temp.falla($$ select public.marcar_festivo('2026-11-06', true) $$, 'Solo un administrador', 'el vendedor no marca festivos');
select pg_temp.falla($$ select public.guardar_horario(null, '[]') $$, 'Solo un administrador', 'el vendedor no cambia el horario');
select pg_temp.falla(
  $$ insert into public.asistencias (empleado_id, fecha, estado, usuario_id) values (gen_random_uuid(), '2026-11-06', 'asistio', auth.uid()) $$,
  'permission denied', 'nadie escribe la tabla directo');
reset role;

select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.afirmar((select count(*) from public.asistencias) = 0, 'otra vidriería no ve las asistencias');
select pg_temp.afirmar((select count(*) from public.horarios_trabajo) = 0, 'otra vidriería no ve el horario');
select pg_temp.falla(
  format($$ select public.guardar_asistencia(%L, '2026-11-06', 'asistio', '07:00') $$, pg_temp.id('ana')),
  'no existe', 'otra vidriería no anota a sus trabajadores');
select pg_temp.falla(
  format($$ select public.pasar_horas_extra(%L) $$, pg_temp.id('a_lunes')),
  'no existe', 'otra vidriería no pasa sus horas');
-- Su propio horario no toca el de la vidriería 1.
select public.guardar_horario(null, '[]');
select public.marcar_festivo('2026-11-03', true);
reset role;

select pg_temp.afirmar(
  (select count(*) from public.horarios_trabajo where empresa_id = pg_temp.id('e1') and empleado_id is null) = 6,
  'el horario de la vidriería 1 sigue intacto');
select pg_temp.afirmar(
  not exists (select 1 from public.dias_festivos where empresa_id = pg_temp.id('e1')),
  'el festivo de otra vidriería no aplica aquí');

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Lo pendiente para el recordatorio (vidriería 2, fechas relativas a hoy)
-- ════════════════════════════════════════════════════════════════════════════
select set_config('t.hoy', ((now() at time zone 'America/Bogota')::date)::text, true);
create function pg_temp.hoy() returns date language sql as $$ select current_setting('t.hoy')::date $$;
-- d0: hace 14 días (abre la ventana). d1: el último lunes a viernes antes de hoy.
select set_config('t.d0', (pg_temp.hoy() - 14)::text, true);
select set_config('t.d1', (select max(d)::date from generate_series(pg_temp.hoy() - 7, pg_temp.hoy() - 1, interval '1 day') d
                           where extract(isodow from d) between 1 and 5)::text, true);
-- x: un día laboral (lunes a sábado) entre d0 y hoy, distinto de d1, para el festivo.
select set_config('t.x', (select min(d)::date from generate_series(pg_temp.hoy() - 13, pg_temp.hoy() - 1, interval '1 day') d
                          where extract(isodow from d) between 1 and 6 and d::date <> current_setting('t.d1')::date)::text, true);
create function pg_temp.d(k text) returns date language sql as $$ select current_setting('t.' || k)::date $$;

select pg_temp.como('admin2');
set local role authenticated;
with x as (insert into public.empleados (nombre, tarifa_hora_extra) values ('Caro', 9000) returning id)
  select pg_temp.guardar('caro', id) from x;
with x as (insert into public.empleados (nombre, activo) values ('Dani retirado', false) returning id)
  select pg_temp.guardar('dani', id) from x;
select public.guardar_horario(null, (
  select jsonb_agg(jsonb_build_object('dia', d, 'entrada', '07:00', 'salida', '17:00')) from generate_series(1, 6) d
));
select public.marcar_festivo('2026-11-03', false);

select pg_temp.afirmar(
  (select count(*) from public.asistencia_pendiente()) = 0,
  'sin ninguna asistencia anotada no hay pendientes');
reset role;
-- Los trabajadores existen desde hace un mes.
update public.empleados set created_at = now() - interval '30 days' where empresa_id = pg_temp.id('e2');

select pg_temp.como('admin2');
set local role authenticated;
select public.guardar_asistencia(pg_temp.id('caro'), pg_temp.d('d0'), 'falto');
select public.guardar_asistencia(pg_temp.id('caro'), pg_temp.d('d1'), 'asistio', '07:00');

select pg_temp.afirmar(
  (select min(fecha) from public.asistencia_pendiente()) >= pg_temp.d('d0'),
  'los días antes de la primera asistencia no cuentan');
select pg_temp.afirmar(
  (select sin_salida = 1 and sin_anotar = 0 and extras_por_pasar = 0
   from public.asistencia_pendiente() where fecha = pg_temp.d('d1')),
  'quien asistió sin salida queda pendiente');
select pg_temp.afirmar(
  not exists (select 1 from public.asistencia_pendiente() where extract(isodow from fecha) = 7),
  'el domingo no es laboral: nadie queda sin anotar');
select pg_temp.afirmar(
  (select sin_anotar = 1 from public.asistencia_pendiente() where fecha = pg_temp.d('x')),
  'un día laboral sin anotar cuenta solo al trabajador activo');

select public.marcar_festivo(pg_temp.d('x'), true);
select pg_temp.afirmar(
  not exists (select 1 from public.asistencia_pendiente() where fecha = pg_temp.d('x')),
  'en un festivo nadie queda sin anotar');

select public.guardar_asistencia(pg_temp.id('caro'), pg_temp.d('d1'), 'asistio', '07:00', '12:00', null, '13:00');
select pg_temp.afirmar(
  (select sin_salida = 1 from public.asistencia_pendiente() where fecha = pg_temp.d('d1')),
  'la segunda jornada sin salida también queda pendiente');

select public.guardar_asistencia(pg_temp.id('caro'), pg_temp.d('d1'), 'asistio', '07:00', '19:00');
select pg_temp.afirmar(
  (select sin_salida = 0 and extras_por_pasar = 2
   from public.asistencia_pendiente() where fecha = pg_temp.d('d1')),
  'con la salida anotada quedan las horas extra por pasar');

select public.pasar_horas_extra(id) from public.asistencias where empleado_id = pg_temp.id('caro') and fecha = pg_temp.d('d1');
select pg_temp.afirmar(
  not exists (select 1 from public.asistencia_pendiente() where fecha = pg_temp.d('d1')),
  'pasadas a la libreta, el día queda completo');

-- Extras nuevas en una quincena ya liquidada no cuentan: no se pueden pasar.
select public.anular_movimiento_empleado(
  (select movimiento_id from public.asistencias where empleado_id = pg_temp.id('caro') and fecha = pg_temp.d('d1')), 'Prueba');
select public.liquidar_quincena(pg_temp.id('caro'), public.quincena_de(pg_temp.d('d1')), 100000);
select pg_temp.afirmar(
  not exists (select 1 from public.asistencia_pendiente() where fecha = pg_temp.d('d1')),
  'en una quincena liquidada las extras no quedan pendientes');
reset role;

select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.falla($$ select * from public.asistencia_pendiente() $$, 'Solo un administrador', 'el vendedor no consulta pendientes');
reset role;

select pg_temp.como('admin');
set local role authenticated;
select pg_temp.afirmar(
  coalesce((select sum(sin_salida) + sum(extras_por_pasar) from public.asistencia_pendiente()), 0) = 0,
  'otra vidriería no ve los pendientes de la vidriería 2');
reset role;

select pg_temp.afirmar(
  (select minutos_recordatorio_asistencia = 30 from public.configuracion_empresa limit 1),
  'el recordatorio arranca en 30 minutos');

\echo 'OK: todas las pruebas de asistencia pasaron'

rollback;
