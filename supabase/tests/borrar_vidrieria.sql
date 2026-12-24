-- Pruebas de borrar una vidriería desde el panel
-- (migración 20261206150000_plataforma_borrar_vidrieria.sql).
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
select pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values
  (pg_temp.id('e1'), 'Borrable SAS'),
  (pg_temp.id('e2'), 'Se queda SAS');

select pg_temp.guardar('vendedor', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('vendedor'), 'vendedor.borrable@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vera"}');

select pg_temp.guardar('super', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('super'), 'super.borrar@test.local', 'authenticated', 'authenticated', '{}', '{}');
insert into public.plataforma_admins (user_id) values (pg_temp.id('super'));

select set_config('request.jwt.claims', '', true);
insert into public.clientes (empresa_id, nombre, apellido, tipo, documento) values
  (pg_temp.id('e1'), 'Cliente', 'Borrable', 'natural', 'doc-borrable'),
  (pg_temp.id('e2'), 'Cliente', 'Queda', 'natural', 'doc-queda');

select pg_temp.afirmar(exists (select 1 from public.usuarios where id = pg_temp.id('vendedor')), 'el vendedor de e1 existe');

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Requisitos
-- ════════════════════════════════════════════════════════════════════════════

-- Activa no se borra.
select pg_temp.como_mfa('super', 60);
set local role authenticated;
select public.plataforma_iniciar_sudo();
select pg_temp.falla($q$ select public.plataforma_preparar_borrado(current_setting('t.e1')::uuid) $q$,
  'suspende', 'una vidriería activa no se puede borrar');
select public.plataforma_suspender_empresa(pg_temp.id('e1'), 'otro', 'Pidió cerrar la cuenta', 'Cuenta cerrada', 'Borrable SAS');

-- Sin el primer código no se confirma.
select pg_temp.falla(
  $q$ select public.plataforma_programar_borrado(current_setting('t.e1')::uuid, 'El cliente pidió borrar todo', 'Borrable SAS', 'BORRAR DEFINITIVAMENTE') $q$,
  'Empieza de nuevo', 'sin empezar no se programa');

-- Primer código (hace 60 s).
select public.plataforma_preparar_borrado(pg_temp.id('e1'));
-- Con el mismo código no se confirma: hace falta otro.
select pg_temp.falla(
  $q$ select public.plataforma_programar_borrado(current_setting('t.e1')::uuid, 'El cliente pidió borrar todo', 'Borrable SAS', 'BORRAR DEFINITIVAMENTE') $q$,
  'distinto', 'el segundo código tiene que ser otro');
reset role;

-- Segundo código (ahora).
select pg_temp.como_mfa('super', 0);
set local role authenticated;
select pg_temp.falla(
  $q$ select public.plataforma_programar_borrado(current_setting('t.e1')::uuid, 'El cliente pidió borrar todo', 'Otra SAS', 'BORRAR DEFINITIVAMENTE') $q$,
  'nombre', 'el nombre tiene que coincidir');
select pg_temp.falla(
  $q$ select public.plataforma_programar_borrado(current_setting('t.e1')::uuid, 'El cliente pidió borrar todo', 'Borrable SAS', 'borrar definitivamente') $q$,
  'frase', 'la frase va tal cual, en mayúsculas');
select pg_temp.falla(
  $q$ select public.plataforma_programar_borrado(current_setting('t.e1')::uuid, 'corta', 'Borrable SAS', 'BORRAR DEFINITIVAMENTE') $q$,
  '10 letras', 'la nota necesita al menos 10 letras');

-- En un CTE: BETWEEN evaluaría la función dos veces.
with x as (
  select public.plataforma_programar_borrado(pg_temp.id('e1'), 'El cliente pidió borrar todo', 'borrable sas', 'BORRAR DEFINITIVAMENTE') as hasta
) select pg_temp.afirmar(x.hasta between now() + interval '29 days' and now() + interval '31 days', 'queda programado a 30 días') from x;
select pg_temp.afirmar((select count(*) = 1 from public.plataforma_estado_borrado(pg_temp.id('e1'))), 'el estado se lee');

-- Programada: no se reactiva ni se vuelve a programar.
select pg_temp.falla($q$ select public.plataforma_reactivar_empresa(current_setting('t.e1')::uuid, 'Volvió a pagar') $q$,
  'cancelalo', 'con borrado programado no se reactiva');
select pg_temp.falla($q$ select public.plataforma_preparar_borrado(current_setting('t.e1')::uuid) $q$,
  'ya tiene', 'no se programa dos veces');

-- Desde la app nadie borra de verdad.
select pg_temp.falla($q$ select public.plataforma_borrar_empresa(current_setting('t.e1')::uuid) $q$,
  'permission denied', 'el borrado real no se llama desde la app');
select pg_temp.falla($q$ select public.plataforma_ejecutar_borrados() $q$,
  'permission denied', 'el trabajo nocturno no se llama desde la app');

-- Cancelar y volver a programar.
select public.plataforma_cancelar_borrado(pg_temp.id('e1'), 'Se arrepintió');
select pg_temp.afirmar((select count(*) = 0 from public.plataforma_estado_borrado(pg_temp.id('e1'))), 'cancelado ya no aparece');
reset role;
select pg_temp.como_mfa('super', 60);
set local role authenticated;
select public.plataforma_preparar_borrado(pg_temp.id('e1'));
reset role;
select pg_temp.como_mfa('super', 0);
set local role authenticated;
select public.plataforma_programar_borrado(pg_temp.id('e1'), 'El cliente pidió borrar todo', 'Borrable SAS', 'BORRAR DEFINITIVAMENTE');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. El trabajo nocturno
-- ════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '', true);

-- Antes de la fecha no borra.
select pg_temp.afirmar(public.plataforma_ejecutar_borrados() = 0, 'antes de los 30 días no se borra');

update public.empresa_borrados set borrar_el = now() - interval '1 minute' where empresa_id = pg_temp.id('e1');
select pg_temp.afirmar(public.plataforma_ejecutar_borrados() = 1, 'vencido, se borra');

select pg_temp.afirmar(not exists (select 1 from public.empresas where id = pg_temp.id('e1')), 'la vidriería ya no existe');
select pg_temp.afirmar(not exists (select 1 from public.clientes where empresa_id = pg_temp.id('e1')), 'sus clientes se borraron');
select pg_temp.afirmar(not exists (select 1 from public.usuarios where id = pg_temp.id('vendedor')), 'sus usuarios se borraron');
select pg_temp.afirmar(not exists (select 1 from auth.users where id = pg_temp.id('vendedor')), 'y sus cuentas de acceso');
select pg_temp.afirmar(exists (select 1 from public.clientes where empresa_id = pg_temp.id('e2')), 'la otra vidriería no se toca');
select pg_temp.afirmar(exists (select 1 from auth.users where id = pg_temp.id('super')), 'el superadmin sigue');
select pg_temp.afirmar(
  exists (select 1 from public.plataforma_auditoria where accion = 'borrada' and detalle like '%Borrable SAS%'),
  'la auditoría guarda el borrado con el nombre');
select pg_temp.afirmar(
  exists (select 1 from public.plataforma_auditoria where accion = 'borrado_programado' and empresa_id is null),
  'la auditoría anterior se queda, sin la llave de la vidriería');

-- ════════════════════════════════════════════════════════════════════════════
\echo 'OK: todas las pruebas de borrar una vidriería pasaron'
rollback;
