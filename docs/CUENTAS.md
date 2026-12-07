# Cuentas, usuarios y panel de la plataforma

No hay registro público: las vidrierías y su dueño los dan de alta los dueños del
sistema. Después, el dueño y los admin de cada vidriería manejan a su gente desde la app.

## Roles de una vidriería

| Rol | Ve y hace | Maneja usuarios |
|---|---|---|
| **Dueño** (`dueno`) | Todo, incluida la Auditoría | Todos, incluidos los admin y otros dueños |
| **Administrador** (`admin`) | Todo menos la Auditoría | Solo vendedores y bodega |
| **Vendedor** (`vendedor`) | Cotizaciones, clientes, caja y productos | No |
| **Bodega** (`bodega`) | Inventario, productos y producción, sin plata | No |

Qué sección ve cada rol está en `src/lib/permisos.ts`. En la base, `get_user_rol()` devuelve
`admin` para el dueño (todas las reglas de admin le valen) y `es_dueno()` marca lo exclusivo.
Un admin no puede cambiar, desactivar, restablecer ni borrar a un admin o dueño, ni dar esos
roles: lo impiden la Edge Function y un disparador en `usuarios`
(`20261207120100_rol_dueno.sql`). Así nadie le quita el acceso al dueño.

La **Auditoría** (Configuración → Auditoría) es solo del dueño: es como vigila a todos,
también a los admin (`20261207120200_auditoria_solo_dueno.sql`). El superadmin la sigue
viendo en «ver como». Una vidriería sin dueño la sigue llenando; se ve al asignarle uno.

## Quién hace qué

| Tarea | Quién | Dónde |
|---|---|---|
| Dar de alta una vidriería y su dueño | Dueños del sistema | `scripts/alta-vidrieria.mjs empresa ...` |
| Pasar a dueño una cuenta que ya existe | Dueños del sistema | `scripts/alta-vidrieria.mjs rol <email> dueno` |
| Crear vendedores y bodega | Dueño o admin de la vidriería | **Configuración → Usuarios del sistema** |
| Crear, cambiar o quitar admin y dueños | Solo el dueño | Mismo lugar |
| Cambiar rol, desactivar o restablecer contraseña | Dueño o admin (admin solo a vendedores y bodega) | Mismo lugar, menú `⋯` de cada fila |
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

## Cambiar la contraseña

| Desde | Pide | Después |
|---|---|---|
| Menú de la cuenta (app y panel) | La contraseña **actual** y un **código de 6 dígitos** que llega al correo | Cierra las otras sesiones y llega un correo de aviso |
| Primer ingreso | La **temporal** que dio el admin | Igual |
| Enlace de «olvidé mi contraseña» | Nada más (el enlace del correo ya lo prueba) | Igual |

- Reglas: mínimo 8 caracteres con letras y números (las exige Supabase Auth); la app además
  pide que no contenga el correo y sea distinta de la actual, y muestra la fortaleza.
- El cambio de un superadmin queda en la Auditoría (trigger en `auth.users`).
- Código del correo: lo envía Supabase Auth (`supabase.auth.reauthenticate()`, plantilla
  `supabase/templates/codigo_password.html`) y lo comprueba `verificar_codigo_password()` en la
  base: vale 15 minutos y admite 5 intentos por código. Auth solo lo exige por su cuenta si la
  sesión tiene más de 24 h (`secure_password_change`), por eso lo comprueba también la base.
  Límite: quien tenga la sesión abierta **y** la contraseña actual podría saltarse el código
  llamando a la API de Auth directamente (sin la app); la pantalla y la base no lo pueden impedir.
  Se puede pedir otro código cada 60 s (lo limita Auth).
- También llega correo al vincular o quitar la app de 2FA.
- Local: `supabase/config.toml` (`[auth.email] require_current_password`, `password_requirements`,
  `[auth.email.notification.*]`) y plantillas en `supabase/templates/aviso_*.html`; se ven en
  Mailpit (http://127.0.0.1:54324). **Producción (a mano, una vez):** Authentication → Sign In /
  Providers → Email: «Require current password when updating», mínimo 8 y «Letters and digits»;
  Authentication → Emails → Security notifications: activar «Password changed», «MFA factor
  enrolled» y «MFA factor unenrolled» y pegar las plantillas de `supabase/templates/`;
  Authentication → Sign In / Providers → Email: activar «Secure password change»;
  Authentication → Emails → Templates → «Reauthentication»: asunto «Tu código de VidrioSystem
  para cambiar la contraseña» y el HTML de `supabase/templates/codigo_password.html`.
  **El código necesita el SMTP propio (Resend)**: sin él el correo no llega a los usuarios y
  nadie podrá cambiar la contraseña desde el menú (sí con «olvidé mi contraseña»).

## Superadmin

El superadmin es una **cuenta aparte, sin vidriería**, registrada en `plataforma_admins`.
Pueden ser varias (una por persona: así la auditoría dice quién hizo qué). Entra por el
mismo login y va a su panel: Resumen, Vidrierías (ficha de cada una con actividad,
usuarios, plan y pagos, historial y accesos), Cobros, Usuarios, Auditoría y Seguridad.
Ctrl+K busca cualquier vidriería o usuario.

### Seguridad (la exige la base, no la pantalla)

| Qué | Pide |
|---|---|
| Entrar al panel | Contraseña + código de la app de 2FA (TOTP: Google/Microsoft Authenticator, Authy…). La primera vez muestra el QR para vincularla |
| Ver los datos de una vidriería, cambiar plan, registrar pagos | **Modo sudo** (como GitHub): código de 2FA si pasaron 2 horas sin acciones delicadas; cada una reinicia el contador |
| Suspender o reactivar | **Siempre un código nuevo** (de los últimos 2 minutos), además de motivo, nota y escribir el nombre |
| Panel abierto sin uso | Se cierra la sesión a los 30 minutos |

- El 2FA lo verifica Supabase Auth y queda en el JWT (`aal`, `amr`); las funciones
  `plataforma_*` lo leen y rechazan la acción si falta (`MFA_REQUERIDO`, `SUDO_REQUERIDO`,
  `CODIGO_REQUERIDO`). Saltarse la pantalla o llamar la API a mano no sirve.
- **Auditoría** (`plataforma_auditoria`): la llenan triggers, con autor, fecha e IP. Registra
  suspensiones, reactivaciones, planes, pagos, notas, cada apertura del modo sudo y **cada
  vez que alguien entra a ver los datos de una vidriería**. Nadie la edita ni la borra por la API.
- El 2FA por app (TOTP) es gratis en todos los planes de Supabase y viene activo en
  producción ([docs](https://supabase.com/docs/guides/auth/auth-mfa/totp),
  [precios](https://supabase.com/pricing)). En local se activa en `supabase/config.toml`.

### Crear, quitar y recuperar superadmins (solo desde Supabase, a propósito)

No hay botón en la app: nadie con una sesión robada puede darse permisos.

```sql
-- Crear: primero Authentication → Users → Add user (correo, contraseña, Auto Confirm).
insert into public.plataforma_admins (user_id)
select id from auth.users where email = 'correo@...';

-- Quitar el acceso al panel (la cuenta sigue existiendo):
delete from public.plataforma_admins
where user_id = (select id from auth.users where email = 'correo@...');

-- Perdió el celular: se le borra la app vinculada y al entrar le sale un QR nuevo.
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'correo@...');
```

### «Ver como» (solo lectura)

«Ver sus datos» abre la app normal con los datos de esa vidriería y una franja arriba
(«Viendo X · Solo lectura» y «Volver al panel»). **Lo garantiza la base**: PostgREST corre
las lecturas en transacciones READ ONLY y las escrituras no; mientras el superadmin está
viendo, `current_empresa_id()` y `get_user_rol()` solo devuelven la vidriería (y rol admin)
en transacciones de solo lectura y con sesión aal2. Cualquier escritura ve «sin empresa» y
falla. La app además corta las escrituras antes de enviarlas (`src/lib/supabase.ts`).

Si en el futuro se agrega una función de **lectura** que la app llame por `supabase.rpc`,
debe declararse `stable` (si queda `volatile`, el superadmin no verá su resultado). Si la
llama el front, sumarla también a `RPC_PERMITIDAS` en `src/lib/supabase.ts`.

## Piezas

| Pieza | Archivo |
|---|---|
| Migración (columna, admins de plataforma, funciones del panel, trigger de alta) | `supabase/migrations/20261203120000_cuentas_y_plataforma.sql` |
| Migración «ver como» solo lectura | `supabase/migrations/20261203130000_plataforma_ver_como.sql` |
| Migración 2FA, modo sudo, suspensión, plan y pagos | `supabase/migrations/20261203140000_plataforma_sudo_y_cobro.sql` |
| Migración auditoría y lecturas de Cobros/Usuarios | `supabase/migrations/20261203150000_plataforma_auditoria.sql` |
| Edge Function que crea y administra usuarios (usa la service_role key) | `supabase/functions/usuarios-empresa/index.ts` |
| Pantallas de login, recuperar, restablecer y cambio obligatorio | `src/pages/auth/` |
| Tarjeta de usuarios | `src/pages/configuracion/UsuariosCard.tsx` |
| Panel superadmin | `src/pages/plataforma/` (2FA, modo sudo, páginas, gráfico estilo YouTube Studio) |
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
