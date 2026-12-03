# Cuentas, usuarios y panel de la plataforma

No hay registro público: las vidrierías y su primer admin los dan de alta los dueños del
sistema. Después, el admin de cada vidriería maneja a su gente desde la app.

## Quién hace qué

| Tarea | Quién | Dónde |
|---|---|---|
| Dar de alta una vidriería y su primer admin | Dueños del sistema | `scripts/alta-vidrieria.mjs empresa ...` |
| Crear vendedores, bodega u otros admin | Admin de la vidriería | **Configuración → Usuarios del sistema** |
| Cambiar rol, desactivar o restablecer contraseña | Admin de la vidriería | Mismo lugar, menú `⋯` de cada fila |
| Cambiar su propia contraseña | Cualquiera | Menú del avatar (arriba a la derecha) |
| Olvidó la contraseña | Cualquiera | «¿La olvidaste?» en el login (correo con enlace) |
| Ver cifras y todas las vidrierías, suspenderlas | Superadmin | **Panel superadmin** (`/plataforma`) |
| Ver los datos de una vidriería (solo lectura) | Superadmin | Panel → Vidrierías → «Ver sus datos» |

## Contraseñas temporales

Toda cuenta nueva (script o admin) y toda contraseña restablecida por el admin queda con
una contraseña temporal y `usuarios.debe_cambiar_password = true`. La app no deja hacer
nada hasta elegir una propia (`/cambiar-password`). La temporal se muestra una sola vez,
con un botón para copiar el mensaje y mandarlo por WhatsApp.

Restablecer desde el admin no depende del correo: sirve aunque el correo no llegue.

## Desactivar

- **Un usuario** (admin de la vidriería): `usuarios.activo = false` y además se le bloquea
  el ingreso en Auth (`ban_duration`), así que no puede volver a entrar. Lo que registró
  se conserva. El admin no puede desactivarse ni cambiarse el rol a sí mismo.
- **Una vidriería** (panel de la plataforma): `empresas.activa = false`. Sus usuarios ven
  «La vidriería está suspendida» y el RLS no les devuelve nada.

## Superadmin y «ver como»

El superadmin es una **cuenta aparte, sin vidriería**, registrada en `plataforma_admins`.
Entra por el mismo login y va directo a su panel (layout propio, menú oscuro): **Resumen**
(cifras de 30 días, actividad diaria, vidrierías sin uso) y **Vidrierías** (tabla, usuarios
de cada una, suspender/reactivar).

«Ver sus datos» abre la app normal con los datos de esa vidriería y una franja arriba
(«Viendo X · Solo lectura» y «Volver al panel»). Es **solo lectura y lo garantiza la base**:
PostgREST corre las lecturas en transacciones READ ONLY y las escrituras no; mientras el
superadmin está viendo, `current_empresa_id()` y `get_user_rol()` solo devuelven la vidriería
(y rol admin) en transacciones de solo lectura. Cualquier escritura ve «sin empresa» y falla.
La app además corta las escrituras antes de enviarlas para mostrar un aviso claro
(`src/lib/supabase.ts`).

Si en el futuro se agrega una función de **lectura** que la app llame por `supabase.rpc`,
debe declararse `stable` (si queda `volatile`, el superadmin no verá su resultado). Si la
llama el front, sumarla también a `RPC_PERMITIDAS` en `src/lib/supabase.ts`.

## Piezas

| Pieza | Archivo |
|---|---|
| Migración (columna, admins de plataforma, funciones del panel, trigger de alta) | `supabase/migrations/20261203120000_cuentas_y_plataforma.sql` |
| Migración «ver como» solo lectura | `supabase/migrations/20261203130000_plataforma_ver_como.sql` |
| Edge Function que crea y administra usuarios (usa la service_role key) | `supabase/functions/usuarios-empresa/index.ts` |
| Pantallas de login, recuperar, restablecer y cambio obligatorio | `src/pages/auth/` |
| Tarjeta de usuarios | `src/pages/configuracion/UsuariosCard.tsx` |
| Panel superadmin | `src/pages/plataforma/` (layout, Resumen, Vidrierías) |
| Franja de «ver como» | `src/components/layout/VistaPlataformaBanner.tsx` |

## Puesta en producción (una sola vez)

1. **Migración**: sale sola con el deploy al mergear a `main`.
2. **Edge Function**: el deploy no la publica (necesitaría un access token de cuenta, que
   el workflow evita a propósito). Publicarla a mano, y otra vez cada vez que cambie:
   ```powershell
   npx supabase login
   npx supabase functions deploy usuarios-empresa --project-ref ulzvkhedqadzdfuaxeea
   ```
   No necesita secretos: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase.
3. **Cuentas de superadmin**: crear una cuenta por persona **sin vidriería** en
   Authentication → Users → Add user (correo y contraseña, «Auto Confirm User»). Luego, en
   el SQL Editor (los correos no van en el repo porque es público):
   ```sql
   insert into public.plataforma_admins (user_id)
   select id from auth.users where email in ('correo1@...', 'correo2@...');
   ```
   Al entrar con esa cuenta se abre el panel superadmin.
4. **URLs de redirección** (Authentication → URL Configuration → Redirect URLs): agregar
   `https://vidriosystem.co/**` y `https://www.vidriosystem.co/**`. Sin esto el enlace del
   correo de recuperación vuelve a la raíz y no a `/restablecer`.
5. **Correo (SMTP propio)**: el servicio de correo que trae Supabase envía como máximo
   2 correos por hora y es solo para pruebas
   ([docs](https://supabase.com/docs/guides/auth/auth-smtp)). Con SMTP propio el límite
   arranca en 30 por hora y se sube en Authentication → Rate Limits. Opción revisada el
   2026-12-03: **Resend**, plan gratis de 3.000 correos al mes, máximo 100 por día y 3
   dominios verificados ([precios](https://resend.com/pricing)). Pasos:
   - Crear la cuenta en Resend, verificar el dominio `vidriosystem.co` (registros DNS en
     Cloudflare) y sacar una API key.
   - En Supabase → Authentication → Emails → SMTP Settings: host `smtp.resend.com`,
     puerto `465`, usuario `resend`, contraseña = la API key, remitente
     `no-responder@vidriosystem.co`, nombre `VidrioSystem`.
   - Desactivar el seguimiento de enlaces en Resend: Supabase advierte que altera los
     enlaces de los correos.
   - Opcional: traducir la plantilla «Reset Password» al español en Authentication → Emails.

## En local

- `npx supabase db reset` crea `superadmin@vidriosystem.local` (clave en `supabase/seed.sql`) y una
  segunda vidriería de demo, «Vidrieria El Cristal (demo)», para probar el panel y «ver como».
- Los correos no salen: se ven en Mailpit, `http://127.0.0.1:54324`.
- La Edge Function corre con `npx supabase functions serve` (en otra terminal).
