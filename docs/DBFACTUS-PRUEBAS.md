# DB Factus: pruebas del sandbox (11-dic-2026)

Pruebas de la API v1 de DB Factus hechas desde VidrioSystem con la llave sandbox de Roman.
Emanuel (DB Factus) pidió por WhatsApp que tratáramos de romperla y le informáramos los
errores. Todo fue en el sandbox, **una petición a la vez y con 3,5 s de pausa**: nada de
pruebas de carga.

- **Casos funcionales:** 25. Factura, notas crédito y débito, documento soporte, nota de
  ajuste, consultas y archivos. Todos se comportan como dice la documentación.
- **Casos de robustez:** 42. Datos mal formados o en el límite, protocolo y reglas de negocio.

## Para informar a DB Factus

### Graves

| # | Qué se mandó | Qué pasó | Qué debería pasar |
|---|---|---|---|
| 1 | `POST /facturas` con un monto de `1000000000000000.00` | **HTTP 200 con una página HTML de PHP**: `Fatal error: Uncaught PDOException: SQLSTATE[22003]: Numeric value out of range…`. Además **se consumió el número SETP990002028**: no aparece en `GET /documentos` (la lista salta de 027 a 029) | `422 datos_invalidos` en JSON con un tope de monto. El 200 hace creer al integrador que salió bien, y el error deja ver detalles internos (PDO, SQLSTATE y probablemente rutas). |
| 2 | Nota crédito por **$1.190.000** sobre una factura de **$160.650** | **201 aprobada** (NC1006) | `422`: una nota crédito no debería superar el saldo de la factura que referencia. DB Factus tiene la factura y puede validarlo. |
| 3 | Segunda **anulación total** (concepto 2) de una factura ya anulada con NC1003 | **201 aprobada** (NC1007) | `422` o al menos una advertencia: la factura ya quedó en cero. |
| 4 | Nota débito cuya `billing_reference` es **una nota crédito**, no una factura | **201 aprobada** (ND1004) | `422`: la nota débito solo referencia facturas. |

En el ambiente de habilitación la DIAN no rechaza los casos 2, 3 y 4. Hay que confirmar si en
producción sí los rechaza. Mientras tanto, DB Factus es quien puede validarlos, porque tiene
los documentos.

### Medios

| # | Qué se mandó | Qué pasó | Sugerencia |
|---|---|---|---|
| 5 | Texto con emoji (🏗️) y caracteres de control (`\u0000`, `\u0007`) en `notes` | `422 datos_invalidos` con mensaje **«Server Error»** | Un mensaje que diga qué campo y qué carácter falla, o limpiar los caracteres de control y aceptar los emoji. |
| 6 | Montos con 3 decimales (`"100000.005"`) | **201 aprobada** y el QR dice `ValFac: 100000.005` | Rechazar más de 2 decimales o redondear antes de firmar: el QR de la DIAN usa 2. |
| 7 | Montos como número (`10000`) en vez de texto | 201 aprobada y el QR dice `ValFac: 10000` (sin decimales) | Normalizar a 2 decimales o rechazar, como dice la documentación («texto con dos decimales»). |
| 8 | Línea con `invoiced_quantity: 3`, `price_amount: 50000` y `line_extension_amount: 100000` | 201 aprobada (3 × 50.000 ≠ 100.000) | Validar cantidad × precio − descuentos = valor de la línea. |
| 9 | En sandbox, `prefix: "ABCDEF"` (6 letras) y `number: -5` | 201 aprobadas: el sandbox ignora la numeración | Validar el formato igual que en producción (`422 numeracion_invalida`), para que el integrador vea el error antes de salir en vivo. |
| 10 | En sandbox, cada intento con `datos_invalidos` (sin llegar a la DIAN) **consume un número** (SETP990002013, 014, 029…) | Quedan huecos en la numeración del sandbox | En producción la numeración es del integrador, así que solo afecta al sandbox. Igual conviene no asignar número hasta pasar la validación. |
| 11 | `GET /documentos?desde=2026-12-31&hasta=2026-12-01` y `?desde=hoy&hasta=mañana` | 200 (parece ignorar el filtro) | `422` con fechas inválidas o al revés. |
| 12 | `GET /documentos/SETP990002011%00` | `400` de **nginx en HTML**, no JSON | Menor: el resto de errores son JSON. |
| 13 | Respuesta 422 de totales que no cuadran (payable con $1.000 de más) | El QR del rechazo dice `ValOtroIm: 1000`: la diferencia aparece como «otros impuestos» | Revisar el cálculo de ValOtroIm. |

### Menores o para la documentación

- **Sin llave, toda ruta responde 401**, incluso una ruta inexistente o un GET a `/facturas`.
  Con llave sí responden bien el 404 y el 405. No es un error, pero la documentación podría
  decirlo.
- La API acepta `bearer` en minúsculas, un espacio al final de la llave y peticiones sin
  `Content-Type`. Está bien y es tolerante, pero no está documentado.
- `GET /documentos/setp990002011` (en minúsculas) encuentra el documento. Bien, pero no está
  documentado.
- **La DIAN casi siempre manda la notificación `RUT01`** dentro de `dian.errores` aunque
  apruebe. La documentación ya lo advierte; convendría separar `notificaciones` de `errores`.
- **PDF del sandbox:**
  - El emisor dice «No Responsable de IVA» pero cobra IVA.
  - El pie dice «Software :» con el valor vacío.
  - En la línea, la columna «%» sale en 0,00 con IVA del 19 %.
- **La documentación no trae el id de la unidad de medida para el m²** (solo 70, unidad).
  Para vidrierías es clave.

### Lo que funcionó bien

- Las validaciones con mensaje claro: cliente sin datos, DV de NIT erróneo, correo inválido,
  hora y fecha imposibles, municipio y `tax_id` inexistentes, tipo de documento que no
  corresponde a la ruta, JSON roto, cuerpo de más de 1 MB (`413`), método equivocado (`405`) y
  llave alterada (`401`).
- Los rechazos de la DIAN llegan con la regla (FAU14, FAS07, FEC001, CBG04, CBG06, VLR01,
  FAW01…).
- El HTML y las comillas en nombres y notas salen como texto en el PDF, sin inyección.
- Los archivos (PDF, XML y AttachedDocument) llegan con el `Content-Disposition` que promete la
  documentación. Un documento rechazado responde `409 no_aprobado`.
- La consulta de un documento de otra cuenta responde `404 no_encontrado`.
- Tiempos: la DIAN aprueba en 3–5 s; las validaciones locales tardan menos de 1 s.

## Qué hace VidrioSystem con esto

Nuestra integración (`supabase/functions/facturacion`) ya se protege de lo que la API no
valida:

- Los montos siempre se mandan como texto con 2 decimales y cada línea se redondea antes de
  sumar (casos 6 y 7).
- Si el precio no se divide exacto por la cantidad, la línea va como 1 unidad del conjunto, así
  que cantidad × precio = valor de la línea (caso 8).
- Solo se puede anular con nota crédito una factura **aprobada y no anulada**, y por su total
  exacto (casos 2 y 3). Las notas débito todavía no se emiten desde la app (caso 4).
- Si el total no cuadra con la cotización por más de $1, no se envía.
- La notificación RUT01 no se muestra como error.
