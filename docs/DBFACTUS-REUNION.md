# Preguntas técnicas para DB Factus

**De:** VidrioSystem (Roman)
**Fecha:** 12-dic-2026

Son preguntas técnicas para integrar VidrioSystem con la API de DB Factus, de modo que cada
vidriería facture desde VidrioSystem. Escribe la respuesta en la línea **R:** de cada pregunta.
Si una no aplica o todavía no se sabe, basta con decirlo.

---

## 1. Folios por vidriería

1.1. ¿Qué tipos de documento gastan folio (factura, notas, POS, documento soporte, nota de
ajuste)? ¿Gasta folio un documento rechazado por la DIAN o por datos inválidos?
R:

1.2. ¿Los folios se asignan a cada vidriería o son un saldo común? Si se asignan, ¿cómo lo
hacemos: por API, por un panel o te lo pedimos a ti?
R:

1.3. ¿Qué ruta de la API devuelve los folios asignados, gastados y disponibles de una vidriería?
¿`GET /cuenta`?
R:

1.4. ¿Hay una ruta para consultar el consumo de folios por fechas?
R:

1.5. Cuando una vidriería se queda sin folios, ¿la API responde siempre `402 sin_documentos`?
R:

## 2. Alta de una vidriería

2.1. ¿Cada vidriería tiene su propia llave de API? ¿Cómo se crea su cuenta: por API, por un panel
o te la pedimos?
R:

2.2. ¿Qué datos de la vidriería hay que tener para crear su cuenta?
R:

2.3. ¿Cuáles son los pasos de la habilitación ante la DIAN y cuáles nos tocan a nosotros?
R:

2.4. ¿El certificado de firma digital va en la cuenta de DB Factus de cada vidriería, o hay que
cargarlo por API?
R:

2.5. ¿Qué datos de la resolución de numeración tenemos que guardar nosotros (prefijo, rango,
fechas, clave técnica)? ¿Se mandan en cada documento o quedan en su cuenta?
R:

2.6. ¿Una vidriería puede tener varias resoluciones o prefijos, por ejemplo una por sede?
¿Cómo se elige cuál usar en cada documento?
R:

2.7. ¿La API avisa cuando una resolución está por vencerse o se está acabando su rango?
R:

2.8. ¿Cada vidriería puede tener una llave de pruebas además de la real?
R:

## 3. Llaves

3.1. ¿Cómo se anula o se cambia una llave?
R:

3.2. ¿Nos das una llave de sandbox nueva para anular la actual?
R:

3.3. ¿Las llaves vencen?
R:

## 4. PDF y envío al cliente

4.1. ¿El PDF lleva el logo y los datos de cada vidriería? ¿El logo se carga una vez en su cuenta
o se manda por API?
R:

4.2. ¿Se puede personalizar el PDF por API (notas al pie, garantía, cuentas bancarias, tamaño
carta o tirilla)?
R:

4.3. ¿DB Factus envía la factura al cliente por correo? Si lo hace, ¿se puede desactivar,
reenviar a otro correo o consultar si llegó?
R:

4.4. ¿La API entrega el ZIP con el PDF y el AttachedDocument que pide la DIAN para el cliente?
R:

## 5. POS electrónico

5.1. ¿Es el documento equivalente POS electrónico de la DIAN?
R:

5.2. ¿Cuál es la ruta de la API y el formato del JSON? ¿Hay documentación?
R:

5.3. Como no se puede probar en el sandbox, ¿cómo lo probamos antes de usarlo con clientes
reales?
R:

5.4. ¿Puede ir sin datos del comprador? ¿Tiene tope de valor?
R:

5.5. ¿Usa una resolución y una numeración propias, distintas de las de la factura?
R:

5.6. Si el cliente pide factura electrónica después del POS, ¿cómo se hace en la API?
R:

5.7. ¿La API devuelve el formato para imprimir en tirilla (58 u 80 mm)?
R:

## 6. Envíos en producción

6.1. ¿La numeración la llevamos nosotros (prefijo y consecutivo) o la puede asignar la API?
R:

6.2. Si reenviamos el mismo documento por un corte de conexión, ¿la API responde `200 repetido`
sin gastar otro folio? ¿Con qué datos reconoce que es el mismo?
R:

6.3. Si un envío queda en duda (`502 envio_incierto`), ¿cuál es la forma correcta de confirmar
si llegó? En el sandbox no se puede buscar por nuestro número, porque la API asigna el suyo.
R:

6.4. ¿Hay límite de peticiones por minuto o por día? ¿El `429 ocupado` es por vidriería o por
toda la cuenta?
R:

6.5. ¿Cuál es el tiempo máximo de respuesta que debemos esperar?
R:

6.6. Si la DIAN está caída, ¿qué responde la API? ¿Hay factura de contingencia?
R:

6.7. ¿Hay webhooks para avisar cuando cambia el estado de un documento? Si no, ¿cada cuánto
conviene consultar?
R:

6.8. ¿Cuánto tiempo se pueden descargar los PDF y XML?
R:

6.9. ¿Cómo avisan los cambios de la API? ¿La v1 se mantiene sin romperse?
R:

## 7. Contenido de la factura

7.1. ¿Cuál es el `unit_measure_id` del metro cuadrado? ¿Hay tabla de unidades (m², metro
lineal, unidad)?
R:

7.2. ¿Hay tablas completas de municipios, tipos de documento, regímenes y responsabilidades
fiscales con sus ids?
R:

7.3. ¿Cómo se mandan las retenciones (retefuente, reteIVA, reteICA)?
R:

7.4. ¿Se puede facturar con AIU (Administración, Imprevistos y Utilidad)?
R:

7.5. Si la vidriería es de régimen simple o no responsable de IVA, ¿qué cambia en el JSON? ¿Se
configura en su cuenta?
R:

7.6. ¿Cómo se manda un producto exento o excluido de IVA?
R:

7.7. ¿Cómo se mandan los cargos que no son productos (transporte, instalación)?
R:

7.8. ¿Cómo se factura un anticipo, y luego el saldo descontando ese anticipo?
R:

7.9. Ventas a crédito: ¿cómo se informan el plazo y los abonos?
R:

7.10. ¿La API valida el DV del NIT y que el cliente exista en el RUT?
R:

## 8. Correcciones

8.1. ¿Se pueden emitir notas crédito parciales (devolución de una parte, descuento o corrección
de precio)? ¿Qué campos cambian frente a la anulación total?
R:

8.2. ¿Hay un plazo máximo para anular una factura con nota crédito?
R:

8.3. Si la factura salió con datos del cliente equivocados, ¿se corrige con nota crédito y
factura nueva?
R:

## 9. Eventos de la DIAN y compras

9.1. ¿La API maneja los eventos de la DIAN (acuse de recibo, recibo del bien, aceptación)?
R:

9.2. ¿La API puede recibir las facturas de proveedores de cada vidriería y generar sus eventos?
R:

## 10. Fallos reportados

10.1. ¿Cuáles de los fallos que te reportamos vas a corregir? Los más importantes:
- un monto enorme devuelve HTTP 200 con un error de PHP y gasta un número;
- se aprueban notas crédito por más del valor de la factura;
- se puede anular dos veces la misma factura;
- una nota débito puede referenciar una nota crédito.

R:

10.2. ¿Nos avisas cuando estén listos para volver a probarlos?
R:

## 11. Soporte técnico

11.1. ¿Cuál es el canal de soporte técnico cuando algo falla en producción?
R:

11.2. ¿Hay una página o un aviso cuando la API está caída o en mantenimiento?
R:
