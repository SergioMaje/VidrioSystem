-- Pruebas de las secciones de las cotizaciones (carpetas).
--
-- Mismo esquema que cotizaciones_predeterminadas.sql: todo dentro de una
-- transacción que termina en ROLLBACK, con usuarios simulados por
-- `request.jwt.claims`.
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

create function pg_temp.afirmar(p_ok boolean, p_mensaje text) returns void language plpgsql as $$
begin
  if p_ok is not true then
    raise exception 'FALLA: %', p_mensaje;
  end if;
end $$;

-- Una cotización con un ítem; devuelve el id de la cotización.
create function pg_temp.cotizacion(k text, p_descripcion text, p_seccion public.tipo_producto_enum default null,
                                   p_plantilla uuid default null, p_grupo uuid default null, p_cat uuid default null,
                                   p_etiqueta text default null)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.cotizaciones (cliente_id, estado, subtotal, total, grupo_id, categoria_id, opcion_etiqueta)
  values (pg_temp.id('cliente'), (case when p_grupo is null then 'borrador' else 'enviada' end)::public.estado_cotizacion,
          100000, 100000, p_grupo, p_cat, p_etiqueta)
  returning id into v;
  insert into public.cotizacion_items
    (cotizacion_id, descripcion, cantidad, precio_unitario, precio_total, seccion, plantilla_id)
  values (v, p_descripcion, 1, 100000, 100000, p_seccion, p_plantilla);
  return pg_temp.guardar(k, v);
end $$;

create function pg_temp.seccion_de(k text) returns public.tipo_producto_enum language sql as
  $$ select seccion from public.cotizacion_items where cotizacion_id = pg_temp.id(k) $$;

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. adivinar_seccion
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.afirmar(public.adivinar_seccion('Ventana corrediza 2 hojas') = 'ventana', 'ventana');
select pg_temp.afirmar(public.adivinar_seccion('VENTANAL fijo') = 'ventana', 'ventanal en mayúsculas');
select pg_temp.afirmar(public.adivinar_seccion('Proyectante 60x40') = 'ventana', 'proyectante');
select pg_temp.afirmar(public.adivinar_seccion('Puerta batiente templada') = 'puerta', 'puerta');
select pg_temp.afirmar(public.adivinar_seccion('División de baño') = 'division', 'división con tilde');
select pg_temp.afirmar(public.adivinar_seccion('Puerta de ducha') = 'division', 'puerta de ducha es división');
select pg_temp.afirmar(public.adivinar_seccion('Mampara') = 'division', 'mampara');
select pg_temp.afirmar(public.adivinar_seccion('Espejo 4 mm con bisel') = 'espejo', 'espejo');
select pg_temp.afirmar(public.adivinar_seccion('Ventana con espejo') = 'ventana', 'ventana manda sobre espejo');
select pg_temp.afirmar(public.adivinar_seccion('Instalación') is null, 'sin palabra conocida: null');
select pg_temp.afirmar(public.adivinar_seccion(null) is null, 'null: null');
select pg_temp.afirmar(public.adivinar_seccion('Contrapuerta') is null, 'solo cuenta el comienzo de palabra');

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid()), pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Prueba secciones 1'),
  (pg_temp.id('e2'), 'Prueba secciones 2');

select pg_temp.guardar('vendedor', gen_random_uuid()), pg_temp.guardar('vendedor2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('vendedor'),  'vendedor.secciones@test.local',  'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}'),
  (pg_temp.id('vendedor2'), 'vendedor2.secciones@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'vendedor')::jsonb, '{"nombre":"Otra"}');

select pg_temp.como('vendedor');

-- Un tipo y una plantilla de espejo del catálogo de la vidriería.
with t as (
  insert into public.tipos_producto (empresa_id, nombre, descripcion)
  values (pg_temp.id('e1'), 'espejo', 'Espejos') returning id
) select pg_temp.guardar('tipo_espejo', id) from t;
with p as (
  insert into public.plantillas_producto (empresa_id, tipo_producto_id, nombre)
  values (pg_temp.id('e1'), pg_temp.id('tipo_espejo'), 'Espejo de prueba') returning id
) select pg_temp.guardar('plantilla_espejo', id) from p;

set local role authenticated;

with x as (
  insert into public.clientes (nombre, apellido) values ('Cliente', 'Secciones') returning id
) select pg_temp.guardar('cliente', id) from x;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Se llena sola al insertar
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.cotizacion('libre', 'Ventana corrediza 5 mm');
select pg_temp.afirmar(pg_temp.seccion_de('libre') = 'ventana', 'un ítem a mano se clasifica por sus palabras');

select pg_temp.cotizacion('plantilla', 'Ventana de muestra', null, pg_temp.id('plantilla_espejo'));
select pg_temp.afirmar(pg_temp.seccion_de('plantilla') = 'espejo', 'la plantilla manda sobre las palabras');

select pg_temp.cotizacion('elegida', 'Ventana corrediza', 'otro');
select pg_temp.afirmar(pg_temp.seccion_de('elegida') = 'otro', 'la sección que llega escrita se respeta');

select pg_temp.cotizacion('nada', 'Instalación y transporte');
select pg_temp.afirmar(pg_temp.seccion_de('nada') is null, 'sin pista queda sin clasificar');

-- La categoría del envío decide si las palabras no dicen nada.
select pg_temp.guardar('g1', gen_random_uuid());
with x as (
  insert into public.envio_categorias (grupo_id, nombre, tipo, orden)
  values (pg_temp.id('g1'), 'Baño principal', 'division', 0) returning id
) select pg_temp.guardar('cat', id) from x;
select pg_temp.cotizacion('categoria', 'Opción económica', null, null, pg_temp.id('g1'), pg_temp.id('cat'), 'A');
select pg_temp.afirmar(pg_temp.seccion_de('categoria') = 'division', 'sin plantilla, sale de la categoría del envío');

-- Vaciarla vuelve a calcularla (así se clasificaron las viejas en la migración).
update public.cotizacion_items set seccion = null where cotizacion_id = pg_temp.id('elegida');
select pg_temp.afirmar(pg_temp.seccion_de('elegida') = 'ventana', 'vaciar la sección la vuelve a adivinar');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. La vista de carpetas
-- ════════════════════════════════════════════════════════════════════════════
insert into public.cotizacion_items (cotizacion_id, descripcion, cantidad, precio_unitario, precio_total)
values (pg_temp.id('libre'), 'Espejo de baño', 1, 50000, 50000),
       (pg_temp.id('libre'), 'Ventana fija', 1, 50000, 50000);

select pg_temp.afirmar(
  (select secciones from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('libre'))
    = array['ventana', 'espejo']::public.tipo_producto_enum[],
  'la cotización está en todas las carpetas de sus ítems, sin repetir y en orden');
select pg_temp.afirmar(
  (select not sin_clasificar from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('libre')),
  'sin ítems sin clasificar');
select pg_temp.afirmar(
  (select secciones = '{}' and sin_clasificar from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('nada')),
  'una cotización sin pistas no tiene carpetas y queda sin clasificar');

-- Borrar ítems es del admin: aquí se hace como superusuario.
reset role;
delete from public.cotizacion_items where cotizacion_id = pg_temp.id('libre') and descripcion = 'Espejo de baño';
set local role authenticated;
select pg_temp.afirmar(
  (select secciones from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('libre'))
    = array['ventana']::public.tipo_producto_enum[],
  'al quitar el ítem la cotización sale de esa carpeta');

reset role;

-- Otra vidriería no ve las carpetas de esta.
select pg_temp.como('vendedor2');
set local role authenticated;
select pg_temp.afirmar(
  (select count(*) from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('libre')) = 0,
  'otra vidriería no ve las carpetas');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. actualizar_envio y consolidar_eleccion_envio conservan la sección
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;

select public.actualizar_envio(pg_temp.id('elegida'), jsonb_build_object(
  'cliente_id', pg_temp.id('cliente'), 'fecha_vencimiento', '2026-12-31', 'notas', null,
  'categorias', '[]'::jsonb,
  'opciones', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.id('elegida'), 'categoria', null, 'nombre', null, 'descuento_pct', 0, 'iva_pct', 0,
    'recomendada', false,
    'items', jsonb_build_array(jsonb_build_object(
      'descripcion', 'Ventana corrediza', 'cantidad', 1, 'precio_unitario', 100000, 'precio_total', 100000,
      'seccion', 'otro'))))));
select pg_temp.afirmar(pg_temp.seccion_de('elegida') = 'otro', 'actualizar_envio guarda la sección elegida');

with x as (
  select (public.consolidar_eleccion_envio(pg_temp.id('g1'), array[pg_temp.id('categoria')])).id
) select pg_temp.guardar('pedido', id) from x;
select pg_temp.afirmar(pg_temp.seccion_de('pedido') = 'division', 'el pedido consolidado conserva la sección');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Fase 2: cambiar la sección de un ítem guardado y la de la predeterminada
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;

-- Un ítem viejo sin clasificar se mueve a una carpeta, aunque la descripción no diga nada.
update public.cotizacion_items set seccion = 'espejo' where cotizacion_id = pg_temp.id('nada');
select pg_temp.afirmar(pg_temp.seccion_de('nada') = 'espejo', 'un ítem sin clasificar se puede mover a una carpeta');
select pg_temp.afirmar(
  (select secciones = array['espejo']::public.tipo_producto_enum[] and not sin_clasificar
     from public.cotizaciones_secciones where cotizacion_id = pg_temp.id('nada')),
  'la cotización pasa de «Sin clasificar» a la carpeta elegida');

-- Cambiar la sección no cambia el orden de los ítems.
insert into public.cotizacion_items (cotizacion_id, descripcion, cantidad, precio_unitario, precio_total)
values (pg_temp.id('nada'), 'Segundo', 1, 1, 1), (pg_temp.id('nada'), 'Tercero', 1, 1, 1);
update public.cotizacion_items set seccion = 'puerta'
 where cotizacion_id = pg_temp.id('nada') and descripcion = 'Instalación y transporte';
select pg_temp.afirmar(
  (select array_agg(descripcion order by posicion) from public.cotizacion_items where cotizacion_id = pg_temp.id('nada'))
    = array['Instalación y transporte', 'Segundo', 'Tercero'],
  'los ítems siguen en el orden en que se agregaron');

reset role;

-- La predeterminada guarda su sección.
select pg_temp.como('vendedor');
insert into public.cotizaciones_predeterminadas (empresa_id, nombre, descripcion, seccion)
values (pg_temp.id('e1'), 'Kit de baño', 'Kit completo', 'division');
select pg_temp.afirmar(
  (select seccion from public.cotizaciones_predeterminadas where nombre = 'Kit de baño') = 'division',
  'la predeterminada guarda su sección');

-- ════════════════════════════════════════════════════════════════════════════
\echo 'OK: todas las pruebas de secciones de cotización pasaron'
rollback;
