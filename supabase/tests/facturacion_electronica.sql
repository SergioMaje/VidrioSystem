-- Pruebas de la facturación electrónica (20261211154942_facturacion_electronica.sql).
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la base local.
-- Mismo esquema de utilidades que roles_dueno.sql.
--
--   docker exec -i supabase_db_vidriosystem psql -U postgres -X -q -o /dev/null < supabase/tests/facturacion_electronica.sql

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

-- ── Datos: dos vidrierías, un admin en cada una ─────────────────────────────

select pg_temp.guardar('e1', gen_random_uuid());
select pg_temp.guardar('e2', gen_random_uuid());
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'FE uno'), (pg_temp.id('e2'), 'FE dos');

select pg_temp.guardar('a1', gen_random_uuid());
select pg_temp.guardar('a2', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('a1'), 'fe.a1@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"A1"}'),
  (pg_temp.id('a2'), 'fe.a2@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e2'), 'rol', 'admin')::jsonb, '{"nombre":"A2"}');

-- Configuración con llave en Vault (como lo hace plataforma_fe_guardar_llave).
insert into public.fe_config (empresa_id, activa, ambiente, llave_secret_id, llave_pista, prefijo_factura, siguiente_factura)
values (pg_temp.id('e1'), true, 'sandbox',
        vault.create_secret('dbf_test_' || repeat('a', 48), 'dbfactus_prueba_' || pg_temp.id('e1')),
        'dbf_test_…aaaa', 'FE', 10);

insert into public.fe_documentos (empresa_id, tipo, estado, ambiente, numero, total)
values (pg_temp.id('e1'), 'factura', 'aprobado', 'sandbox', 'FE9', 1000),
       (pg_temp.id('e2'), 'factura', 'aprobado', 'sandbox', 'XX1', 2000);

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Desde el navegador: nadie lee la llave ni escribe documentos
-- ════════════════════════════════════════════════════════════════════════════
set local role authenticated;
select pg_temp.como('a1');

select pg_temp.falla('select * from public.fe_config', 'permission denied', 'fe_config no se lee directo');
select pg_temp.falla(format('select public.fe_llave(%L)', pg_temp.id('e1')), 'permission denied', 'fe_llave no es para authenticated');
select pg_temp.falla(format('select * from public.fe_iniciar_envio(%L, %L)', pg_temp.id('e1'), 'factura'), 'permission denied', 'fe_iniciar_envio no es para authenticated');
select pg_temp.falla(
  format('insert into public.fe_documentos (empresa_id, tipo, estado, ambiente) values (%L, %L, %L, %L)', pg_temp.id('e1'), 'factura', 'aprobado', 'sandbox'),
  'permission denied', 'no se inserta un documento desde el navegador');
select pg_temp.falla('update public.fe_documentos set estado = ''rechazado''', 'permission denied', 'no se cambia un documento desde el navegador');
select pg_temp.falla('select * from vault.decrypted_secrets', 'permission denied', 'Vault no se lee');

-- RLS: cada uno ve solo los de su vidriería.
select pg_temp.afirmar((select count(*) from public.fe_documentos) = 1, 'a1 ve solo su documento');
select pg_temp.afirmar((select numero from public.fe_documentos) = 'FE9', 'a1 ve FE9');
select pg_temp.como('a2');
select pg_temp.afirmar((select count(*) from public.fe_documentos) = 1 and (select numero from public.fe_documentos) = 'XX1', 'a2 ve solo XX1');

-- fe_estado: la de e1 factura; la de e2 no tiene configuración.
select pg_temp.afirmar(not (select activa from public.fe_estado()), 'e2 no factura');
select pg_temp.como('a1');
select pg_temp.afirmar((select activa from public.fe_estado()), 'e1 factura');

-- El superadmin: las funciones de plataforma rechazan a un admin de vidriería.
select pg_temp.falla(format('select * from public.plataforma_fe_config(%L)', pg_temp.id('e1')), 'Solo los administradores de la plataforma', 'un admin de vidriería no lee la config');
select pg_temp.falla(format('select * from public.plataforma_fe_documentos(%L)', pg_temp.id('e2')), 'Solo los administradores de la plataforma', 'ni los documentos de otra');

reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. Edge Function (service_role): llave, candado y numeración
-- ════════════════════════════════════════════════════════════════════════════
set local role service_role;

select pg_temp.afirmar(public.fe_llave(pg_temp.id('e1')) = 'dbf_test_' || repeat('a', 48), 'service_role lee la llave');
select pg_temp.afirmar(public.fe_llave(pg_temp.id('e2')) is null, 'sin config no hay llave');

select pg_temp.afirmar(
  (select prefijo || consecutivo from public.fe_iniciar_envio(pg_temp.id('e1'), 'factura')) = 'FE10',
  'reserva FE10');
-- Mientras se envía, otro envío de la misma vidriería espera.
select pg_temp.falla(format('select * from public.fe_iniciar_envio(%L, %L)', pg_temp.id('e1'), 'factura'), 'OCUPADO', 'un segundo envío simultáneo se rechaza');
-- Rechazado por la DIAN: se suelta sin avanzar y se reusa el número.
select public.fe_terminar_envio(pg_temp.id('e1'), 'factura', false);
select pg_temp.afirmar(
  (select consecutivo from public.fe_iniciar_envio(pg_temp.id('e1'), 'factura')) = 10,
  'tras un rechazo se reusa el 10');
-- Aprobado: avanza.
select public.fe_terminar_envio(pg_temp.id('e1'), 'factura', true);
select pg_temp.afirmar(
  (select consecutivo from public.fe_iniciar_envio(pg_temp.id('e1'), 'factura')) = 11,
  'tras aprobar sigue el 11');
select public.fe_terminar_envio(pg_temp.id('e1'), 'factura', false);
-- La nota crédito lleva su propio consecutivo.
select pg_temp.afirmar(
  (select prefijo || consecutivo from public.fe_iniciar_envio(pg_temp.id('e1'), 'nota_credito')) = 'NC1',
  'la nota crédito arranca en NC1');
select public.fe_terminar_envio(pg_temp.id('e1'), 'nota_credito', true);
select pg_temp.afirmar((select siguiente_factura from public.fe_config where empresa_id = pg_temp.id('e1')) = 11, 'la nota no mueve la factura');
-- Un candado abandonado (más de 3 minutos) se libera solo.
update public.fe_config set enviando_desde = now() - interval '4 minutes' where empresa_id = pg_temp.id('e1');
select pg_temp.afirmar((select count(*) from public.fe_iniciar_envio(pg_temp.id('e1'), 'factura')) = 1, 'candado viejo se retoma');
select public.fe_terminar_envio(pg_temp.id('e1'), 'factura', false);
-- Apagada: no envía.
update public.fe_config set activa = false where empresa_id = pg_temp.id('e1');
select pg_temp.falla(format('select * from public.fe_iniciar_envio(%L, %L)', pg_temp.id('e1'), 'factura'), 'no está activa', 'apagada no envía');
select pg_temp.falla(format('select * from public.fe_iniciar_envio(%L, %L)', pg_temp.id('e2'), 'factura'), 'no está activa', 'sin config no envía');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. Una factura viva por cotización; anulada, se puede emitir otra
-- ════════════════════════════════════════════════════════════════════════════
reset role;
select pg_temp.guardar('cli', gen_random_uuid());
select pg_temp.guardar('cot', gen_random_uuid());
insert into public.clientes (id, nombre, apellido, empresa_id) values (pg_temp.id('cli'), 'C', 'FE', pg_temp.id('e1'));
insert into public.cotizaciones (id, numero, cliente_id, empresa_id, estado, total)
values (pg_temp.id('cot'), 'FE-T-1', pg_temp.id('cli'), pg_temp.id('e1'), 'vendida', 1000);

insert into public.fe_documentos (empresa_id, tipo, estado, ambiente, numero, cotizacion_id)
values (pg_temp.id('e1'), 'factura', 'aprobado', 'sandbox', 'FE20', pg_temp.id('cot'));
select pg_temp.falla(
  format('insert into public.fe_documentos (empresa_id, tipo, estado, ambiente, cotizacion_id) values (%L, %L, %L, %L, %L)',
         pg_temp.id('e1'), 'factura', 'enviando', 'sandbox', pg_temp.id('cot')),
  'uq_fe_factura_por_cotizacion', 'no hay dos facturas vivas para la misma cotización');
-- Un rechazo no bloquea.
insert into public.fe_documentos (empresa_id, tipo, estado, ambiente, numero, cotizacion_id)
values (pg_temp.id('e1'), 'factura', 'rechazado', 'sandbox', 'FE21', pg_temp.id('cot'));
-- Anulada, se puede emitir la corregida.
update public.fe_documentos set anulada = true where numero = 'FE20';
insert into public.fe_documentos (empresa_id, tipo, estado, ambiente, numero, cotizacion_id)
values (pg_temp.id('e1'), 'factura', 'enviando', 'sandbox', 'FE22', pg_temp.id('cot'));
select pg_temp.afirmar(true, 'tras anular se emite otra');

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Auditoría: emitir, rechazar, anular y configurar quedan registrados
-- ════════════════════════════════════════════════════════════════════════════
select set_config('request.jwt.claims', '', true);
update public.usuarios set nombre = 'Ana', apellido = 'Factura' where id = pg_temp.id('a1');
delete from public.empresa_auditoria where empresa_id = pg_temp.id('e1');

-- Como la Edge Function: entra «enviando» y luego se actualiza.
insert into public.fe_documentos (id, empresa_id, tipo, estado, ambiente, numero_solicitado, cotizacion_id, total, creado_por)
values ('00000000-0000-4000-8000-0000000fe001', pg_temp.id('e1'), 'factura', 'enviando', 'sandbox', 'FE30', null, 1190000, pg_temp.id('a1'));
select pg_temp.afirmar((select count(*) from public.empresa_auditoria where empresa_id = pg_temp.id('e1')) = 0, 'enviando no se audita');
update public.fe_documentos set estado = 'aprobado', numero = 'FE30' where id = '00000000-0000-4000-8000-0000000fe001';
select pg_temp.afirmar(exists (select 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1')
  and accion = 'factura_emitida' and usuario_id = pg_temp.id('a1') and usuario_nombre = 'Ana Factura'
  and detalle like 'Emitió la factura electrónica FE30 por $1.190.000%pruebas%'), 'la factura emitida queda con su autor');
-- Otra actualización sin cambio de estado (p. ej. marcar anulada) no duplica.
update public.fe_documentos set anulada = true where id = '00000000-0000-4000-8000-0000000fe001';
select pg_temp.afirmar((select count(*) from public.empresa_auditoria where accion = 'factura_emitida' and empresa_id = pg_temp.id('e1')) = 1, 'sin duplicados');

insert into public.fe_documentos (id, empresa_id, tipo, estado, ambiente, numero_solicitado, referencia_id, motivo, total, creado_por)
values ('00000000-0000-4000-8000-0000000fe002', pg_temp.id('e1'), 'nota_credito', 'enviando', 'sandbox', 'NC5',
        '00000000-0000-4000-8000-0000000fe001', 'Error en las medidas', 1190000, pg_temp.id('a1'));
update public.fe_documentos set estado = 'aprobado', numero = 'NC5' where id = '00000000-0000-4000-8000-0000000fe002';
select pg_temp.afirmar(exists (select 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1')
  and accion = 'factura_anulada' and detalle like 'Anuló la factura electrónica FE30 con la nota crédito NC5%Motivo: Error en las medidas%'),
  'la anulación queda con la factura, la nota y el motivo');

insert into public.fe_documentos (id, empresa_id, tipo, estado, ambiente, numero_solicitado, total, creado_por)
values ('00000000-0000-4000-8000-0000000fe003', pg_temp.id('e1'), 'factura', 'enviando', 'sandbox', 'FE31', 5000, pg_temp.id('a1'));
update public.fe_documentos set estado = 'rechazado', mensaje = 'Falta el correo del cliente' where id = '00000000-0000-4000-8000-0000000fe003';
select pg_temp.afirmar(exists (select 1 from public.empresa_auditoria where empresa_id = pg_temp.id('e1')
  and accion = 'factura_rechazada' and detalle like '%Falta el correo del cliente%'), 'el rechazo queda');

-- Configuración desde el panel: con autor «Soporte de VidrioSystem».
update public.fe_config set activa = true where empresa_id = pg_temp.id('e1');
update public.fe_config set llave_pista = 'dbf_test_…bbbb' where empresa_id = pg_temp.id('e1');
select pg_temp.afirmar((select count(*) from public.empresa_auditoria where empresa_id = pg_temp.id('e1')
  and accion = 'factura_configuracion' and usuario_nombre = 'Soporte de VidrioSystem' and usuario_id is null) = 2,
  'encender y cambiar la llave quedan como soporte');
-- Cambiar el candado o el consecutivo no se audita.
update public.fe_config set enviando_desde = now(), siguiente_factura = 99 where empresa_id = pg_temp.id('e1');
select pg_temp.afirmar((select count(*) from public.empresa_auditoria where accion = 'factura_configuracion' and empresa_id = pg_temp.id('e1')) = 2, 'el candado no se audita');

-- El dueño lo ve en su pantalla con el filtro «factura».
update public.usuarios set rol = 'dueno' where id = pg_temp.id('a1');
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"rol":"dueno"}' where id = pg_temp.id('a1');
set local role authenticated;
select pg_temp.como('a1');
select pg_temp.afirmar((select count(*) from public.auditoria_vidrieria_buscar(p_accion => 'factura')) = 5, 'el dueño filtra la facturación');
reset role;

select 'OK: todas las pruebas de facturación electrónica pasaron';

rollback;
