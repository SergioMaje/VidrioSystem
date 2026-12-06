-- Pruebas de borrar un usuario de una vidriería
-- (migración 20261206160000_borrar_usuario.sql).
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la
-- base local. Mismas utilidades que cuentas_plataforma.sql.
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

-- Sesión con 2FA (aal2) cuyo código TOTP se confirmó hace p_totp_hace segundos. Usa
-- una sesión fija por usuario (su propio id) y, si es superadmin, toma el panel como hace
-- la app al entrar (una sola sesión a la vez: 20261204130000_plataforma_sesion_unica).
create function pg_temp.como_mfa(k text, p_totp_hace integer default 0) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
       'sub', current_setting('t.' || k), 'role', 'authenticated', 'aal', 'aal2',
       'session_id', current_setting('t.' || k),
       'amr', json_build_array(
         json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 3600),
         json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - p_totp_hace))
     )::text, true);
  if exists (select 1 from public.plataforma_admins where user_id = current_setting('t.' || k)::uuid)
     and not public.plataforma_sesion_vigente() then
    perform public.plataforma_tomar_sesion();
  end if;
end $$;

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
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'Usuarios SAS');
select pg_temp.guardar('admin', gen_random_uuid());
select pg_temp.guardar('sin', gen_random_uuid());
select pg_temp.guardar('con', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin'), 'admin.usuarios@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Ada"}'),
  (pg_temp.id('sin'), 'sin.usuarios@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Sin"}'),
  (pg_temp.id('con'), 'con.usuarios@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Con"}');
select set_config('request.jwt.claims', '', true);
-- Una llave compuesta (empresa_id, usuario): la función tiene que mirar la columna del usuario.
insert into public.cash_register_sessions (empresa_id, opened_by, opening_amount, status)
values (pg_temp.id('e1'), pg_temp.id('con'), 0, 'closed');

-- ── Historial ───────────────────────────────────────────────────────────────
select pg_temp.afirmar(not public.usuario_tiene_historial(pg_temp.id('sin')), 'sin registros no tiene historial');
select pg_temp.afirmar(public.usuario_tiene_historial(pg_temp.id('con')), 'con una caja abierta a su nombre sí tiene');

-- ── Código del correo, de un solo uso ───────────────────────────────────────
update auth.users
set reauthentication_token = encode(extensions.digest(convert_to('admin.usuarios@test.local' || '123456', 'UTF8'), 'sha224'), 'hex'),
    reauthentication_sent_at = now()
where id = pg_temp.id('admin');

select pg_temp.como('admin');
set local role authenticated;
select pg_temp.afirmar(public.consumir_codigo_correo('000000') = 'invalido', 'un código equivocado no sirve');
select pg_temp.afirmar(public.consumir_codigo_correo('123456') = 'ok', 'el código correcto sirve');
select pg_temp.afirmar(public.consumir_codigo_correo('123456') = 'vencido', 'y no sirve dos veces');
-- Lo de borrar solo lo llama la Edge Function.
select pg_temp.falla($q$ select public.usuario_tiene_historial(current_setting('t.con')::uuid) $q$,
  'permission denied', 'la app no consulta el historial directo');
select pg_temp.falla($q$ select public.marcar_usuario_eliminado(current_setting('t.con')::uuid, 'x@y.invalid') $q$,
  'permission denied', 'la app no marca eliminados directo');
reset role;

-- ── Borrar conservando el historial ─────────────────────────────────────────
select public.marcar_usuario_eliminado(pg_temp.id('con'), 'eliminado-con@vidriosystem.invalid');
select pg_temp.afirmar(
  (select eliminado_at is not null and not activo and email = 'eliminado-con@vidriosystem.invalid'
   from public.usuarios where id = pg_temp.id('con')),
  'queda eliminado, inactivo y con el correo liberado');

\echo 'OK: todas las pruebas de borrar un usuario pasaron'
rollback;
