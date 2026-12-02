# Publicar el frontend en Cloudflare Workers

El frontend salía por GitHub Pages. Desde el 2026-12-01 sale de Cloudflare Workers (Static Assets) porque:

- GitHub Pages **no permite** usarse para un SaaS comercial ([límites de Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
- En el plan gratis de GitHub, Pages no funciona con repos privados.
- En Workers los archivos estáticos se sirven **gratis y sin límite de tráfico**
  ([facturación de Static Assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)).
- `vidriosystem.co` ya tiene su DNS en Cloudflare.

La base de datos no cambia (Supabase Cloud) y las migraciones siguen corriendo en GitHub Actions
antes de publicar el front (job `migrations` de `deploy.yml`).

## Cómo funciona

- `wrangler.jsonc`: publica `dist/` con `not_found_handling: single-page-application`, así que
  `/login`, `/dashboard/...` y cualquier ruta que no sea un archivo devuelve `index.html`.
- `deploy.yml`, job `cloudflare`: después de `build`, publica el mismo `dist/` con
  `cloudflare/wrangler-action@v4`. Solo corre si existe la variable del repo `CLOUDFLARE_ACCOUNT_ID`.
- Durante la transición se publica en los dos lados (Pages y Workers). El dominio sigue en Pages
  hasta el paso 4.

## Pasos

### 1. Token y cuenta (una sola vez, lo hace una persona, no Claude)

1. Cloudflare → arriba a la derecha, perfil → **API Tokens** → **Create Token**.
2. Plantilla **Edit Cloudflare Workers**. En recursos, solo la cuenta de Sergio y la zona
   `vidriosystem.co`.
3. Copiar el token (se ve una sola vez).
4. GitHub → repo → Settings → Secrets and variables → Actions:
   - **Secrets** → New repository secret → `CLOUDFLARE_API_TOKEN` = el token.
   - **Variables** → New repository variable → `CLOUDFLARE_ACCOUNT_ID` = el ID de la cuenta
     (está en la URL del dashboard: `dash.cloudflare.com/<ID>/...`). No es secreto.

### 2. Primera publicación

Con el siguiente push a `main`, el job `cloudflare` publica el Worker `vidriosystem` en
`https://vidriosystem.<subdominio>.workers.dev`. El enlace sale en el log del job y en
Cloudflare → Workers & Pages.

### 3. Probar en workers.dev

Abrir la URL de workers.dev y comprobar: carga, login, recargar en una ruta interna (por ejemplo
`/dashboard`), crear y ver una cotización. La app no usa enlaces de redirección de Supabase
(confirmación por correo, OAuth, recuperar clave), así que no hay que registrar el dominio nuevo en
Supabase; esta prueba lo confirma.

### 4. Pasar el dominio al Worker (único paso que nota el cliente)

1. En Cloudflare → `vidriosystem.co` → DNS → Records, **exportar** los registros (botón Export) por si
   hay que volver.
2. Borrar los 4 registros **A** de `vidriosystem.co` (`185.199.108-111.153`) y el **CNAME** de
   `www` (`sergiomaje.github.io`). Un Custom Domain no se puede crear sobre un nombre con CNAME
   ([Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)).
3. Descomentar `routes` en `wrangler.jsonc` (PR a `main`). Al publicar, Cloudflare crea los
   registros y el certificado.
4. Abrir `https://vidriosystem.co` y `https://www.vidriosystem.co` y repetir las pruebas del paso 3.

**Volver atrás:** en Workers & Pages → `vidriosystem` → Settings → Domains, quitar los dominios, e
importar el archivo exportado en el punto 1 (o crear a mano los 4 A y el CNAME). Pages sigue
publicando mientras no se apague, así que el sitio vuelve tal cual.

### 5. Apagar GitHub Pages y poner el repo privado (hecho el 2026-12-01)

1. Quitar de `deploy.yml` el `cp ... 404.html`, `upload-pages-artifact` y el job `deploy`, y los
   permisos `pages`/`id-token` (PR a `main`).
2. GitHub → Settings → Pages → desactivar.
3. GitHub → Settings → General → Change visibility → Private. Actions sigue funcionando en el plan
   gratis (2.000 minutos al mes).
