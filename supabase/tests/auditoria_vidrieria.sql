-- Pruebas de la auditoría de cada vidriería
-- (migración 20261206130000_auditoria_vidrieria.sql).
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
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'Auditada SAS'), (pg_temp.id('e2'), 'Otra SAS');
select pg_temp.guardar('admin', gen_random_uuid());
select pg_temp.guardar('vend', gen_random_uuid());
select pg_temp.guardar('admin2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('admin'), 'admin.audit@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Ada"}'),
  (pg_temp.id('vend'), 'vend.audit@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vero"}'),
  (pg_temp.id('admin2'), 'admin2.audit@test.local', 'authenticated', 'authenticated',
   json_build_object('provider', 'email', 'empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"Otro"}');

select pg_temp.afirmar(
  (select count(*) = 2 from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'usuario_creado'),
  'crear usuarios queda en la auditoría');

-- ── Lo delicado queda con su autor ──────────────────────────────────────────

-- Las escrituras van como postgres (sin RLS) pero con la sesión de cada usuario.
select pg_temp.como('admin');
update public.usuarios set rol = 'bodega' where id = pg_temp.id('vend');
update public.usuarios set rol = 'vendedor', activo = false where id = pg_temp.id('vend');
select pg_temp.afirmar(
  (select count(*) = 2 and bool_and(usuario_nombre like 'Ada%' and usuario_id = pg_temp.id('admin'))
   from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'usuario_rol'),
  'cambiar el rol queda con quién lo cambió');
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'usuario_desactivado'),
  'desactivar queda en la auditoría');
update public.usuarios set activo = true where id = pg_temp.id('vend');

select pg_temp.como('vend');
select pg_temp.guardar('caja', gen_random_uuid());
insert into public.cash_register_sessions (id, opened_by, opening_amount, status, empresa_id)
values (pg_temp.id('caja'), pg_temp.id('vend'), 100000, 'open', pg_temp.id('e1'));
update public.cash_register_sessions
set closed_at = now(), closed_by = pg_temp.id('vend'), expected_amount = 250000, counted_amount = 240000,
    difference = -10000, status = 'closed', observacion_cierre = 'faltó un billete'
where id = pg_temp.id('caja');
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'caja_abierta'
     and detalle = 'Abrió la caja con $100.000'),
  'abrir caja queda con el monto');
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'caja_diferencia'
     and detalle like '%faltan $10.000%' and detalle like '%faltó un billete%' and usuario_nombre like 'Vero%'),
  'cerrar con faltante queda como diferencia, con la nota');

select pg_temp.guardar('item', gen_random_uuid());
insert into public.items_inventario (id, codigo, nombre, precio_costo, precio_venta, empresa_id)
values (pg_temp.id('item'), 'AUD-1', 'Vidrio 4 mm', 50000, 80000, pg_temp.id('e1'));
update public.items_inventario set precio_venta = 60000 where id = pg_temp.id('item');
update public.items_inventario set stock_minimo = 3 where id = pg_temp.id('item');
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1') and accion = 'precio'
     and detalle like '%venta $80.000 → $60.000%'),
  'bajar un precio queda, cambiar otra cosa no');

-- ── Entradas ────────────────────────────────────────────────────────────────

set local role authenticated;
select pg_temp.como('vend');
select public.auditoria_registrar_entrada();
select public.auditoria_registrar_entrada();
reset role;
select pg_temp.afirmar(
  (select count(*) = 1 from public.empresa_auditoria where usuario_id = pg_temp.id('vend') and accion = 'entrada'),
  'recargar la página no cuenta como otra entrada');

-- ── Quién la lee ────────────────────────────────────────────────────────────

set local role authenticated;
select pg_temp.como('vend');
select pg_temp.falla($q$ select * from public.auditoria_vidrieria_buscar() $q$,
  'Solo el administrador', 'un vendedor no ve la auditoría');
select pg_temp.falla($q$ select * from public.empresa_auditoria $q$,
  'permission denied', 'la tabla no se lee por la API');
select pg_temp.falla($q$ insert into public.empresa_auditoria (empresa_id, accion, detalle) values (current_setting('t.e1')::uuid, 'x', 'x') $q$,
  'permission denied', 'nadie escribe la auditoría por la API');
select pg_temp.falla($q$ select public.auditar_empresa(current_setting('t.e1')::uuid, 'x', 'x') $q$,
  'permission denied', 'nadie llama al escritor por la API');

select pg_temp.como('admin');
select pg_temp.afirmar(
  (select count(*) >= 8 and bool_and(total >= 8) from public.auditoria_vidrieria_buscar()),
  'el admin ve la auditoría de su vidriería');
select pg_temp.afirmar(
  (select count(*) = 1 from public.auditoria_vidrieria_buscar(p_accion => 'caja_diferencia')),
  'filtra por acción');
select pg_temp.afirmar(
  (select count(*) = 2 from public.auditoria_vidrieria_buscar(p_accion => 'caja')),
  'filtrar por «caja» trae la apertura y el cierre con diferencia');
select pg_temp.afirmar(
  (select count(*) >= 1 and bool_and(usuario_id = pg_temp.id('vend'))
   from public.auditoria_vidrieria_buscar(p_usuario_id => pg_temp.id('vend'))),
  'filtra por usuario');
select pg_temp.afirmar(
  (select count(*) = 2 and min(total) >= 8 from public.auditoria_vidrieria_buscar(p_limite => 2)),
  'pagina y trae el total');

select pg_temp.como('admin2');
select pg_temp.afirmar(
  (select bool_and(detalle not like '%Vero%' and detalle not like '%Vidrio 4 mm%') from public.auditoria_vidrieria_buscar()),
  'otra vidriería no ve la auditoría ajena');
reset role;

select pg_temp.afirmar(
  not exists (select 1 from information_schema.columns where table_name = 'empresa_auditoria' and column_name ilike '%ip%'),
  'la auditoría no guarda IP');

rollback;
\echo OK: todas las pruebas de la auditoría de la vidriería pasaron
