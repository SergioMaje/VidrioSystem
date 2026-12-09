# Facturación electrónica DIAN: guía para Glazz

Qué hay que saber del proceso de facturación electrónica en Colombia, qué preguntarle a los
proveedores tecnológicos y cómo negociar con ellos antes de construir el módulo.

> Resumen hecho con lo conocido hasta mediados de 2026. La DIAN cambia reglas seguido: los
> puntos marcados con ⚠️ hay que validarlos con un contador antes de diseñar.

---

## Parte 1: Cómo funciona

### 1.1 Quién hace qué

| Actor | Rol | En el caso de Glazz |
|---|---|---|
| **Facturador electrónico** | Quien vende y está obligado a facturar. **La responsabilidad legal es suya** | Cada vidriería |
| **Proveedor tecnológico** | Empresa autorizada por la DIAN que firma, envía y guarda los documentos | Factus, MATIAS, Dataico… |
| **Software de facturación** | El sistema donde se origina la venta | **Glazz**: arma los datos y los manda al proveedor |
| **DIAN** | Valida cada documento antes de que tenga validez | — |
| **Adquiriente** | El cliente que compra | El cliente de la vidriería |

Glazz no factura: la vidriería factura y usa a Glazz y al proveedor como herramientas. Esto
tiene que quedar claro en el contrato con las vidrierías y con el proveedor.

### 1.2 Marco legal

- **Resolución 000165 de 2023**: la norma principal. Trae el anexo técnico 1.9 y regula la
  factura, el documento equivalente electrónico (POS), las notas y la contingencia.
- **Resolución 000013 de 2021**: nómina electrónica.
- **Resolución 000167 de 2021**: documento soporte de compras a quien no factura.
- **Resolución 000085 de 2022**: RADIAN, la factura como título valor.
- **Estatuto Tributario, arts. 615, 616-1, 652 y 657**: obligación de facturar y sanciones,
  que llegan hasta el **cierre del establecimiento**.

⚠️ Hay cambios recientes sobre el **tope de 5 UVT** para ventas con POS, desde el cual el
cliente puede o debe pedir factura. Confirmar la regla vigente.

### 1.3 Documentos que le aplican a una vidriería

| Documento | Para qué | Código único | Uso en Glazz |
|---|---|---|---|
| **Factura electrónica de venta** | La venta formal | CUFE | Cotización cobrada o entregada |
| **Documento equivalente POS electrónico** | Venta de mostrador | CUDE | Caja → Vender |
| **Nota crédito** | Anular o disminuir una factura | CUDE | Anulaciones de ventas y cotizaciones |
| **Nota débito** | Aumentar el valor de una factura | CUDE | Poco uso |
| **Documento soporte** | Compras a quien no factura (un instalador independiente, un proveedor informal) | CUDS | Gastos y Proveedores |
| **Nómina electrónica** y notas de ajuste | Reportar lo pagado a empleados | CUNE | Trabajadores |
| **Eventos RADIAN** | Acuse de recibo, recibo del bien, aceptación o reclamo | — | Facturas que **le llegan** a la vidriería |

**Una factura no se puede anular ni borrar.** Se corrige con una nota crédito que la
referencia. Hoy, anular en Glazz cambia un estado. Con facturación, anular algo ya facturado
tendrá que emitir una nota crédito.

### 1.4 El recorrido de una factura

```
1. Venta en Glazz
2. Glazz arma los datos (JSON) y los manda al proveedor por API
3. El proveedor arma el XML (UBL 2.1), lo firma con el certificado digital y calcula el CUFE
4. La DIAN lo revisa en segundos: aprobado o rechazado con un código de error
5. Si queda aprobado, la factura es válida. Se genera el PDF con código QR
6. Se envía al cliente por correo el XML y el PDF
7. El cliente puede responder con eventos (acuse, aceptación, reclamo)
8. Se guarda mínimo 5 años
```

**Si la DIAN rechaza, la factura no existe.** Hay que corregir los datos y reenviar. Errores
típicos: NIT o dígito de verificación mal puestos, resolución vencida, impuestos mal
calculados, municipio sin código.

**Contingencia:**

- Si la DIAN no responde, se entrega al cliente y se transmite después, dentro del plazo de
  la norma (⚠️ hoy 48 horas).
- Si fallan Glazz o el proveedor, se usa la contingencia del facturador, con su propia
  numeración.

Glazz necesita una **cola de reintentos** y un estado visible de "pendiente de transmitir".

### 1.5 Lo que cada vidriería debe tener antes de facturar

1. **RUT con la responsabilidad 52** (facturador electrónico).
2. **Habilitación** en el portal de la DIAN, eligiendo "Proveedor tecnológico" como forma de
   operar y asociando al proveedor.
3. **Set de pruebas**: documentos de prueba que la DIAN tiene que aprobar. Muchos proveedores
   lo hacen por la empresa.
4. **Resolución de numeración** (formulario 1302): prefijo, rango (por ejemplo FE-1 a
   FE-5000), vigencia y **clave técnica**. Una para facturas y otra para POS.
5. **Certificado de firma digital**: lo pone el proveedor o lo compra la vidriería.
6. **Correo** para recibir las facturas de sus proveedores.

Esto es la **implementación** que se cobra aparte. Requiere la firma electrónica DIAN del
representante legal, así que la vidriería tiene que participar: Glazz no puede hacerlo solo.

### 1.6 Datos que Glazz tiene que empezar a pedir

**Del cliente:** tipo de documento (CC, NIT, CE, PP), número, **dígito de verificación**, tipo
de persona, nombre o razón social, **responsabilidades fiscales**, correo, dirección y
municipio con código DANE.

- Responsabilidades fiscales: O-13 gran contribuyente, O-15 autorretenedor, O-23 agente de
  retención de IVA, O-47 Régimen Simple o R-99-PN no aplica.
- Quien no da datos: **consumidor final**, con NIT 222222222222.

**Del producto:** código, descripción, **unidad de medida estándar** (MTK para m², 94 o EA para
unidad), cantidad, precio, IVA (19 %, 5 %, exento o excluido) y descuentos.

**De la venta:** forma de pago (contado o crédito), medio de pago (efectivo, transferencia,
tarjeta), vencimiento si es a crédito, retenciones que informa el comprador (retefuente,
reteIVA, reteICA) y **anticipos**.

### 1.7 Temas propios de las vidrierías (llevarlos al contador)

- ⚠️ **Anticipos.** Glazz cobra mínimo 50 % antes de fabricar. Hay que definir si se factura
  cada anticipo o si se factura todo al entregar, mostrando los anticipos dentro de la
  factura. Cambia el diseño completo del módulo y depende de cuándo se causa el IVA.
- ⚠️ **Crédito propio.** Las cuentas de cobro actuales probablemente se reemplazan por una
  factura a crédito con fecha de vencimiento.
- ⚠️ **Financieras (Addi, Sistecrédito).** La factura va al cliente final, no a la financiera.
- ⚠️ **No todos están obligados.** Ciertas personas naturales no responsables de IVA no tienen
  que facturar: es un segmento al que se le vende Glazz sin facturación.
- ⚠️ **Instalación.** ¿Se factura como servicio, con otro IVA o con otras retenciones? A los
  contratistas independientes que instalan les aplica documento soporte.
- **Nómina.** Glazz liquida por quincena, pero la nómina electrónica se reporta **mensual**,
  dentro de los primeros días del mes siguiente.

---

## Parte 2: Proveedores evaluados

Ninguno publica un precio claro de su API para empresas de software; casi todos cotizan. Los
precios hay que confirmarlos por escrito.

| Proveedor | Cómo cobra | Precio publicado | Para desarrollar | Varias vidrierías en una cuenta | Problema principal |
|---|---|---|---|---|---|
| **MATIAS API** | Paquetes anuales de documentos; plan para empresas de software | Desde $196.000/año; ~$10–70 por documento en paquetes grandes | REST y programa para empresas de software | **Sí**, reparte documentos entre NIT | Certificado por NIT aparte; precios contradictorios entre sus páginas |
| **Factus** | Planes mensuales o anuales por cantidad de documentos; nómina en paquetes de 30, 90 o 240 | Términos mencionan $310.000, $537.000 y $1.560.000 sin decir a qué plan corresponde cada uno | **Muy buena**: API REST v2, documentación clara, pruebas gratis e ilimitadas sin hablar con ventas | Sí | Precio poco transparente; POS electrónico no documentado |
| **Dataico** | Por documento; en sus planes web **cuenta también cotizaciones y recibos internos** | Planes web $36.000–$72.000/mes, que **no aplican a la API**; API por cotización | API documentada; **firma incluida**, sin costo de arranque | Por cotización | No se sabe el precio hasta pedirlo |
| **The Factory HKA** | Entrada gratis con comisión para nosotros, o compra de la integración más cuota | Desde $27.000/mes en planes generales; API por cotización | REST, SOAP, SDK y Swagger; **API de nómina** | Sí, con portal para integradores | Empresa grande, más trámite |
| **APIDIAN de código abierto** (Factura Latam, DonPedro) | Licencia única ~USD 200, o $99.000/mes por empresa | Lo más barato por documento | Lo instalamos y mantenemos nosotros | Sí, pero **cada vidriería se habilita con su propio certificado** | Todo el soporte DIAN queda en nuestras manos. Descartado por ahora |

**Recomendación:** pedir cotización formal a **Factus**, **MATIAS API** y **Dataico**. Se puede
empezar a construir en las pruebas gratis de Factus mientras llegan las cotizaciones. Construir
la integración detrás de una capa propia (por ejemplo una Edge Function `emitir_documento` con
un adaptador por proveedor) para poder cambiar de proveedor sin tocar Caja ni Cotizaciones.

**Datos para la solicitud de cotización:** 10 a 40 vidrierías el primer año, 200 a 600
documentos al mes cada una (factura, POS y nota crédito), nómina de 3 a 10 empleados por
vidriería.

---

## Parte 3: Cuestionario para los proveedores

### 3.1 Qué cubren

1. ¿Qué documentos cubre la API: factura, **POS electrónico**, nota crédito, nota débito,
   documento soporte, nómina y eventos RADIAN? ¿Todos con la **misma API**?
2. ¿Hacen la **recepción** de facturas de compra, con buzón de correo y eventos automáticos?
3. ¿Están en el anexo técnico 1.9? ¿Cómo manejan los cambios de la DIAN, con cuánto aviso y
   sin costo?
4. ¿Cómo manejan la **contingencia**, tanto si cae la DIAN como si caen ustedes?

### 3.2 Varias vidrierías en una cuenta (lo más importante para Glazz)

5. ¿Puedo manejar **muchos NIT desde una sola cuenta** y crear empresas por API, sin hacerlo a
   mano en su portal?
6. ¿Las credenciales son por empresa o de toda la cuenta? ¿Cómo se aíslan los datos de cada
   vidriería?
7. ¿Los documentos se compran en una bolsa común que reparto entre NIT, o en paquetes por NIT?
8. ¿Quién hace la **habilitación y el set de pruebas** de cada vidriería? ¿Cuánto tarda y si
   tiene costo?
9. ¿El **certificado de firma** está incluido por NIT? ¿Quién lo renueva?

### 3.3 Técnico

10. ¿Es REST con JSON? ¿Tienen OpenAPI o Swagger y ambiente de pruebas **gratis, ilimitado y
    por NIT**?
11. ¿La respuesta es inmediata o asíncrona? ¿Tienen **webhooks** para avisar cuando la DIAN
    aprueba o rechaza?
12. ¿Protegen contra **duplicados** si reintento la misma factura (llave de idempotencia)?
13. ¿Quién calcula impuestos y redondeos, ustedes o yo? Si hay diferencias, ¿cuál manda?
14. ¿Los errores de la DIAN llegan en un formato que pueda mostrarle al usuario en español
    claro?
15. ¿El **PDF es personalizable** con el logo de la vidriería y sin marca del proveedor? ¿Lo
    puedo generar yo?
16. ¿Quién envía el correo al cliente y desde qué remitente?
17. ¿Cuál es el límite de peticiones por segundo?

### 3.4 Precio

18. ¿Qué **cuenta como documento** facturable: facturas, notas, POS, eventos, rechazados,
    pruebas, reenvíos de correo?
19. **¿Se cobran los documentos rechazados?** Lo ideal es que no.
20. Precio por documento por tramos de volumen, con 10, 50 y 100 vidrierías.
21. ¿Los documentos no usados **se acumulan** para el mes siguiente o se pierden?
22. ¿Hay cobro de activación por NIT, cuota mínima mensual o costo de arranque?
23. ¿Tienen **programa para empresas de software**: comisión, marca blanca, descuento por
    volumen?
24. ¿El precio queda **fijo 12 meses**? Después, ¿sube con un tope, por ejemplo el IPC?
25. ¿Cuánto cuestan nómina y documento soporte, por empleado o por documento?

### 3.5 Servicio y soporte

26. **Disponibilidad garantizada** (por ejemplo 99,5 %) y qué compensación dan si no se cumple.
27. Canales de soporte, horario (¿sábados?, porque las vidrierías trabajan ese día), tiempo de
    respuesta y si hay **soporte técnico para desarrolladores**.
28. ¿Hay página de estado del servicio y avisos de mantenimiento programado?
29. ¿Cuántos clientes y empresas de software atienden? ¿Hay referencias que pueda llamar?

### 3.6 Datos y salida

30. ¿Cuánto tiempo **guardan** los XML y PDF? La ley pide mínimo 5 años.
31. ¿Puedo **descargar todo** (XML, PDF, respuestas de la DIAN) por API en cualquier momento?
32. Si me cambio de proveedor, ¿cómo es la salida? ¿La numeración y la resolución siguen
    sirviendo? (Deberían, porque son de la vidriería.)
33. ¿Dónde guardan los datos? ¿Cumplen la Ley 1581 de protección de datos y firman contrato de
    tratamiento de datos?
34. ¿Quién responde si hay una sanción por una falla de ellos, como un documento no
    transmitido?

---

## Parte 4: Negociación

**Lo que hay que pedir:**

- **Piloto gratis** de 2 o 3 meses con 2 o 3 vidrierías reales.
- **Ningún cobro** por pruebas, rechazos ni reenvíos.
- **Bolsa común** de documentos para todos los NIT, con los no usados acumulables.
- **Precio fijo 12 meses** y aumentos con tope del IPC.
- **Habilitación y certificado incluidos** por NIT.
- **Marca blanca**: el cliente ve Glazz y la vidriería, no al proveedor.
- **Salida limpia**: exportar todo y aviso de 60 a 90 días para terminar.
- Disponibilidad garantizada por escrito y un contacto técnico directo.

**Lo que podemos ofrecer a cambio:**

- Volumen proyectado: 10 a 40 vidrierías el primer año.
- Ser el proveedor recomendado o exclusivo de Glazz por un tiempo.
- Pago anual anticipado a cambio de mejor precio.
- Que nos citen como caso de éxito.

**Señales para descartar a un proveedor:**

- No da ambiente de pruebas sin firmar antes.
- No permite crear empresas por API.
- Cobra los documentos rechazados.
- No tiene POS electrónico.
- No se compromete a una disponibilidad garantizada.
- Pone trabas para sacar los datos.

**Orden sugerido:**

1. Validar con el contador los puntos ⚠️, sobre todo anticipos y POS.
2. Enviar este cuestionario a Factus, MATIAS y Dataico.
3. Probar los ambientes de pruebas una semana.
4. Comparar las respuestas en una tabla.
5. Negociar con los dos mejores.

---

## Fuentes (consultadas en diciembre de 2026)

- [Factus: términos y planes](https://www.factus.com.co/terminos-y-condiciones/)
- [Factus para desarrolladores](https://developers.factus.com.co/buenas-practicas/primeros-pasos)
- [Matias API vs Factus](https://www.apiparafacturar.com/posts/col-matias-api-vs-factus-colombia)
- [MATIAS API para casas de software](https://matias-api.com/casas-de-software/)
- [MATIAS API: paquetes por NIT](https://matias-api.com/paquetes-por-nit/)
- [MATIAS API: propuesta comercial 2026](https://matias-api.com/propuesta-comercial/)
- [Dataico: planes y precios](https://www.dataico.com/planes-y-precios)
- [Dataico: portal del cliente](https://portaldelcliente.dataico.com/es/knowledge/planes-y-precios)
- [Dataico API](https://api-facturacion-electronica.dataico.com/)
- [The Factory HKA: casa de software](https://thefactoryhka.com.co/casa-de-software/)
- [The Factory HKA: hub de integradores](https://developers.thefactoryhka.com.co/)
- [The Factory HKA: guía 2026](https://thefactoryhka.com.co/blog/guia-definitiva-de-facturacion-electronica/)
- [Factura Latam API](https://facturalatam.com/api/)
- [DonPedro: API DIAN](https://posdonpedro.com/negociosnubeIA/api-dian-factura-electronica-colombia/)
- [Precios de Alegra](https://www.alegra.com/colombia/facturacion-electronica/precios/)
