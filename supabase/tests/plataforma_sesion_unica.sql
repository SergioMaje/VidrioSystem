-- Pruebas del panel superadmin abierto en un solo aparato a la vez
-- (migración 20261204130000_plataforma_sesion_unica.sql).
--
-- Corre dentro de una transacción que termina en ROLLBACK: no deja datos en la
-- base local. Mismo esquema de utilidades que cuentas_plataforma.sql.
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

-- Sesión `s` del usuario `k`, con 2FA (aal2) y código TOTP de hace p_totp_hace segundos.
create function pg_temp.en_sesion(k text, s text, p_totp_hace integer default 0) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object(
       'sub', current_setting('t.' || k), 'role', 'authenticated', 'aal', 'aal2',
       'session_id', current_setting('t.' || s),
       'amr', json_build_array(
         json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 3600),
         json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - p_totp_hace))
     )::text, true) $$;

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
insert into public.empresas (id, nombre) values (pg_temp.id('e1'), 'Prueba sesión única');

select pg_temp.guardar('super', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('super'), 'super.sesion@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'admin')::jsonb, '{"nombre":"Sara"}');
insert into public.plataforma_admins (user_id) values (pg_temp.id('super'));

-- Dos aparatos: computador (pc) y celular (cel).
select pg_temp.guardar('pc', gen_random_uuid());
select pg_temp.guardar('cel', gen_random_uuid());

-- ════════════════════════════════════════════════════════════════════════════
-- 1. Sin tomar la sesión, el panel no responde
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.en_sesion('super', 'pc');
set local role authenticated;
select pg_temp.afirmar(not public.plataforma_sesion_vigente(), 'antes de tomarla, la sesión no es la del panel');
select pg_temp.falla($q$ select * from public.plataforma_resumen_empresas() $q$,
  'SESION_REEMPLAZADA', 'sin tomar la sesión el panel no responde');

-- ════════════════════════════════════════════════════════════════════════════
-- 2. El computador entra: toma el panel
-- ════════════════════════════════════════════════════════════════════════════
select public.plataforma_tomar_sesion();
select pg_temp.afirmar(public.plataforma_sesion_vigente(), 'el computador tiene el panel');
select count(*) from public.plataforma_resumen_empresas();
select public.plataforma_iniciar_sudo();
-- Tomarla otra vez (recargar la página) no cambia nada ni pide código nuevo.
select pg_temp.en_sesion('super', 'pc', 3600);
select public.plataforma_tomar_sesion();
reset role;
select pg_temp.afirmar(
  (select sudo_hasta > now() from public.plataforma_admins where user_id = pg_temp.id('super')),
  'recargar en el mismo aparato conserva el modo sudo');
select pg_temp.afirmar(
  not exists (select 1 from public.plataforma_auditoria where actor_id = pg_temp.id('super') and accion = 'sesion_reemplazada'),
  'la primera vez no se registra como reemplazo');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. El celular entra con un código recién confirmado: se queda con el panel
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.en_sesion('super', 'cel', 30);
set local role authenticated;
select public.plataforma_tomar_sesion();
select pg_temp.afirmar(public.plataforma_sesion_vigente(), 'el celular tiene el panel');
select count(*) from public.plataforma_resumen_empresas();
reset role;
select pg_temp.afirmar(
  (select sudo_hasta is null from public.plataforma_admins where user_id = pg_temp.id('super')),
  'el modo sudo del computador no pasa al celular');
select pg_temp.afirmar(
  exists (select 1 from public.plataforma_auditoria where actor_id = pg_temp.id('super') and accion = 'sesion_reemplazada'),
  'el cambio de aparato queda en la auditoría');

-- El computador ya no puede usar el panel.
select pg_temp.en_sesion('super', 'pc');
set local role authenticated;
select pg_temp.afirmar(not public.plataforma_sesion_vigente(), 'el computador ve que perdió el panel');
select pg_temp.falla($q$ select * from public.plataforma_resumen_empresas() $q$,
  'SESION_REEMPLAZADA', 'el computador ya no lee el panel');
select pg_temp.falla($q$ select public.plataforma_iniciar_sudo() $q$,
  'SESION_REEMPLAZADA', 'el computador ya no abre el modo sudo');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Recuperar el panel con un código viejo no se puede
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.en_sesion('super', 'pc', 3600);
set local role authenticated;
select pg_temp.falla($q$ select public.plataforma_tomar_sesion() $q$,
  'CODIGO_REQUERIDO', 'con un código de hace una hora no se le quita el panel al celular');
reset role;
select pg_temp.afirmar(
  (select sesion_activa = pg_temp.id('cel') from public.plataforma_admins where user_id = pg_temp.id('super')),
  'el panel sigue en el celular');

-- Si el computador cierra sesión, no toca la del celular.
select pg_temp.en_sesion('super', 'cel', 30);
set local role authenticated;
select public.plataforma_iniciar_sudo();
reset role;
select pg_temp.en_sesion('super', 'pc');
set local role authenticated;
select public.plataforma_terminar_sudo();
reset role;
select pg_temp.afirmar(
  (select sesion_activa = pg_temp.id('cel') and sudo_hasta > now()
   from public.plataforma_admins where user_id = pg_temp.id('super')),
  'cerrar la sesión vieja no le quita el panel ni el sudo al celular');

-- ════════════════════════════════════════════════════════════════════════════
-- 5. Cerrar sesión en el aparato activo suelta el panel
-- ════════════════════════════════════════════════════════════════════════════
select pg_temp.en_sesion('super', 'cel', 30);
set local role authenticated;
select public.plataforma_terminar_sudo();
select pg_temp.afirmar(not public.plataforma_sesion_vigente(), 'al cerrar sesión el celular suelta el panel');
reset role;
select pg_temp.afirmar(
  (select sesion_activa is null and sudo_hasta is null from public.plataforma_admins where user_id = pg_temp.id('super')),
  'queda libre: el próximo que entre lo toma sin pedir código extra');

-- Un usuario normal no puede tomar el panel.
select pg_temp.guardar('vendedor', gen_random_uuid());
insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
  (pg_temp.id('vendedor'), 'vendedor.sesion@test.local', 'authenticated', 'authenticated',
   json_build_object('empresa_id', pg_temp.id('e1'), 'rol', 'vendedor')::jsonb, '{"nombre":"Vera"}');
select pg_temp.en_sesion('vendedor', 'pc');
set local role authenticated;
select pg_temp.falla($q$ select public.plataforma_tomar_sesion() $q$,
  'administradores de la plataforma', 'un usuario normal no toma el panel');
select pg_temp.afirmar(not public.plataforma_sesion_vigente(), 'para un usuario normal no hay sesión de panel');
reset role;

-- ════════════════════════════════════════════════════════════════════════════
-- 6. «Ver como» solo vale para la sesión activa
-- ════════════════════════════════════════════════════════════════════════════
-- Va al final: una transacción de solo lectura (como un GET de PostgREST) no vuelve atrás.
update public.plataforma_admins set empresa_vista = pg_temp.id('e1'), sesion_activa = pg_temp.id('cel')
where user_id = pg_temp.id('super');
set local transaction_read_only = on;
select pg_temp.en_sesion('super', 'cel', 30);
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() = pg_temp.id('e1'), 'el celular ve la vidriería elegida');
select pg_temp.afirmar(public.get_user_rol() = 'admin', 'el celular la ve como admin');
select pg_temp.afirmar((select count(*) >= 0 from public.auditoria_vidrieria_buscar()), 'el celular lee la auditoría de la vidriería');
reset role;
select pg_temp.en_sesion('super', 'pc');
set local role authenticated;
select pg_temp.afirmar(public.current_empresa_id() is null, 'el computador ya no ve la vidriería');
select pg_temp.afirmar(public.get_user_rol() is null, 'el computador ya no tiene rol en ella');
reset role;

\echo 'OK: todas las pruebas de sesión única del panel pasaron'
rollback;
