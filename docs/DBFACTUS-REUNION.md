# Reunión con DB Factus: preguntas para Emanuel

**Fecha:** 12-dic-2026
**Asistentes:** Roman (VidrioSystem) y Emanuel Cantillo (DB Factus)

VidrioSystem es un sistema para vidrierías: cotizaciones, ventas, caja, inventario y producción.
Queremos que cada vidriería que lo use facture electrónicamente con DB Factus a través de nuestra
integración por API, usando la licencia de reventa.

**Cómo responder:** escribe la respuesta debajo de cada pregunta, en la línea **R:**. Si alguna
no aplica o todavía no se sabe, basta con decirlo.

---

## Lo que ya sabemos (corrige si algo está mal)

- Cada vidriería factura como **emisora, con su propio NIT**. Los folios salen del paquete de
  VidrioSystem.
- Licencia de reventa: **5.000 folios por $400.000**. Los folios se reparten entre las
  vidrierías según lo que negociemos con cada una.
- Los folios tienen vigencia de **un año, y se puede extender hasta 18 meses**.
- El sandbox solo permite probar factura, notas crédito y débito, documento soporte y nota de
  ajuste, porque la DIAN solo deja probar eso. **El POS se habilita en producción.**

---

## 1. Licencia y folios

1.1. ¿Qué cuenta como un folio? ¿Gastan lo mismo la factura, la nota crédito, la nota débito, el
POS, el documento soporte y la nota de ajuste?
R:

1.2. ¿Gasta folio un documento **rechazado** por la DIAN o con datos inválidos?
R:

1.3. ¿La vigencia cuenta desde la compra del paquete o desde que cada vidriería empieza a usar
sus folios? ¿Cómo se acuerdan los 18 meses?
R:

1.4. ¿Cómo repartimos los folios entre vidrierías? ¿Desde un panel, por API o se lo pedimos a ti?
¿Se pueden pasar folios de una vidriería a otra?
R:

1.5. ¿Cómo vemos cuántos folios le quedan a cada vidriería? ¿Hay una ruta en la API (por ejemplo
en `GET /cuenta`)?
R:

1.6. ¿Qué pasa cuando una vidriería se queda sin folios? Hoy la API responde `402 sin_documentos`.
¿Hay algún margen o se corta de inmediato?
R:

1.7. ¿Cuánto cuesta el siguiente paquete? ¿Hay paquetes más grandes con mejor precio?
Referencia: una vidriería grande hace unas 150 ventas al día, unos 4.500 documentos al mes.
R:

1.8. Si una vidriería deja VidrioSystem, ¿qué pasa con sus folios no usados y con su cuenta?
R:

1.9. ¿Nos facturas la licencia con factura electrónica? ¿Hay contrato o términos por escrito?
R:

## 2. Cada vidriería como emisora

2.1. ¿Cada vidriería necesita **su propia cuenta y su propia llave** de API en DB Factus?
R:

2.2. ¿Quién hace la **habilitación ante la DIAN** de cada vidriería: tú, nosotros o la vidriería?
¿Cuánto tarda y qué documentos piden (RUT, cámara de comercio…)?
R:

2.3. ¿El **certificado de firma digital** de cada vidriería lo pone DB Factus o lo compra cada
una? ¿Va incluido en el folio o se cobra aparte?
R:

2.4. ¿La **resolución de numeración** la tramita cada vidriería ante la DIAN, o ayudas tú con
eso? ¿Qué prefijo y qué datos tenemos que guardar nosotros?
R:

2.5. ¿El PDF lleva el **logo, el nombre y los datos de cada vidriería**? ¿Se carga una vez en su
cuenta o se manda en cada factura?
R:

2.6. ¿Se puede personalizar el PDF, por ejemplo con un pie con notas, garantía o cuentas
bancarias? ¿Por API?
R:

2.7. ¿La vidriería tiene acceso a tu programa (dbfactus.com) para ver sus facturas, o todo pasa
por VidrioSystem?
R:

2.8. ¿Puede tener cada vidriería una llave de pruebas además de la real, para probar antes de
salir en vivo?
R:

## 3. POS electrónico

3.1. ¿Qué es exactamente el POS: el **documento equivalente POS electrónico** de la DIAN o una
factura impresa en tirilla?
R:

3.2. ¿Cuál es la **ruta de la API** y el formato del JSON? ¿Hay documentación?
R:

3.3. Si el sandbox no permite probarlo, ¿cómo lo probamos antes de usarlo con clientes reales?
R:

3.4. ¿El POS lleva datos del comprador o puede ir sin ellos? ¿Hay tope de valor (5 UVT)?
R:

3.5. Si un cliente pide factura electrónica después de recibir el POS, ¿cómo se hace?
R:

## 4. Producción

4.1. En producción, ¿la numeración la llevamos nosotros (prefijo y consecutivo de la resolución
de cada vidriería)?
R:

4.2. Si reenviamos el mismo documento por un corte de conexión, ¿la API responde `200 repetido`
sin gastar otro folio?
R:

4.3. ¿Hay límite de peticiones por minuto o por día? ¿El `429 ocupado` es por vidriería o por
toda nuestra cuenta?
R:

4.4. Cuando la DIAN está caída, ¿qué hace la API? ¿Hay **factura de contingencia**?
R:

4.5. ¿Tienen **webhooks** para avisarnos cuando un documento cambia de estado? Si no, ¿cada
cuánto conviene consultar los que quedan en duda?
R:

4.6. ¿Cuánto tiempo guardan los PDF y XML? ¿Los podemos descargar siempre o conviene guardar
copia?
R:

4.7. ¿DB Factus le envía la factura al cliente por correo, o lo hacemos nosotros?
R:

4.8. ¿Manejan los **eventos de la DIAN**: acuse de recibo, recibo del bien y aceptación? Las
vidrierías que venden a crédito pueden necesitarlos.
R:

## 5. Casos de las vidrierías

5.1. ¿Cuál es el `unit_measure_id` del **metro cuadrado**? ¿Hay tabla de unidades (m², metro
lineal, unidad)?
R:

5.2. ¿Hay **tabla de municipios** con sus ids? Solo tenemos 10 de la documentación.
R:

5.3. ¿Se pueden emitir **notas crédito parciales**, por devolución de una parte o descuento
después de facturar?
R:

5.4. ¿Cómo se mandan las **retenciones**: retefuente, reteIVA y reteICA? Las constructoras las
aplican.
R:

5.5. Vidrierías en **régimen simple** o **no responsables de IVA**: ¿cómo se marca el emisor y qué
cambia en el JSON?
R:

5.6. **Anticipos**: si el cliente paga un anticipo y luego el saldo, ¿se factura todo al final o
se puede facturar el anticipo?
R:

## 6. Fallos que te reportamos

Estado al 11-dic-2026: los 14 siguen igual. Volvemos a correr las pruebas
(`scripts/dbfactus/regresion.mjs`) cuando nos digas.

6.1. ¿Cuáles vas a corregir y para cuándo? Los más importantes:
- un monto enorme devuelve **HTTP 200 con un error de PHP** y gasta un número;
- se aprueban **notas crédito por más del valor de la factura**;
- se puede **anular dos veces** la misma factura;
- una **nota débito puede referenciar una nota crédito**.

R:

6.2. Cuando cambien la API, ¿nos avisan antes? ¿Mantienen la v1 sin romperla?
R:

6.3. ¿Nos das una **llave de sandbox nueva**? La actual quedó expuesta en una sesión de trabajo y
la queremos anular.
R:

## 7. Soporte

7.1. ¿Cuál es el canal de soporte cuando algo falla en producción y en qué horario?
R:

7.2. Los datos de los clientes de las vidrierías pasan por DB Factus. ¿Cómo los protegen y
quién es responsable (Habeas Data)?
R:
