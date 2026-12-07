-- Pruebas del rol «Dueño» (20261207120100_rol_dueno.sql).
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la
-- base local. Mismo esquema de utilidades que trabajadores.sql.
--
--   docker exec -i supabase_db_vidriosystem psql -U postgres -X -q -o /dev/null < supabase/tests/roles_dueno.sql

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

-- Filas que un UPDATE/DELETE alcanzó (el RLS puede dejar 0 sin error).
create function pg_temp.filas(p_sql text) returns integer language plpgsql as $$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
end $$;

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid());
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'Prueba dueño');

select pg_temp.guardar('dueno', gen_random_uuid());
select pg_temp.guardar('admin', gen_random_uuid());
select pg_temp.guardar('admin2', gen_random_uuid());
select pg_temp.guardar('vendedor', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('dueno'), 'dueno.rol@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'dueno')::jsonb, '{"nombre":"Dueño"}'),
  (pg_temp.id('admin'), 'admin.rol@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Admin"}'),
  (pg_temp.id('admin2'), 'admin2.rol@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Admin 2"}'),
  (pg_temp.id('vendedor'), 'vendedor.rol@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vendedor"}');

select pg_temp.afirmar(
  (select rol::text from public.usuarios where id = pg_temp.id('dueno')) = 'dueno',
  'handle_new_user crea al dueño con su rol');

-- ════════════════════════════════════════════════════════════════════════════
-- 1. El dueño cuenta como admin para los permisos
-- ════════════════════════════════════════════════════════════════════════════
set local role authenticated;

select pg_temp.como('dueno');
select pg_temp.afirmar(public.get_user_rol() = 'admin', 'get_user_rol del dueño es admin');
select pg_temp.afirmar(public.es_dueno(), 'es_dueno del dueño');
select pg_temp.afirmar(
  (select count(*) from public.auditoria_vidrieria_buscar()) >= 0,
  'el dueño lee la auditoría');

select pg_temp.como('admin');
select pg_temp.afirmar(public.get_user_rol() = 'admin', 'get_user_rol del admin sigue siendo admin');
select pg_temp.afirmar(not public.es_dueno(), 'el admin no es dueño');
select pg_temp.falla('select * from public.auditoria_vidrieria_buscar()',
  'Solo el dueño ve la auditoría', 'el admin no lee la auditoría');

select pg_temp.como('vendedor');
select pg_temp.afirmar(public.get_user_rol() = 'vendedor', 'el vendedor sigue siendo vendedor');
select pg_temp.afirmar(not public.es_dueno(), 'el vendedor no es dueño');
select pg_temp.falla('select * from public.auditoria_vidrieria_buscar()',
  'Solo el dueño ve la auditoría', 'el vendedor no lee la auditoría');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. El admin no toca cuentas de administración por la API
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('admin');

select pg_temp.falla(
  format('update public.usuarios set rol = %L where id = %L', 'vendedor', pg_temp.id('dueno')),
  'Solo el dueño', 'el admin no le quita el rol al dueño');
select pg_temp.falla(
  format('update public.usuarios set activo = false where id = %L', pg_temp.id('dueno')),
  'Solo el dueño', 'el admin no desactiva al dueño');
select pg_temp.falla(
  format('update public.usuarios set activo = false where id = %L', pg_temp.id('admin2')),
  'Solo el dueño', 'el admin no desactiva a otro admin');
select pg_temp.falla(
  format('delete from public.usuarios where id = %L', pg_temp.id('admin2')),
  'Solo el dueño', 'el admin no borra a otro admin');
select pg_temp.falla(
  format('update public.usuarios set rol = %L where id = %L', 'admin', pg_temp.id('vendedor')),
  'Solo el dueño', 'el admin no hace admin a un vendedor');
select pg_temp.falla(
  format('update public.usuarios set rol = %L where id = %L', 'dueno', pg_temp.id('admin')),
  'Solo el dueño', 'el admin no se hace dueño');

-- Lo que no es acceso sí pasa (p. ej. marcar_password_cambiada sobre su propia fila).
select public.marcar_password_cambiada();
-- Y sigue manejando a vendedores y bodega.
select pg_temp.afirmar(
  pg_temp.filas(format('update public.usuarios set rol = %L where id = %L', 'bodega', pg_temp.id('vendedor'))) = 1,
  'el admin cambia el rol de un vendedor');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. El dueño sí
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('dueno');

select pg_temp.afirmar(
  pg_temp.filas(format('update public.usuarios set activo = false where id = %L', pg_temp.id('admin2'))) = 1,
  'el dueño desactiva a un admin');
select pg_temp.afirmar(
  pg_temp.filas(format('update public.usuarios set rol = %L where id = %L', 'admin', pg_temp.id('vendedor'))) = 1,
  'el dueño hace admin a otro usuario');

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Sin sesión (Edge Function, scripts) no lo frena el disparador
-- ════════════════════════════════════════════════════════════════════════════
reset role;
select set_config('request.jwt.claims', '', true);
update public.usuarios set rol = 'vendedor' where id = pg_temp.id('admin');
select pg_temp.afirmar(
  (select rol::text from public.usuarios where id = pg_temp.id('admin')) = 'vendedor',
  'la service_role cambia cualquier rol');

\echo 'OK: todas las pruebas del rol dueño pasaron'

rollback;
