# Preguntas para DB Factus

**De:** VidrioSystem (Roman)
**Fecha:** 12-dic-2026

VidrioSystem es un sistema para vidrierías: cotizaciones, ventas, caja, inventario y
producción. Queremos que cada vidriería facture electrónicamente con DB Factus desde
VidrioSystem, por la API y con la licencia de reventa.

Escribe tu respuesta en la línea **R:** de cada pregunta. Si una no aplica o todavía no se sabe,
basta con decirlo.

---

## 1. Licencia de reventa

1.1. ¿Confirmas que la licencia es de 5.000 folios por $400.000?
R:

1.2. ¿Los folios duran un año desde la compra y se pueden extender hasta 18 meses? ¿La extensión
tiene costo o hay que pedirla?
R:

1.3. ¿Qué cuenta como un folio? ¿Gastan lo mismo la factura, la nota crédito, la nota débito, el
POS electrónico, el documento soporte y la nota de ajuste?
R:

1.4. ¿Gasta folio un documento rechazado por la DIAN? ¿Y uno que la API rechaza por datos
inválidos, sin llegar a la DIAN?
R:

1.5. ¿Cuánto cuesta el siguiente paquete? ¿Hay paquetes más grandes con mejor precio?
Referencia: una vidriería grande hace unas 150 ventas al día, unos 4.500 documentos al mes.
R:

1.6. ¿Podemos comprar folios nuevos antes de que se acaben los actuales? ¿Los que sobran se
suman al paquete nuevo?
R:

1.7. ¿Nosotros fijamos libremente el precio que le cobramos a cada vidriería?
R:

1.8. ¿Hay contrato o términos de la reventa por escrito? ¿Nos facturas la licencia con factura
electrónica?
R:

1.9. ¿Hay algún mínimo de compra o de vidrierías para mantener la licencia?
R:

## 2. Reparto de folios entre vidrierías

2.1. ¿Los folios son un solo saldo de VidrioSystem que gastan todas las vidrierías, o se le
asigna a cada una una cantidad?
R:

2.2. Si se asignan: ¿cómo lo hacemos? ¿Desde un panel, por API o te lo pedimos a ti? ¿Cuánto
tarda en quedar disponible?
R:

2.3. ¿Se pueden pasar folios de una vidriería a otra, o quitarle los que no use?
R:

2.4. ¿Cómo consultamos por API cuántos folios le quedan a cada vidriería y cuántos ha gastado?
¿`GET /cuenta` lo devuelve?
R:

2.5. ¿Hay un historial de consumo por vidriería (fecha, documento, folios) que podamos
consultar para cobrarle a cada una?
R:

2.6. Cuando una vidriería se queda sin folios, ¿se corta de inmediato (`402 sin_documentos`) o
hay un margen? ¿Nos avisan antes?
R:

2.7. Si una vidriería deja VidrioSystem, ¿qué pasa con sus folios sin usar, con su cuenta y con
sus facturas emitidas?
R:

## 3. Alta de una vidriería nueva

3.1. ¿Confirmas que cada vidriería factura como emisora, con su propio NIT, y que los folios
salen de nuestro paquete?
R:

3.2. ¿Cada vidriería tiene su propia cuenta y su propia llave de API? ¿Quién crea la cuenta: tú,
nosotros desde un panel, o por API?
R:

3.3. ¿Qué documentos o datos hay que pedirle a la vidriería (RUT, cámara de comercio, cédula del
representante, logo…)?
R:

3.4. ¿Quién hace la habilitación de la vidriería ante la DIAN como facturador electrónico: tú,
nosotros o la vidriería? ¿Cuánto tarda en total?
R:

3.5. En el portal de la DIAN, ¿la vidriería tiene que registrar a DB Factus como su proveedor
tecnológico o como software propio? ¿Quién lo hace?
R:

3.6. ¿El certificado de firma digital de cada vidriería lo pone DB Factus o lo compra cada una?
¿Va incluido en la licencia? ¿Cuánto dura y quién lo renueva?
R:

3.7. ¿La resolución de numeración la tramita cada vidriería ante la DIAN o la tramitas tú? ¿Qué
datos de la resolución tenemos que guardar nosotros (prefijo, rango, fechas, clave técnica)?
R:

3.8. ¿Una vidriería puede tener varias resoluciones o prefijos, por ejemplo una por sede o punto
de venta?
R:

3.9. ¿La API avisa cuando una resolución está por vencerse o se está acabando su rango?
R:

3.10. ¿Cada vidriería puede tener también una llave de pruebas, para probar antes de salir en
vivo?
R:

3.11. Si una vidriería ya factura con otro proveedor, ¿cómo se hace el cambio a DB Factus sin
cortar su facturación?
R:

## 4. Llaves de API

4.1. ¿Cómo se cambia o se anula una llave si se filtra? ¿La anula la vidriería, nosotros o tú?
R:

4.2. ¿Nos das una llave de sandbox nueva para anular la actual?
R:

4.3. ¿Las llaves vencen?
R:

4.4. ¿Hay una llave «maestra» de VidrioSystem para administrar todas las vidrierías, o solo una
por vidriería?
R:

## 5. Cómo se ve la factura

5.1. ¿El PDF lleva el logo, el nombre y los datos de cada vidriería? ¿El logo se carga una vez en
su cuenta o se manda en cada factura?
R:

5.2. ¿En el PDF aparece «DB Factus» o el nombre del proveedor? ¿Puede aparecer «VidrioSystem»
como el software?
R:

5.3. ¿Se puede personalizar el PDF por API: notas al pie, garantía, cuentas bancarias, colores,
tamaño carta o tirilla?
R:

5.4. ¿DB Factus le envía la factura al cliente por correo? ¿Desde qué correo y con qué nombre?
¿Se puede reenviar a otro correo? ¿Podemos saber si el correo llegó o rebotó?
R:

5.5. Si lo enviamos nosotros, ¿el ZIP con el PDF y el XML (AttachedDocument) que exige la DIAN lo
genera la API?
R:

## 6. POS electrónico

6.1. ¿El POS es el documento equivalente POS electrónico de la DIAN, o una factura impresa en
tirilla?
R:

6.2. ¿Cuál es la ruta de la API y el formato del JSON? ¿Hay documentación?
R:

6.3. Si el sandbox no permite probarlo, ¿cómo lo probamos antes de usarlo con clientes reales?
R:

6.4. ¿El POS puede ir sin datos del comprador? ¿Tiene tope de valor (5 UVT)?
R:

6.5. ¿Necesita su propia resolución y numeración, distinta de la de las facturas?
R:

6.6. Si el cliente pide factura electrónica después de recibir el POS, ¿cómo se hace? ¿Se anula
el POS con una nota?
R:

6.7. ¿El POS se imprime en tirilla de 58 u 80 mm? ¿La API devuelve ese formato?
R:

## 7. Envío de documentos en producción

7.1. En producción, ¿la numeración la llevamos nosotros (prefijo y consecutivo de la resolución
de cada vidriería)? ¿O la puede asignar la API?
R:

7.2. Si reenviamos el mismo documento por un corte de conexión, ¿la API responde `200 repetido`
sin gastar otro folio? ¿Cómo sabe que es el mismo?
R:

7.3. Si un envío queda en duda (`502 envio_incierto`), ¿cuál es la forma correcta de confirmar
si llegó?
R:

7.4. ¿Hay límite de peticiones por minuto o por día? ¿El `429 ocupado` es por vidriería o por toda
nuestra cuenta?
R:

7.5. ¿Cuánto tarda normalmente una respuesta y cuál es el máximo que debemos esperar?
R:

7.6. Cuando la DIAN está caída, ¿qué hace la API? ¿Hay factura de contingencia y cómo se reporta
después?
R:

7.7. ¿Tienen webhooks para avisarnos cuando cambia el estado de un documento? Si no, ¿cada cuánto
conviene consultar?
R:

7.8. ¿Cuánto tiempo guardan los PDF y XML? ¿Conviene que guardemos copia?
R:

7.9. ¿Cómo se manejan los cambios a la API? ¿Avisan antes? ¿La v1 se mantiene sin romperse?
R:

## 8. Contenido de las facturas de una vidriería

8.1. ¿Cuál es el `unit_measure_id` del metro cuadrado? ¿Hay tabla de unidades (m², metro lineal,
unidad, kit)?
R:

8.2. ¿Hay tabla completa de municipios con sus ids, y de tipos de documento, regímenes y
responsabilidades fiscales?
R:

8.3. ¿Cómo se mandan las retenciones (retefuente, reteIVA, reteICA)? Las constructoras las
aplican.
R:

8.4. ¿Se puede facturar con AIU (Administración, Imprevistos y Utilidad)? Algunas vidrierías
hacen contratos de obra.
R:

8.5. Si la vidriería está en régimen simple o no es responsable de IVA, ¿cómo se marca en el JSON?
¿Se configura una vez en su cuenta?
R:

8.6. ¿Cómo se manda un producto exento o excluido de IVA?
R:

8.7. ¿Cómo se mandan los descuentos (por línea o al total) y los cargos (transporte,
instalación)?
R:

8.8. Anticipos: si el cliente paga un anticipo y luego el saldo, ¿se factura todo al final, o se
puede facturar el anticipo y luego descontarlo?
R:

8.9. Ventas a crédito: ¿cómo se informan la forma de pago, el plazo y los abonos?
R:

8.10. ¿La API valida el DV del NIT y que el cliente exista en el RUT?
R:

8.11. ¿Se puede facturar en dólares u otra moneda?
R:

## 9. Correcciones y anulaciones

9.1. ¿Se pueden emitir notas crédito parciales: devolución de una parte, descuento después de
facturar o corrección de precio?
R:

9.2. ¿Cuál es la forma correcta de anular una factura completa? ¿Hay un plazo máximo?
R:

9.3. Si la factura salió con datos del cliente equivocados (nombre, NIT, correo), ¿se corrige
con nota crédito y factura nueva, o hay otra forma?
R:

9.4. ¿Cuándo se usa la nota débito en la práctica (cobrar un faltante, intereses)?
R:

## 10. Eventos de la DIAN y compras

10.1. ¿Manejan los eventos de la DIAN: acuse de recibo, recibo del bien y aceptación? Las
vidrierías que venden a crédito los necesitan para que la factura sea título valor.
R:

10.2. ¿Pueden recibir las facturas que les llegan a las vidrierías de sus proveedores (buzón de
recepción) y generar sus eventos?
R:

10.3. ¿Cuándo debe usar la vidriería el documento soporte y la nota de ajuste? Por ejemplo,
compras a personas que no facturan.
R:

## 11. Fallos reportados

11.1. ¿Cuáles de los fallos que te reportamos vas a corregir y para cuándo? Los más importantes:
- un monto enorme devuelve HTTP 200 con un error de PHP y gasta un número;
- se aprueban notas crédito por más del valor de la factura;
- se puede anular dos veces la misma factura;
- una nota débito puede referenciar una nota crédito.

R:

11.2. ¿Nos avisas cuando estén listos para volver a probarlos?
R:

## 12. Soporte y responsabilidades

12.1. ¿Cuál es el canal de soporte cuando algo falla en producción, y en qué horario? ¿El
soporte a las vidrierías lo das tú o lo damos nosotros?
R:

12.2. ¿Qué disponibilidad garantizan? ¿Avisan las caídas y los mantenimientos?
R:

12.3. Si una factura sale mal por un error de la API, ¿quién responde ante la vidriería y ante
la DIAN?
R:

12.4. Los datos de los clientes de las vidrierías pasan por DB Factus. ¿Cómo los protegen? ¿Hay
un acuerdo de tratamiento de datos (Habeas Data)?
R:

12.5. Si DB Factus deja de operar o cambiamos de proveedor, ¿cómo recuperan las vidrierías todas
sus facturas (XML y PDF)?
R:
