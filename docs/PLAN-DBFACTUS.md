# Plan de integración con DB Factus

Cómo conectar VidrioSystem con la API de **DB Factus** para emitir factura electrónica, notas y
documento soporte. Sigue a `docs/FACTURACION-ELECTRONICA.md` (la guía general de Sergio) y lo
aterriza en un proveedor concreto y en nuestro código.

> Fuente: «DB Factus API v1 — Documentación para integradores», 10-dic-2026 (PDF de 30 páginas).
> Los puntos ⚠️ dependen del contador o de una respuesta de DB Factus: no se construyen hasta
> tenerla.

---

## Estado (11-dic-2026)

Primera versión funcionando en local contra el sandbox, en la rama `feat/facturacion-dbfactus`.
Resultados de las pruebas contra la API: `docs/DBFACTUS-PRUEBAS.md`.

**Acordado con Emanuel (DB Factus), 11-dic-2026**
- Licencia de reventa: 5.000 folios por $400.000 ($80 por folio). Los folios se reparten y se
  negocian con cada vidriería.
- Cada vidriería factura como emisora con su propio NIT. Los folios salen de nuestro paquete.
- Vigencia de los folios: un año, que se puede extender hasta 18 meses.
- El POS se habilita en producción; el sandbox de la DIAN no lo permite probar.
- Lo que falta por confirmar va en `docs/DBFACTUS-REUNION.md` (reunión del 12-dic).

**Hecho**
- `fe_config` y `fe_documentos` (migración `20261211154942`): llave en Vault, numeración con
  candado, una factura viva por cotización, RLS. Pruebas en `supabase/tests/facturacion_electronica.sql`.
- Edge Function `facturacion`: probar la llave (superadmin), emitir factura, anular con nota
  crédito total, verificar documentos en duda y descargar PDF, XML y AttachedDocument.
- `armar.ts` con el cuadre por línea (FAU14), el DV del NIT y el consumidor final (11 pruebas).
- Panel de la vidriería en el detalle de la cotización; sección «Facturación electrónica» en la
  ficha de la vidriería del superadmin.
- Auditoría de la vidriería: emisión, rechazo, anulación y cambios de configuración.

**Falta antes de producción**
1. Habilitación de cada vidriería ante la DIAN, con su resolución y su cuenta de DB Factus:
   definir quién hace el trámite y cuánto cuesta.
2. Datos fiscales en la ficha del cliente: persona, tipo de documento, régimen, municipio y
   correo. Hoy se deducen.
3. ⚠️ IVA y régimen de cada vidriería. Hoy se asume 19 % y que los precios no lo incluyen.
4. ⚠️ Retenciones (retefuente, reteIVA, reteICA).
5. El código de la unidad m² (DB Factus no lo documenta).
6. Envío de la factura al cliente por correo (PDF y XML en un .zip).
7. Copias propias del PDF y el XML en Storage.

**Falta para el día a día**
8. ⚠️ Notas crédito parciales (devoluciones, descuentos después de facturar).
9. ⚠️ Anticipos y abonos: cuándo se factura.
10. Tarea programada que resuelva solos los documentos «en verificación». En el sandbox no se
    pueden confirmar por número, porque DB Factus pone el suyo; en producción sí.
11. Avisos: paquete por acabarse (402) y rechazos seguidos.
12. Qué hacer si la DIAN o DB Factus no responden (contingencia).
13. Eventos de la DIAN (acuse y aceptación), para usar la factura como título valor.
14. Unir «Anular cotización» con la nota crédito.
15. Despliegue en producción: función, migración y llave real (la carga Roman).
16. ⚠️ Ventas que no llevan factura electrónica. Según guías de 2026 (falta confirmarlo con el
    contador), cada venta necesita factura electrónica o documento equivalente POS electrónico,
    y los dos se reportan a la DIAN. DB Factus no ofrece POS. Hay que preguntarle a DB Factus el
    precio para unos 4.500 documentos al mes (150 al día) y si tendrá POS electrónico; al
    contador, si aplica el tope de 5 UVT. También falta el botón de factura en las ventas de
    mostrador.

---

## 1. Qué es DB Factus y qué ofrece

**No es el mismo proveedor que «Factus»** (factus.com.co), que es el que evalúa la guía.
DB Factus es de Digital Brain Agency (NIT 1003951839-4, proyectos@digitalbrain.click) y usa
campos del estilo APIDIAN (`customer`, `invoice_lines`, `legal_monetary_totals`…).

| Tiene | No tiene (según el documento) |
|---|---|
| Factura electrónica de venta (`POST /facturas`) | **POS electrónico** (documento equivalente) |
| Nota crédito y nota débito | **Nómina electrónica** |
| Documento soporte y nota de ajuste | Eventos RADIAN y recepción de facturas de compra |
| Consulta, PDF, XML y AttachedDocument | Webhooks: la respuesta es síncrona |
| Sandbox con llave `dbf_test_…` | Envío de correos al comprador: lo hacemos nosotros |
| Solo cobra los aprobados; reenviar es seguro (`repetido: true`) | Creación de empresas por API: las configura DB Factus |

**Lo que condiciona el diseño:**

- **Una llave por empresa emisora.** La política prohíbe emitir con una llave documentos de
  otra empresa, así que cada vidriería tiene su cuenta y su llave.
- **Un documento a la vez por empresa** (`429 ocupado`) y hasta 90 s por envío.
- **El consecutivo lo llevamos nosotros.** Si la DIAN rechaza, el número queda libre y se
  reenvía con el mismo número.
- **Prohibidas las pruebas de carga y de seguridad** contra la API. Nuestras pruebas de estrés
  usan un simulador, nunca DB Factus.
- La llave **nunca va al navegador**.

---

## 2. Decisiones previas (antes de escribir código)

### 2.1 Para el contador ⚠️
Son los mismos puntos de la guía de Sergio, ahora con el alcance de DB Factus:

1. **Anticipos.** ¿Se factura cada anticipo o se factura todo al entregar? Define en qué
   momento aparece el botón «Facturar». **Propuesta para la fase 1:** facturar la cotización
   completa una sola vez, cuando quede pagada o entregada, y decidir los anticipos después.
2. **Venta de mostrador sin POS.** ¿Sirve emitir una factura electrónica a consumidor final
   (222222222222) en lugar del POS? Si no sirve, Caja → Vender queda fuera hasta tener POS.
3. **Instalación.** ¿Es una línea aparte con otra tarifa? ¿Necesita documento soporte para el
   instalador independiente?
4. **Crédito propio.** ¿Una factura a crédito (`payment_form_id: 2`) reemplaza la cuenta de
   cobro?

### 2.2 Para DB Factus
1. Precio por documento y paquetes. ¿Hay una **bolsa común** para varias vidrierías o un
   paquete por NIT? ¿Quién le paga a DB Factus: VidrioSystem o cada vidriería?
2. ¿Tendrán **POS electrónico** y **nómina**? ¿Cuándo?
3. ¿Cuál es el `unit_measure_id` del **metro cuadrado** (MTK)? El documento solo trae 70
   (unidad).
4. La **tabla completa de municipios** (DANE → id). La entregan a quien la pida.
5. ¿Quién hace la habilitación, el set de pruebas y el certificado de cada vidriería? ¿Cuánto
   tarda y cuánto cuesta?
6. ¿El **PDF** puede llevar el logo de la vidriería? ¿Hay una opción para no mostrar la marca
   DB Factus?
7. ¿Quién es el **proveedor tecnológico** que aparece registrado ante la DIAN?
8. ¿Hay un sandbox por NIT o solo la empresa de pruebas compartida?
9. ¿Un `502` o un `429` repetido cuentan como «uso que afecta la disponibilidad»? Esto es para
   saber cómo hacer los reintentos.

### 2.3 Entre Roman y Sergio
- ¿DB Factus es el proveedor definitivo o el primero de los tres a comparar? En cualquiera de
  los dos casos, se construye detrás de un **adaptador** (sección 4) para poder cambiar de
  proveedor.
- Plan comercial: ¿la facturación es un módulo pago de VidrioSystem?

---

## 3. Datos nuevos

### 3.1 Clientes (`clientes`)
Hoy solo tiene `tipo` (natural o empresa), `documento` (texto libre) y `ciudad` (texto). Faltan:

| Columna nueva | Valores | Campo DB Factus |
|---|---|---|
| `tipo_documento_id` | 1–12 (tabla de DB Factus: 3 CC, 6 NIT, 5 CE, 7 pasaporte…) | `type_document_identification_id` |
| `dv` | Se calcula a partir del NIT y no se escribe a mano | `dv` |
| `tipo_organizacion_id` | 1 jurídica · 2 natural (se deriva de `tipo`) | `type_organization_id` |
| `regimen_id` | 1 responsable de IVA · 2 no responsable | `type_regime_id` |
| `responsabilidad_id` | 117 R-99-PN por defecto · 7 · 9 · 14 · 112 | `type_liability_id` |
| `municipio_id` | Id de DB Factus (tabla `municipios`) | `municipality_id` |
| `matricula_mercantil` | Por defecto `0000000-00` | `merchant_registration` |

- El **correo** pasa a ser obligatorio para facturar, porque hay que entregarle los archivos.
- Sin cliente o sin datos → **consumidor final** (222222222222).
- El formulario pide estos campos solo cuando la vidriería tiene la facturación activa, para no
  estorbar a quien no factura.

### 3.2 Catálogo
- Tabla `municipios` (código DANE, nombre, departamento, id de DB Factus) con la lista que
  entreguen.
- `unidades_medida`: agregar `codigo_fe` (70 unidad, m² según la respuesta 2.2.3).

### 3.3 Configuración por vidriería: `facturacion_config`
Una fila por empresa. **Solo la ve y la edita el rol dueño.**

- `activa`, `ambiente` (`sandbox` o `produccion`).
- `llave_secret_id`: id del secreto en **Supabase Vault** (la extensión ya está instalada). La
  llave nunca queda en una columna legible.
- Facturas: `prefijo`, `resolucion`, `rango_desde`, `rango_hasta`, `vigencia_hasta`.
- Notas crédito y notas débito: `prefijo_nc`, `prefijo_nd`.
- Documento soporte: `prefijo_ds`, `resolucion_ds`, rango; y `prefijo_nds` con su resolución.
- `municipio_id` y datos fiscales del emisor, solo para mostrarlos (el emisor lo configura
  DB Factus).

### 3.4 Documentos emitidos: `fe_documentos`
Es el libro de todo lo que se manda a DB Factus. **Nunca se borra.**

| Columna | Para qué |
|---|---|
| `empresa_id`, `tipo` (`factura`, `nota_credito`, `nota_debito`, `documento_soporte`, `nota_ajuste`) | |
| `prefijo`, `consecutivo`, `numero` (prefijo + consecutivo) | Único por empresa, tipo y ambiente |
| `estado`: `reservado` → `enviando` → `aprobado` \| `rechazado` \| `incierto` | `incierto` = hubo un `502` o un corte |
| `cotizacion_id`, `venta_mostrador_id`, `referencia_id` (la factura que corrige una nota) | Origen |
| `concepto` (`discrepancyresponsecode`) y `motivo` | Notas |
| `cufe`, `qr`, `consulta_dian`, `fecha_dian`, `sandbox` | De la respuesta |
| `payload` y `respuesta` (jsonb), `errores_dian` (text[]), `intentos` | Soporte y auditoría |
| `pdf_path`, `xml_path`, `attached_path` | Copias guardadas en Storage |

**Numeración:** una función `fe_reservar_consecutivo(empresa, tipo)` con `for update` sobre
`facturacion_config`, que verifica el rango y la vigencia de la resolución.

- Si la DIAN **rechaza**, la fila queda `rechazado` y el reintento usa **el mismo número**.
- Solo `numero_ya_usado` hace avanzar el consecutivo.

Así no quedan huecos en la numeración.

---

## 4. Arquitectura

```
Navegador ──► Edge Function `facturacion` ──► adaptador `dbfactus.ts` ──► https://dbfactus.com/api/v1
   (botón)        │  valida rol y empresa             (único archivo que conoce DB Factus)
                  │  arma el documento desde la base
                  ├─► fe_documentos (estado, respuesta)
                  └─► Storage `fe-archivos/<empresa>/<numero>.pdf|xml`
```

- **Edge Function `facturacion`** (sigue el patrón de `usuarios-empresa`). Acciones:
  `emitir_factura`, `emitir_nota_credito`, `emitir_nota_debito`, `emitir_documento_soporte`,
  `emitir_nota_ajuste`, `consultar`, `archivos`, `cuenta`.
- **El documento se arma en el servidor**, leyendo la cotización de la base. El navegador
  manda solo el id: así nadie puede mandar totales alterados.
- **Adaptador** con una interfaz propia (`emitir`, `consultar`, `descargar`, `cuenta`),
  traducido de nuestro modelo al JSON de DB Factus. Si después elegimos MATIAS o Dataico, solo
  se cambia este archivo.
- **Concurrencia:** un candado por empresa en la base (`pg_advisory_xact_lock` o el estado
  `enviando`) para no provocar el `429`. Si igual llega un `429`, se reintenta 3 veces cada
  2–5 s.
- **Tiempo de espera:** 90 s según DB Factus. ⚠️ Antes de construir, revisar en la
  documentación oficial de Supabase el límite de tiempo de las Edge Functions del plan actual.
  Si no alcanza, cambia a «enviar en segundo plano y consultar el estado».
- **Documentos inciertos:** ante un `502` o un timeout, la fila queda `incierto` y se resuelve
  con `GET /documentos/{numero}`. Se intenta en el momento y, después, con un `pg_cron` cada
  10 min o al abrir la cotización. Nunca se reenvía sin consultar primero.
- **Archivos:** después del `201` se descargan el PDF y el AttachedDocument a Storage. Si
  llega un `404 archivo_no_disponible`, se reintenta. Así no dependemos de DB Factus para
  mostrar o reenviar los archivos.
- **Entrega al cliente:** el correo sale desde la Edge Function con Resend (ya lo usamos para
  la autenticación), adjuntando el PDF y el AttachedDocument en un ZIP. DB Factus no envía
  correos.
- **La llave** se lee de Vault con una función `security definer` que solo puede llamar el
  rol de servicio de la Edge Function.

---

## 5. Del modelo de VidrioSystem al JSON de DB Factus

| VidrioSystem | DB Factus | Cuidado |
|---|---|---|
| `cotizacion_items.descripcion`, `cantidad`, `precio_unitario` | `invoice_lines[]` | `code`: hay que tener un código propio por ítem (referencia o id corto) |
| `area_m2` × precio por m² | `invoiced_quantity` / `price_amount` | Si el m² es la unidad, la cantidad es el área. Si es la unidad, el precio es el de la pieza. Depende de 2.2.3 |
| `cotizaciones.descuento_pct` (sobre el total) | `allowance_charges` **por línea** | Repartir el descuento entre las líneas y redondear cada una a 2 decimales |
| `cotizaciones.iva_pct` (sobre el total) | `tax_totals` por línea y en el documento | Si es 0 % o la vidriería no es responsable de IVA, se omite `tax_totals` y `tax_exclusive_amount` va en `"0.00"` |
| Opciones (`grupo_id`, `opcion_etiqueta`) | — | Solo se factura la opción elegida; las descartadas no van |
| Envío e instalación | Líneas aparte | ⚠️ 2.1.3 |
| `condicion_pago` contado o crédito, `clientes.dias_credito` | `payment_form` | |
| Método de pago de `ventas` | `payment_method_id` | 10 efectivo, 47 transferencia, 48/49 tarjeta, 42 consignación. Financieras ⚠️ |
| `notas` | `notes` | |

**Regla de cuadre:** una función pura `armarFactura(cotizacion)` con pruebas unitarias. Tiene
que dar **exactamente** el total que ya ve el cliente en la cotización. Si no da, no se envía y
se muestra la diferencia. La DIAN rechaza los totales que no cuadran línea por línea (regla
FAU).

---

## 6. Pantallas

Estilo Apple y revisión a 375 px, como toda pantalla nueva.

1. **Configuración → Facturación electrónica** (solo el dueño): estado, ambiente, resolución y
   rango, documentos disponibles del paquete (`GET /cuenta`), vencimiento del certificado y
   «Probar conexión». La llave **no** se pega aquí. La carga el superadmin desde el panel de
   plataforma, con sudo, y queda auditada.
2. **Ficha de cotización:**
   - Botón **«Facturar»** cuando se cumpla la regla de 2.1.1.
   - Estado (`Facturada FE-1520`, `Rechazada: <motivo en español>`, `En verificación`).
   - Descargar PDF y XML, y «Enviar al cliente».
3. **Anular una cotización facturada:** ya no cambia solo el estado. Pide el motivo y emite una
   **nota crédito concepto 2** por el total. Si la nota es rechazada, la cotización no queda
   anulada.
4. **Nota crédito parcial o nota débito** desde la factura (devolución de una pieza,
   intereses).
5. **Reportes → Facturación:** lista por fecha con estado y totales, rechazados para corregir
   e inciertos, y exportación para el contador.
6. **Panel de plataforma:** por vidriería, si la facturación está activa, el ambiente, el
   paquete y el último error.
7. **Avisos:**
   - Quedan pocos documentos en el paquete.
   - La resolución está por vencer o por agotar el rango.
   - El certificado está por vencer.
   - Hay documentos inciertos sin resolver.

**Errores en lenguaje claro:** traducir los códigos de DB Factus y las reglas DIAN más comunes
(NIT o DV, municipio, totales, resolución) a una frase para el usuario. El detalle técnico se
guarda en `respuesta`.

---

## 7. Fases

| Fase | Qué | Listo cuando |
|---|---|---|
| **0. Decisiones** | Respuestas de 2.1 y 2.2, llave sandbox, tabla de municipios | Hay una respuesta escrita para los anticipos y el POS |
| **1. Datos** | Migraciones (clientes fiscales, `municipios`, `facturacion_config`, `fe_documentos`, Vault, RLS), cálculo del DV, formulario de cliente | `npm run test:db` con pruebas de RLS y de numeración (rechazo = mismo número) |
| **2. Motor** | Edge Function + adaptador + `armarFactura` + **simulador local de DB Factus** (responde 201, 422, 429, 502 y 404 de archivo) | Pruebas unitarias de cuadre y E2E contra el simulador para cada código de error |
| **3. Factura en sandbox** | Botón «Facturar», estado, archivos en Storage, consulta de inciertos | 10 cotizaciones reales de la base de demo aprobadas en el sandbox (sin IVA, con IVA, con descuento, con opciones, consumidor final) |
| **4. Anulación** | Nota crédito total desde «Anular», nota crédito parcial y nota débito | Anular una factura del sandbox emite la nota y deja la cotización anulada |
| **5. Entrega y reportes** | Correo al cliente, Reportes → Facturación, avisos de paquete y resolución | |
| **6. Piloto en producción** | Una vidriería habilitada, llave `dbf_…`, su resolución | 2 semanas sin documentos inciertos sin resolver |
| **7. Después** | Documento soporte y nota de ajuste (Gastos y Proveedores), venta de mostrador (según 2.1.2) | |

Cada fase es una rama y un PR a `main`. La fase 2 puede empezar antes de cerrar la 0, contra el
sandbox.

---

## 8. Riesgos

| Riesgo | Cómo se cubre |
|---|---|
| El total facturado no coincide con la cotización | `armarFactura` con pruebas y bloqueo si no cuadra |
| Documento duplicado por doble clic o corte de red | Estado `enviando` + candado por empresa + `repetido: true` del lado de DB Factus |
| Se pierde un documento aprobado (`502`) | Estado `incierto` + consulta antes de cualquier reenvío + `pg_cron` |
| Fuga de la llave | Vault, una sola función que la lee, nunca en el navegador ni en los logs |
| DB Factus se cae o cierra | Copias propias de PDF y XML, adaptador intercambiable; la numeración es de la vidriería |
| Las pruebas de estrés golpean la API | El simulador es obligatorio en E2E y estrés; la llave real no está en `.env` de pruebas |
| La resolución se vence sin aviso | Validación al reservar el número + aviso 30 días antes |
