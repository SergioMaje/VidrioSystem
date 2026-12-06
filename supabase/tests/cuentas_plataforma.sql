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
select pg_temp.falla($q$ select public.plataforma_suspender_empresa(current_setting('t.e2')::uuid, 'otro', 'nota larga', 'msg', 'Prueba cuentas 2') $q$,
  'administradores de la plataforma', 'un usuario normal no suspende vidrierías');
select pg_temp.falla($q$ select * from public.plataforma_admins $q$,
  'permission denied', 'la tabla plataforma_admins no se lee por la API');
select pg_temp.falla($q$ select * from public.empresa_eventos $q$,
  'permission denied', 'el historial no se lee por la API');
select pg_temp.falla($q$ select * from public.empresa_pagos $q$,
  'permission denied', 'los pagos no se leen por la API');
reset role;

insert into public.plataforma_admins (user_id) values (pg_temp.id('admin2'));

-- Con solo contraseña (aal1) el panel no responde.
select pg_temp.como('admin2');
set local role authenticated;
select pg_temp.afirmar(public.es_admin_plataforma(), 'el admin de la plataforma se reconoce');
select pg_temp.falla($q$ select * from public.plataforma_resumen_empresas() $q$,
  'MFA_REQUERIDO', 'sin 2FA el superadmin no ve el resumen');
select pg_temp.falla($q$ select public.plataforma_iniciar_sudo() $q$,
  'MFA_REQUERIDO', 'sin 2FA no abre el modo sudo');
reset role;

-- Con 2FA (aal2) ve el panel.
select pg_temp.como_mfa('admin2', 3600);
set local role authenticated;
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
  (select count(*) = 7 from public.plataforma_actividad_diaria(7, pg_temp.id('e1'))),
  'la actividad diaria también sale por vidriería');
select pg_temp.afirmar(
  (select count(*) = 12 from public.plataforma_actividad_mensual(12)),
  'la actividad mensual trae 12 meses');
select pg_temp.afirmar(
  (select count(*) = 1 from public.plataforma_usuarios_empresa(pg_temp.id('e1'))),
  'lista los usuarios de otra vidriería');

-- Modo sudo: el código de 2FA tiene que ser reciente.
select pg_temp.afirmar(public.plataforma_estado_sudo() is null, 'sin modo sudo al empezar');
select pg_temp.falla(
  $q$ select public.plataforma_suspender_empresa(current_setting('t.e1')::uuid, 'falta_pago', 'Debe dos meses', 'Paga y vuelves', 'Prueba cuentas 1') $q$,
  'SUDO_REQUERIDO', 'sin modo sudo no se suspende');
select pg_temp.falla($q$ select public.plataforma_ver_empresa(current_setting('t.e1')::uuid) $q$,
  'SUDO_REQUERIDO', 'sin modo sudo no se entra a ver una vidriería');
select pg_temp.falla($q$ select public.plataforma_iniciar_sudo() $q$,
  'reciente', 'un código de hace una hora no abre el modo sudo');
reset role;
select pg_temp.como_mfa('admin2', 10);
set local role authenticated;
select pg_temp.afirmar(public.plataforma_iniciar_sudo() > now() + interval '119 minutes',
  'con un código reciente abre el modo sudo por 2 horas');
select pg_temp.afirmar(public.plataforma_estado_sudo() is not null, 'el estado del modo sudo se lee');
reset role;

-- Suspender pide un código nuevo aunque el modo sudo esté activo.
select pg_temp.como_mfa('admin2', 200);
set local role authenticated;
select pg_temp.afirmar(public.plataforma_estado_sudo() is not null, 'el modo sudo sigue activo');
select pg_temp.falla(
  $q$ select public.plataforma_suspender_empresa(current_setting('t.e1')::uuid, 'falta_pago', 'Debe dos meses', 'Paga y vuelves', 'Prueba cuentas 1') $q$,
  'CODIGO_REQUERIDO', 'con modo sudo pero código de hace 3 minutos no suspende');
reset role;
select pg_temp.como_mfa('admin2', 10);
set local role authenticated;

-- Suspender pide motivo, nota, mensaje y el nombre exacto.
select pg_temp.falla(
  $q$ select public.plataforma_suspender_empresa(current_setting('t.e1')::uuid, 'falta_pago', 'Debe dos meses', 'Paga y vuelves', 'Prueba') $q$,
  'no coincide', 'con el nombre mal escrito no suspende');
select pg_temp.falla(
  $q$ select public.plataforma_suspender_empresa(current_setting('t.e1')::uuid, 'falta_pago', '', 'Paga y vuelves', 'Prueba cuentas 1') $q$,
  'nota', 'sin nota no suspende');
select pg_temp.falla(
  $q$ select public.plataforma_suspender_empresa(current_setting('t.e1')::uuid, 'falta_pago', 'Debe dos meses', '  ', 'Prueba cuentas 1') $q$,
  'mensaje', 'sin mensaje para sus usuarios no suspende');
select public.plataforma_suspender_empresa(pg_temp.id('e1'), 'falta_pago', 'Debe dos meses', 'Paga y vuelves', '  prueba CUENTAS 1 ');
select pg_temp.afirmar(
  (select not activa and suspension_motivo = 'falta_pago' from public.plataforma_resumen_empresas() where id = pg_temp.id('e1')),
  'queda suspendida con su motivo');
select pg_temp.afirmar(
  (select count(*) = 1 and bool_and(tipo = 'suspendida' and autor_email is not null)
   from public.plataforma_eventos_empresa(pg_temp.id('e1'))),
  'la suspensión queda en el historial con su autor');
reset role;

-- El usuario de la vidriería suspendida no resuelve empresa y ve el mensaje.
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null,
  'con la vidriería suspendida el usuario no resuelve empresa');
select pg_temp.afirmar(
  (select not activa and mensaje = 'Paga y vuelves' from public.mi_estado_empresa()),
  'el usuario ve el mensaje de la suspensión');
reset role;

select pg_temp.como_mfa('admin2', 10);
set local role authenticated;
select pg_temp.falla($q$ select public.plataforma_reactivar_empresa(current_setting('t.e1')::uuid, 'ok') $q$,
  'nota', 'reactivar pide una nota');
select public.plataforma_reactivar_empresa(pg_temp.id('e1'), 'Pagó por transferencia');
select pg_temp.afirmar(
  (select activa and suspension_motivo is null from public.plataforma_resumen_empresas() where id = pg_temp.id('e1')),
  'reactivada y sin motivo');

-- Plan y pagos.
select pg_temp.falla($q$ select public.plataforma_registrar_pago(current_setting('t.e1')::uuid, current_date, 100000, 'Nequi', null) $q$,
  'plan mensual o anual', 'sin plan de pago no se registran pagos');
select pg_temp.falla($q$ select public.plataforma_guardar_plan(current_setting('t.e1')::uuid, 'mensual', 0, null) $q$,
  'necesita un valor', 'un plan mensual necesita valor');
select public.plataforma_guardar_plan(pg_temp.id('e1'), 'mensual', 120000, '2026-12-10');
select pg_temp.afirmar(
  public.plataforma_registrar_pago(pg_temp.id('e1'), '2026-12-09', 120000, 'Nequi', 'ref-1') = '2027-01-10',
  'un pago corre el próximo cobro un mes desde el que vencía');
select pg_temp.afirmar(
  (select proximo_cobro = '2027-01-10' and valor_plan = 120000 from public.plataforma_resumen_empresas() where id = pg_temp.id('e1')),
  'el resumen trae plan y próximo cobro');
select pg_temp.afirmar(
  (select count(*) = 1 from public.plataforma_pagos_empresa(pg_temp.id('e1'))),
  'el pago queda listado');
select pg_temp.afirmar(
  (select (c->>'numero')::bigint > 0 and c->>'cubre_desde' = '2026-12-10' and c->>'cubre_hasta' = '2027-01-10'
          and c->>'empresa_nombre' is not null and c->>'registrado_por_email' is not null
   from (select public.plataforma_comprobante_pago(id) as c from public.plataforma_pagos_empresa(pg_temp.id('e1'))) x),
  'el comprobante trae número, periodo, vidriería y quién lo registró');

-- Varios meses de una vez y perdonar lo atrasado (20261206170000_pago_varios_periodos).
select pg_temp.afirmar(
  public.plataforma_registrar_pago(pg_temp.id('e1'), '2026-12-09', 360000, 'Nequi', null, 3) = '2027-04-10',
  'tres meses de una vez corren el cobro tres meses');
select pg_temp.falla(
  $q$ select public.plataforma_registrar_pago(current_setting('t.e1')::uuid, '2026-12-09', 120000, 'Nequi', null, 1, true) $q$,
  'nada atrasado', 'al día no hay qué perdonar');
reset role;
update public.empresas set proximo_cobro = '2026-09-10' where id = pg_temp.id('e1');
set local role authenticated;
select pg_temp.afirmar(
  public.plataforma_registrar_pago(pg_temp.id('e1'), '2026-12-09', 120000, 'Efectivo', null, 1, true) = '2027-01-09',
  'perdonando, el mes empieza en la fecha del pago');
reset role;
select pg_temp.afirmar(
  (select perdonado_desde = '2026-09-10' and cubre_desde = '2026-12-09' and periodos = 1
   from public.empresa_pagos where empresa_id = pg_temp.id('e1') order by created_at desc, numero desc limit 1),
  'el pago guarda desde cuándo se perdonó');
set local role authenticated;
select pg_temp.falla(
  $q$ select public.plataforma_registrar_pago(current_setting('t.e1')::uuid, '2026-12-09', 120000, 'Nequi', null, 0) $q$,
  'entre 1 y 36', 'al menos un periodo');
select public.plataforma_agregar_nota(pg_temp.id('e1'), 'Llamar el viernes');
select pg_temp.afirmar(
  (select count(*) = 7 from public.plataforma_eventos_empresa(pg_temp.id('e1'))),
  'el historial tiene suspensión, reactivación, plan, tres pagos y nota');
-- Auditoría: cada acción queda registrada con su autor, y nadie la lee por la API.
select pg_temp.afirmar(
  (select count(*) = 7 and bool_and(actor_email is not null)
   from public.plataforma_auditoria_listar(100, pg_temp.id('e1'))),
  'la auditoría registra suspensión, reactivación, plan, tres pagos y nota con su autor');
select pg_temp.afirmar(
  (select count(*) >= 1 from public.plataforma_auditoria_listar(100) where accion = 'sudo'),
  'abrir el modo sudo queda en la auditoría');
select pg_temp.afirmar(
  (select count(*) = 2 and min(total) >= 5 from public.plataforma_auditoria_buscar(null, null, null, null, null, null, 2)),
  'la auditoría pagina y trae el total');
select pg_temp.afirmar(
  (with p1 as (select * from public.plataforma_auditoria_buscar(null, null, null, null, null, null, 2)),
        ult as (select created_at, id from p1 order by created_at, id limit 1)
   select not exists (
     select 1 from public.plataforma_auditoria_buscar(null, null, null, null,
       (select created_at from ult), (select id from ult), 2) b where b.id in (select id from p1))),
  'la página siguiente no repite registros');
select pg_temp.afirmar(
  (select bool_and(accion = 'pago') from public.plataforma_auditoria_buscar(null, null, 'pago', null, null, null, 50)),
  'la auditoría filtra por acción en el servidor');
select pg_temp.afirmar(
  (select count(*) >= 1 from public.plataforma_auditoria_buscar(null, null, null, 'Llamar el viernes', null, null, 50)),
  'la auditoría busca en el detalle en el servidor');
select pg_temp.afirmar(
  not exists (select 1 from pg_policies where tablename = 'usuarios' and cmd = 'INSERT'),
  'nadie crea filas de usuarios por la API (sin autoalta en otra empresa)');
select pg_temp.falla($q$ select * from public.plataforma_auditoria $q$,
  'permission denied', 'la auditoría no se lee directo por la API');
select pg_temp.falla($q$ delete from public.plataforma_auditoria $q$,
  'permission denied', 'la auditoría no se borra por la API');
select pg_temp.afirmar(
  (select count(*) = 3 from public.plataforma_pagos_todos() where empresa_id = pg_temp.id('e1')),
  'el listado de pagos trae los de cada vidriería');
select pg_temp.afirmar(
  (select count(*) >= 1 from public.plataforma_usuarios_todos() where empresa_id = pg_temp.id('e1')),
  'el listado de usuarios trae los de todas las vidrierías');
select pg_temp.afirmar(
  (select count(*) = 5 from public.plataforma_uso_modulos(pg_temp.id('e1'))),
  'el uso por módulo trae los cinco módulos');
select public.plataforma_terminar_sudo();
select pg_temp.afirmar(public.plataforma_estado_sudo() is null, 'cerrar sesión termina el modo sudo');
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

select pg_temp.como_mfa('super', 5);
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null, 'el superadmin sin vista no tiene vidriería');
select public.plataforma_iniciar_sudo();
select public.plataforma_ver_empresa(pg_temp.id('e2'));
select pg_temp.afirmar(
  (select count(*) = 1 from public.plataforma_auditoria_listar(10, pg_temp.id('e2')) where accion = 'ver_datos'),
  'entrar a ver los datos de una vidriería queda en la auditoría');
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

-- Cambio de contraseña: el de un superadmin queda en la auditoría; el de otros no.
update auth.users set encrypted_password = extensions.crypt('otra12345', extensions.gen_salt('bf'))
where id in (pg_temp.id('super'), pg_temp.id('vendedor'));
select pg_temp.afirmar(
  (select count(*) = 1 from public.plataforma_auditoria where accion = 'password' and actor_id = pg_temp.id('super')),
  'el cambio de contraseña del superadmin queda en la auditoría');
select pg_temp.afirmar(
  (select count(*) = 0 from public.plataforma_auditoria where accion = 'password' and actor_id = pg_temp.id('vendedor')),
  'el cambio de contraseña de un usuario de vidriería no va a la auditoría de la plataforma');

-- ════════════════════════════════════════════════════════════════════════════
-- Código del correo para cambiar la contraseña (verificar_codigo_password)
-- ════════════════════════════════════════════════════════════════════════════
-- Simula el correo que envía Auth: guarda el hash sha224(correo || código).
update auth.users
   set reauthentication_token = encode(extensions.digest(convert_to(email || '123456', 'UTF8'), 'sha224'), 'hex'),
       reauthentication_sent_at = now()
 where id = pg_temp.id('vendedor');

select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(public.verificar_codigo_password('12345') = 'invalido', 'un código sin 6 dígitos no sirve');
select pg_temp.afirmar(public.verificar_codigo_password('654321') = 'invalido', 'un código equivocado no sirve');
select pg_temp.afirmar(public.verificar_codigo_password('123456') = 'ok', 'el código del correo sirve');
select pg_temp.afirmar(public.verificar_codigo_password('000000') = 'invalido', 'segundo intento fallido');
select pg_temp.afirmar(public.verificar_codigo_password('000001') = 'invalido', 'tercer intento fallido');
select pg_temp.afirmar(public.verificar_codigo_password('000002') = 'invalido', 'cuarto intento fallido');
select pg_temp.afirmar(public.verificar_codigo_password('000003') = 'bloqueado', 'al quinto fallo se bloquea');
select pg_temp.afirmar(public.verificar_codigo_password('123456') = 'bloqueado', 'bloqueado, ni el correcto sirve');
select pg_temp.falla($q$ select count(*) from public.verificacion_password $q$, 'permission denied', 'nadie lee los intentos desde la app');
reset role;

-- Un código nuevo reinicia los intentos.
update auth.users set reauthentication_sent_at = now() + interval '1 second' where id = pg_temp.id('vendedor');
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(public.verificar_codigo_password('123456') = 'ok', 'con un código nuevo se puede de nuevo');
reset role;

-- Pasados 15 minutos vence.
update auth.users set reauthentication_sent_at = now() - interval '16 minutes' where id = pg_temp.id('vendedor');
select pg_temp.como('vendedor');
set local role authenticated;
select pg_temp.afirmar(public.verificar_codigo_password('123456') = 'vencido', 'el código vence a los 15 minutos');
reset role;

-- Sin sesión no responde.
set local role anon;
select pg_temp.falla($q$ select public.verificar_codigo_password('123456') $q$, 'permission denied', 'anon no puede verificar códigos');
reset role;


-- Como lo hace PostgREST con un GET: transacción de solo lectura.
set local transaction_read_only = on;
-- Con una sesión sin 2FA la vista no se resuelve ni para leer.
select pg_temp.como('super');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null, 'viendo sin 2FA, ni en lectura hay vidriería');
reset role;
select pg_temp.como_mfa('super', 5);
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
