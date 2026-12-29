// Pruebas de armar.ts. Correr: npx tsx supabase/functions/facturacion/armar.test.ts
import assert from 'node:assert/strict'
import { armarCliente, armarFactura, armarLineas, armarNotaAnulacion, dvNit, ErrorFactura, explicarError } from './armar.ts'

let ok = 0
const prueba = (nombre: string, fn: () => void) => {
  try { fn(); ok++; console.log('✓', nombre) } catch (e) { console.error('✗', nombre); throw e }
}
const suma = (xs: string[]) => Math.round(xs.reduce((s, x) => s + Number(x) * 100, 0)) / 100

prueba('DV de NIT conocidos', () => {
  assert.equal(dvNit('901901901'), '6') // el del ejemplo de DB Factus
  assert.equal(dvNit('1003951839'), '4') // NIT de Digital Brain (sale en el PDF)
  assert.equal(dvNit('1094925334'), '8') // proveedor del ejemplo de documento soporte
  assert.equal(dvNit('800.197.268'), '4') // DIAN
})

prueba('Sin documento: consumidor final', () => {
  const c = armarCliente({ nombre: 'Ana', apellido: 'Ruiz', empresa: null, tipo: 'natural', documento: '', telefono: null, email: null, direccion: null }, 605)
  assert.equal(c.identification_number, 222222222222)
})

prueba('Con documento y sin correo: error claro', () => {
  assert.throws(
    () => armarCliente({ nombre: 'Ana', apellido: 'Ruiz', empresa: null, tipo: 'natural', documento: '1075', telefono: null, email: null, direccion: null }, 605),
    (e: unknown) => e instanceof ErrorFactura && e.codigo === 'FALTA_CORREO',
  )
})

prueba('Empresa: NIT con el DV calculado aunque lo escriban mal', () => {
  const c = armarCliente({ nombre: 'x', apellido: null, empresa: 'Constructora S.A.S.', tipo: 'juridico', documento: '901901901-3', telefono: '300 111 2233', email: 'a@b.co', direccion: 'Cra 1' }, 149) as Record<string, unknown>
  assert.equal(c.identification_number, '901901901')
  assert.equal(c.dv, '6')
  assert.equal(c.type_document_identification_id, 6)
  assert.equal(c.name, 'CONSTRUCTORA S.A.S.')
  assert.equal(c.phone, '3001112233')
  assert.equal(c.municipality_id, 149)
})

prueba('Totales = suma de líneas redondeadas, con descuento e IVA', () => {
  const items = [
    { descripcion: 'Vidrio 8 mm', cantidad: 3, precio_total: 100000.01 },
    { descripcion: 'Espejo', cantidad: 1, precio_total: 33333.33 },
    { descripcion: 'Instalación', cantidad: 1, precio_total: 45000 },
  ]
  const { lineas, totales, tax_totals } = armarLineas(items, 7.5, 19)
  const bases = lineas.map((l) => l.line_extension_amount as string)
  assert.equal(totales.line_extension_amount, suma(bases).toFixed(2))
  const ivas = lineas.map((l) => (l.tax_totals as { tax_amount: string }[])[0].tax_amount)
  assert.equal(tax_totals![0].tax_amount, suma(ivas).toFixed(2))
  assert.equal(totales.payable_amount, (suma(bases) + suma(ivas)).toFixed(2))
  // Precio que no divide exacto por la cantidad → 1 unidad del conjunto
  assert.equal(lineas[0].invoiced_quantity, '1')
  assert.match(lineas[0].description as string, /3 unidades/)
  // cantidad × precio − descuento = base en cada línea
  for (const l of lineas) {
    const desc = l.allowance_charges ? Number((l.allowance_charges as { amount: string }[])[0].amount) : 0
    assert.equal((Number(l.invoiced_quantity) * Number(l.price_amount) - desc).toFixed(2), l.line_extension_amount)
  }
})

prueba('Sin IVA: no manda tax_totals y la base gravada va en 0', () => {
  const { lineas, totales, tax_totals } = armarLineas([{ descripcion: 'Corte', cantidad: 2, precio_total: 24000 }], 0, 0)
  assert.equal(tax_totals, undefined)
  assert.equal(lineas[0].tax_totals, undefined)
  assert.equal(totales.tax_exclusive_amount, '0.00')
  assert.equal(lineas[0].invoiced_quantity, '2')
  assert.equal(lineas[0].price_amount, '12000.00')
})

prueba('La factura cuadra con el total de la cotización (fórmula de calcularTotales)', () => {
  const items = [{ descripcion: 'A', cantidad: 1, precio_total: 250000 }, { descripcion: 'B', cantidad: 2, precio_total: 80000 }]
  const subtotal = 330000, descuento = subtotal * 0.1, total = (subtotal - descuento) * 1.19
  const { factura, diferencia } = armarFactura({
    numeracion: { prefijo: 'FE', consecutivo: 7, resolucion: '18764000000001' },
    cliente: { identification_number: 222222222222, name: 'CONSUMIDOR FINAL' },
    items, descuentoPct: 10, ivaPct: 19, totalCotizacion: Math.round(total * 100) / 100,
    credito: null, metodoPago: 'transferencia', notas: 'COT-1', ahora: new Date('2026-12-11T20:00:00Z'),
  })
  assert.ok(Math.abs(diferencia) <= 1)
  assert.equal(factura.date, '2026-12-11')
  assert.equal(factura.time, '15:00:00')
  assert.equal((factura.payment_form as { payment_method_id: number }).payment_method_id, 47)
})

prueba('Si no cuadra por más de $1, no se manda', () => {
  assert.throws(() => armarFactura({
    numeracion: { prefijo: 'FE', consecutivo: 1, resolucion: 'x' }, cliente: {}, items: [{ descripcion: 'A', cantidad: 1, precio_total: 1000 }],
    descuentoPct: 0, ivaPct: 0, totalCotizacion: 5000, credito: null, metodoPago: null, notas: '',
  }), (e: unknown) => e instanceof ErrorFactura && e.codigo === 'NO_CUADRA')
})

prueba('Crédito: forma 2 y vencimiento a N días', () => {
  const { factura } = armarFactura({
    numeracion: { prefijo: 'FE', consecutivo: 1, resolucion: 'x' }, cliente: {}, items: [{ descripcion: 'A', cantidad: 1, precio_total: 1000 }],
    descuentoPct: 0, ivaPct: 0, totalCotizacion: 1000, credito: { dias: 30 }, metodoPago: null, notas: '', ahora: new Date('2026-12-11T15:00:00Z'),
  })
  const p = factura.payment_form as Record<string, unknown>
  assert.equal(p.payment_form_id, 2)
  assert.equal(p.payment_due_date, '2027-01-10')
  assert.equal(p.duration_measure, '30')
})

prueba('Nota de anulación copia líneas y totales de la factura', () => {
  const factura = { customer: { a: 1 }, legal_monetary_totals: { payable_amount: '10.00' }, invoice_lines: [{ x: 1 }], tax_totals: [{ t: 1 }] }
  const n = armarNotaAnulacion({ factura, numeroFactura: 'SETP1', cufe: 'abc', fechaFactura: '2026-12-11', numeracion: { prefijo: 'NC', consecutivo: 4, resolucion: null }, motivo: 'Error en medidas' })
  assert.equal(n.discrepancyresponsecode, 2)
  assert.deepEqual(n.credit_note_lines, factura.invoice_lines)
  assert.equal(n.type_document_id, 4)
  assert.equal((n.billing_reference as { uuid: string }).uuid, 'abc')
})

prueba('Errores en lenguaje claro e ignora la notificación RUT01', () => {
  assert.match(explicarError('rechazado_dian', ['Regla: FAU14, Rechazo: Valor a Pagar…', 'Regla: RUT01, Notificación: …']), /totales no cuadran/)
  assert.match(explicarError('datos_invalidos', ['customer.dv: Error, el digito de verificacion no es valido para este NIT.']), /dígito de verificación/)
  assert.match(explicarError('sin_documentos', []), /paquete/)
})

console.log(`\n${ok} pruebas en verde`)
