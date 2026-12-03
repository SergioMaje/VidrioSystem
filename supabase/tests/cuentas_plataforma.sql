-- Pruebas de cuentas y del panel de la plataforma
-- (migración 20261203120000_cuentas_y_plataforma.sql).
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

do $$ begin
  execute format('grant execute on all functions in schema %I to authenticated', pg_my_temp_schema()::regnamespace);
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

-- ── Datos de prueba ─────────────────────────────────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid());
select pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Prueba cuentas 1'),
  (pg_temp.id('e2'), 'Prueba cuentas 2');

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Alta en dos pasos (como auth.admin.createUser): INSERT sin empresa y luego
--    UPDATE de app_metadata. El usuario debe quedar vinculado igual.
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.guardar('vendedor', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('vendedor'), 'vendedor.cuentas@test.local', 'authenticated', 'authenticated',
   '{"provider":"email"}', '{"nombre":"Vera","apellido":"Díaz"}');
select pg_temp.afirmar(
  not exists (select 1 from public.usuarios where id = pg_temp.id('vendedor')),
  'sin empresa en app_metadata el usuario queda pendiente');

update auth.users
set raw_app_meta_data = raw_app_meta_data || json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb
where id = pg_temp.id('vendedor');
select pg_temp.afirmar(
  (select empresa_id = pg_temp.id('e1') and rol = 'vendedor' and nombre = 'Vera'
   from public.usuarios where id = pg_temp.id('vendedor')),
  'al llegar la empresa por UPDATE se crea la fila en usuarios');
select pg_temp.afirmar(
  (select debe_cambiar_password from public.usuarios where id = pg_temp.id('vendedor')),
  'una cuenta nueva nace con contraseña temporal');

-- Cambiar el rol en app_metadata no duplica ni falla (la fila ya existe).
update auth.users
set raw_app_meta_data = raw_app_meta_data || json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'bodega')::jsonb
where id = pg_temp.id('vendedor');
select pg_temp.afirmar(
  (select count(*) = 1 from public.usuarios where id = pg_temp.id('vendedor')),
  'un segundo UPDATE de app_metadata no duplica al usuario');

-- Alta en un solo paso (seed, script viejo) sigue funcionando.
select pg_temp.guardar('admin2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin2'), 'admin.cuentas2@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"Ada"}');
select pg_temp.afirmar(
  (select empresa_id = pg_temp.id('e2') from public.usuarios where id = pg_temp.id('admin2')),
  'el alta con app_metadata en el INSERT sigue vinculando');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. marcar_password_cambiada() solo toca la fila propia
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;
select public.marcar_password_cambiada();
reset role;
select pg_temp.afirmar(
  not (select debe_cambiar_password from public.usuarios where id = pg_temp.id('vendedor')),
  'marcar_password_cambiada quita la marca propia');
select pg_temp.afirmar(
  (select debe_cambiar_password from public.usuarios where id = pg_temp.id('admin2')),
  'y no la de otros usuarios');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Panel: solo para plataforma_admins
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(not public.es_admin_plataforma(), 'un usuario normal no es admin de la plataforma');
select pg_temp.falla($q$ select * from public.plataforma_resumen_empresas() $q$,
  'administradores de la plataforma', 'un usuario normal no ve el resumen');
select pg_temp.falla($q$ select * from public.plataforma_actividad_diaria(7) $q$,
  'administradores de la plataforma', 'un usuario normal no ve la actividad');
select pg_temp.falla($q$ select * from public.plataforma_usuarios_empresa(current_setting('t.e2')::uuid) $q$,
  'administradores de la plataforma', 'un usuario normal no ve usuarios de otra vidriería');
select pg_temp.falla($q$ select public.plataforma_set_empresa_activa(current_setting('t.e2')::uuid, false) $q$,
  'administradores de la plataforma', 'un usuario normal no suspende vidrierías');
select pg_temp.falla($q$ select * from public.plataforma_admins $q$,
  'permission denied', 'la tabla plataforma_admins no se lee por la API');
reset role;

insert into public.plataforma_admins (user_id) values (pg_temp.id('admin2'));
select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.afirmar(public.es_admin_plataforma(), 'el admin de la plataforma se reconoce');
select pg_temp.afirmar(
  (select count(*) >= 2 from public.plataforma_resumen_empresas()
   where id in (pg_temp.id('e1'), pg_temp.id('e2'))),
  'el resumen trae todas las vidrierías, no solo la propia');
select pg_temp.afirmar(
  (select usuarios_activos = 1 from public.plataforma_resumen_empresas() where id = pg_temp.id('e1')),
  'cuenta los usuarios activos de cada vidriería');
select pg_temp.afirmar(
  (select count(*) = 7 from public.plataforma_actividad_diaria(7)),
  'la actividad trae un registro por día, incluidos los días sin movimiento');
select pg_temp.afirmar(
  (select count(*) = 1 from public.plataforma_usuarios_empresa(pg_temp.id('e1'))),
  'lista los usuarios de otra vidriería');

-- Suspender una vidriería corta el acceso de sus usuarios.
select public.plataforma_set_empresa_activa(pg_temp.id('e1'), false);
reset role;
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null,
  'con la vidriería suspendida el usuario no resuelve empresa');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. «Ver como», solo lectura (va al final: después de pasar la transacción a
--    READ ONLY ya no se puede escribir)
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.guardar('super', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('super'), 'super.cuentas@test.local', 'authenticated', 'authenticated', '{}', '{}');
insert into public.plataforma_admins (user_id) values (pg_temp.id('super'));
select set_config('request.jwt.claims', '', true);  -- insertar como postgres, sin sesión
insert into public.clientes (empresa_id, nombre, apellido, tipo, documento)
values (pg_temp.id('e2'), 'Cliente', 'De E2', 'natural', 'doc-e2-vista');

select pg_temp.como('super');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null, 'el superadmin sin vista no tiene vidriería');
select public.plataforma_ver_empresa(pg_temp.id('e2'));
select pg_temp.afirmar(
  (select nombre = 'Prueba cuentas 2' from public.plataforma_empresa_vista()),
  'plataforma_empresa_vista devuelve la vidriería elegida');
-- En una transacción de escritura (POST/PATCH/DELETE) la vista no cuenta.
select pg_temp.afirmar(public.current_empresa_id() is null, 'viendo, en escritura no hay vidriería');
select pg_temp.afirmar(public.get_user_rol() is null, 'viendo, en escritura no hay rol');
select pg_temp.falla(
  $q$ insert into public.clientes (nombre, apellido, tipo, documento) values ('X', 'Y', 'natural', 'doc-x') $q$,
  'no pertenece a ninguna empresa', 'viendo no se pueden crear clientes');
with x as (update public.clientes set telefono = '0' where documento = 'doc-e2-vista' returning 1)
select pg_temp.afirmar((select count(*) = 0 from x), 'viendo no se pueden editar clientes');
reset role;

-- Como lo hace PostgREST con un GET: transacción de solo lectura.
set local transaction_read_only = on;
select pg_temp.como('super');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() = pg_temp.id('e2'), 'viendo, en lectura la vidriería es la elegida');
select pg_temp.afirmar(public.get_user_rol() = 'admin', 'viendo, en lectura lee como admin');
select pg_temp.afirmar(
  (select count(*) = 1 from public.clientes where documento = 'doc-e2-vista'),
  'viendo, lee los clientes de la vidriería elegida');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
\echo 'OK: todas las pruebas de cuentas y plataforma pasaron'
rollback;
