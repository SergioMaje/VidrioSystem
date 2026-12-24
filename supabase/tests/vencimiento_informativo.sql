-- Pruebas de la fecha de vencimiento solo informativa (20261210120000).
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

create function pg_temp.estado(k text) returns text language sql as
  $$ select estado::text from public.cotizaciones where id = pg_temp.id(k) $$;

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
end $$;

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid());
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'Prueba vencimiento');

select pg_temp.guardar('vendedor', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('vendedor'), 'vendedor.vence@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}');

select pg_temp.como('vendedor');
set local role authenticated;

with x as (
  insert into public.clientes (nombre, apellido) values ('Cliente', 'Vencimiento') returning id
) select pg_temp.guardar('cliente', id) from x;

-- Una enviada y un borrador con la fecha de vencimiento ya pasada.
with x as (
  insert into public.cotizaciones (cliente_id, estado, subtotal, total, fecha_vencimiento)
  values (pg_temp.id('cliente'), 'enviada', 100000, 100000, current_date - 10)
  returning id
) select pg_temp.guardar('enviada', id) from x;
with x as (
  insert into public.cotizaciones (cliente_id, estado, subtotal, total, fecha_vencimiento)
  values (pg_temp.id('cliente'), 'borrador', 50000, 50000, current_date - 10)
  returning id
) select pg_temp.guardar('borrador', id) from x;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Lo que hacía la app vieja al listar ya no cierra la cotización
-- ════════════════════════════════════════════════════════════════════════════
update public.cotizaciones
   set estado = 'vencida'
 where estado in ('borrador', 'enviada')
   and fecha_vencimiento < current_date
   and id in (pg_temp.id('enviada'), pg_temp.id('borrador'));

select pg_temp.afirmar(pg_temp.estado('enviada') = 'enviada', 'la enviada sigue enviada');
select pg_temp.afirmar(pg_temp.estado('borrador') = 'borrador', 'el borrador sigue en borrador');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Con la fecha pasada se sigue editando
-- ════════════════════════════════════════════════════════════════════════════
update public.cotizaciones set notas = 'Precios revisados' where id = pg_temp.id('enviada');
select pg_temp.afirmar(
  (select notas from public.cotizaciones where id = pg_temp.id('enviada')) = 'Precios revisados',
  'se edita una cotización con la fecha pasada');

-- Los demás cambios de estado no se tocan.
update public.cotizaciones set estado = 'enviada' where id = pg_temp.id('borrador');
select pg_temp.afirmar(pg_temp.estado('borrador') = 'enviada', 'borrador → enviada sigue funcionando');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
\echo 'OK: todas las pruebas de vencimiento informativo pasaron'
rollback;
