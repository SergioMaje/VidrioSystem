-- Pruebas de las cotizaciones predeterminadas.
--
-- Mismo esquema que tipos_categoria_envio.sql: todo dentro de una transacción
-- que termina en ROLLBACK, con usuarios simulados por `request.jwt.claims`.
--
--   npm run test:db

\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;

begin;

-- ── Utilidades ──────────────────────────────────────────────────────────────

create function pg_temp.id(k text) returns uuid language sql as
  $$ select current_setting('t.' || k)::uuid $$;

create function pg_temp.guardar(k text, v uuid) returns uuid language sql as
  $$ select set_config('t.' || k, v::text, true)::uuid $$;

create function pg_temp.como(k text) returns void language sql as
  $$ select set_config('request.jwt.claims',
       json_build_object('sub', current_setting('t.' || k), 'role', 'authenticated')::text, true) $$;

create function pg_temp.debe_fallar(p_sql text, p_patron text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_patron || '%' then
      raise exception 'Se esperaba un error con "%", pero fue: %', p_patron, sqlerrm;
    end if;
    return;
  end;
  raise exception 'Se esperaba un error con "%", pero la operación pasó: %', p_patron, p_sql;
end $$;

create function pg_temp.afirmar(p_ok boolean, p_mensaje text) returns void language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'FALLA: %', p_mensaje;
  end if;
end $$;

-- Filas que el usuario actual toca (RLS no falla: deja 0 filas).
create function pg_temp.filas_update(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

-- Una opción enviada con un ítem armado desde la predeterminada.
create function pg_temp.opcion(k text, p_grupo text, p_cat text, p_etiqueta text, p_valor numeric)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.cotizaciones
    (cliente_id, estado, subtotal, total, grupo_id, categoria_id, opcion_etiqueta)
  values
    (pg_temp.id('cliente'), 'enviada', p_valor, p_valor, pg_temp.id(p_grupo),
     case when p_cat is not null then pg_temp.id(p_cat) end, p_etiqueta)
  returning id into v;
  insert into public.cotizacion_items
    (cotizacion_id, descripcion, ancho_cm, alto_cm, area_m2, cantidad, precio_unitario, precio_total, predeterminada_id)
  values (v, 'Ventana ' || k, 120, 100, 1.2, 1, p_valor, p_valor, pg_temp.id('ventana'));
  return pg_temp.guardar(k, v);
end $$;

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
end $$;

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid()), pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Prueba predeterminadas 1'),
  (pg_temp.id('e2'), 'Prueba predeterminadas 2');

select pg_temp.guardar('admin', gen_random_uuid()),
       pg_temp.guardar('vendedor', gen_random_uuid()),
       pg_temp.guardar('admin2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin'),    'admin.predet@test.local',    'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Admin"}'),
  (pg_temp.id('vendedor'), 'vendedor.predet@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}'),
  (pg_temp.id('admin2'),   'admin2.predet@test.local',   'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"Otra"}');

-- ════════════════════════════════════════════════════════════════════════════
-- 1. El admin crea; restricciones
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;

with x as (
  insert into public.cotizaciones_predeterminadas
    (nombre, descripcion, precio_m2, area_minima_m2, notas, notas_cotizacion)
  values ('Ventana corrediza 5 mm', 'Ventana corrediza 2 hojas, vidrio 5 mm', 85000, 0.5,
          'Perfil 744 natural', 'Incluye instalación')
  returning id
) select pg_temp.guardar('ventana', id) from x;

select pg_temp.afirmar(
  (select empresa_id from public.cotizaciones_predeterminadas where id = pg_temp.id('ventana')) = pg_temp.id('e1'),
  'la predeterminada queda en la empresa del admin');

select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2)
     values ('  VENTANA corrediza 5 mm ', 'Otra', 1000)$q$,
  'cotizaciones_predeterminadas_nombre_unico');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2) values ('Espejo', 'Espejo', 0)$q$,
  'cotizaciones_predeterminadas_precio_valido');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2) values ('   ', 'Espejo', 1000)$q$,
  'cotizaciones_predeterminadas_nombre_valido');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2) values ('Espejo', '  ', 1000)$q$,
  'cotizaciones_predeterminadas_descripcion_valida');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2, area_minima_m2)
     values ('Espejo', 'Espejo', 1000, 0)$q$,
  'cotizaciones_predeterminadas_area_minima_valida');

-- Sin valor del m²: se guarda y el precio se escribe al cotizar.
with x as (
  insert into public.cotizaciones_predeterminadas (nombre, descripcion, notas)
  values ('Chapa de seguridad', 'Chapa de seguridad para puerta de vidrio', 'Instalar a 1 m del piso')
  returning id
) select pg_temp.guardar('chapa', id) from x;

select pg_temp.afirmar(
  (select precio_m2 is null from public.cotizaciones_predeterminadas where id = pg_temp.id('chapa')),
  'una predeterminada se guarda sin valor del m²');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, area_minima_m2)
     values ('Espejo', 'Espejo', 0.5)$q$,
  'cotizaciones_predeterminadas_area_minima_con_precio');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. El vendedor la ve, pero no la crea, no la edita ni la borra
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;

select pg_temp.afirmar(
  (select count(*) from public.cotizaciones_predeterminadas where id = pg_temp.id('ventana')) = 1,
  'el vendedor ve la predeterminada');
select pg_temp.debe_fallar(
  $q$insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2) values ('Espejo', 'Espejo', 1000)$q$,
  'row-level security');
select pg_temp.afirmar(
  pg_temp.filas_update(format(
    $q$update public.cotizaciones_predeterminadas set precio_m2 = 1 where id = %L$q$, pg_temp.id('ventana'))) = 0,
  'el vendedor no cambia el precio');
select pg_temp.afirmar(
  pg_temp.filas_update(format(
    $q$delete from public.cotizaciones_predeterminadas where id = %L$q$, pg_temp.id('ventana'))) = 0,
  'el vendedor no borra');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. El admin edita y archiva; no borra
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');
set local role authenticated;

with x as (
  insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2)
  values ('Espejo 4 mm', 'Espejo 4 mm con bisel', 60000) returning id
) select pg_temp.guardar('espejo', id) from x;

select pg_temp.afirmar(
  pg_temp.filas_update(format(
    $q$update public.cotizaciones_predeterminadas set precio_m2 = 65000, activa = false where id = %L$q$,
    pg_temp.id('espejo'))) = 1,
  'el admin cambia el precio y archiva');
select pg_temp.afirmar(
  pg_temp.filas_update(format(
    $q$delete from public.cotizaciones_predeterminadas where id = %L$q$, pg_temp.id('espejo'))) = 0,
  'nadie borra: se archiva');

-- Archivada, su nombre queda libre.
insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2)
values ('Espejo 4 mm', 'Espejo 4 mm sin bisel', 55000);

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Otra vidriería no la ve ni la puede usar
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin2');
set local role authenticated;

select pg_temp.afirmar(
  (select count(*) from public.cotizaciones_predeterminadas where id = pg_temp.id('ventana')) = 0,
  'otra vidriería no ve la predeterminada');

-- Puede tener la suya con el mismo nombre.
insert into public.cotizaciones_predeterminadas (nombre, descripcion, precio_m2)
values ('Ventana corrediza 5 mm', 'La de la otra vidriería', 90000);

with x as (
  insert into public.clientes (nombre, apellido) values ('Cliente', 'Ajeno') returning id
) select pg_temp.guardar('cliente2', id) from x;
with x as (
  insert into public.cotizaciones (cliente_id, estado, subtotal, total)
  values (pg_temp.id('cliente2'), 'borrador', 1000, 1000) returning id
) select pg_temp.guardar('cot2', id) from x;

select pg_temp.debe_fallar(format(
  $q$insert into public.cotizacion_items (cotizacion_id, descripcion, cantidad, precio_unitario, precio_total, predeterminada_id)
     values (%L, 'Ajena', 1, 1000, 1000, %L)$q$,
  pg_temp.id('cot2'), pg_temp.id('ventana')),
  'cotizacion_items_predeterminada_fkey');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. actualizar_envio conserva la predeterminada del ítem
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');

with x as (
  insert into public.clientes (nombre, apellido) values ('Cliente', 'Predeterminadas') returning id
) select pg_temp.guardar('cliente', id) from x;

select pg_temp.guardar('g1', gen_random_uuid());
select pg_temp.opcion('A', 'g1', null, 'A', 102000);

set local role authenticated;
select public.actualizar_envio(pg_temp.id('A'), jsonb_build_object(
  'cliente_id', pg_temp.id('cliente'), 'fecha_vencimiento', '2026-12-31', 'notas', null,
  'categorias', '[]'::jsonb,
  'opciones', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.id('A'), 'categoria', null, 'nombre', null, 'descuento_pct', 0, 'iva_pct', 0,
    'recomendada', false,
    'items', jsonb_build_array(jsonb_build_object(
      'descripcion', 'Ventana corrediza 2 hojas, vidrio 5 mm', 'ancho_cm', 150, 'alto_cm', 100,
      'area_m2', 1.5, 'cantidad', 1, 'precio_unitario', 127500, 'precio_total', 127500,
      'predeterminada_id', pg_temp.id('ventana')))))));
reset role;

select pg_temp.afirmar(
  (select predeterminada_id from public.cotizacion_items where cotizacion_id = pg_temp.id('A')) = pg_temp.id('ventana'),
  'actualizar_envio guarda predeterminada_id');

-- ════════════════════════════════════════════════════════════════════════════
-- 6. consolidar_eleccion_envio la pasa al pedido
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.guardar('g2', gen_random_uuid());
with x as (
  insert into public.envio_categorias (grupo_id, nombre, tipo, orden)
  values (pg_temp.id('g2'), 'Ventana cocina', 'ventana', 0) returning id
) select pg_temp.guardar('cat', id) from x;
select pg_temp.opcion('C1', 'g2', 'cat', 'A', 102000);

set local role authenticated;
with x as (
  select (public.consolidar_eleccion_envio(pg_temp.id('g2'), array[pg_temp.id('C1')])).id
) select pg_temp.guardar('pedido', id) from x;
reset role;

select pg_temp.afirmar(
  (select predeterminada_id from public.cotizacion_items where cotizacion_id = pg_temp.id('pedido')) = pg_temp.id('ventana'),
  'el pedido consolidado conserva predeterminada_id');

-- ════════════════════════════════════════════════════════════════════════════
\echo 'OK: todas las pruebas de cotizaciones predeterminadas pasaron'
rollback;
