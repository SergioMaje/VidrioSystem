// Del modelo de VidrioSystem al JSON de DB Factus. Funciones puras (sin red ni base)
// para poder probarlas con `npx tsx supabase/functions/facturacion/armar.test.ts`.
//
// Reglas que salieron de las pruebas contra el sandbox (2026-12-11):
//   * Los montos van como texto con 2 decimales. La API acepta números, pero entonces el
//     QR sale sin decimales ("ValFac: 10000"), que no es el formato de la DIAN.
//   * La DIAN suma línea por línea (regla FAU14): cada línea se redondea a 2 decimales y
//     los totales del documento son la suma de las líneas ya redondeadas.
//   * El descuento de la cotización (sobre el total) se reparte como descuento de cada
//     línea (`allowance_charges`). El IVA también va por línea.
//   * La DIAN casi siempre devuelve la notificación RUT01 en `errores` aunque apruebe:
//     no es un rechazo.

export type ItemCotizacion = {
  descripcion: string
  cantidad: number
  precio_total: number
  referencia_codigo?: string | null
}

export type ClienteVS = {
  nombre: string
  apellido: string | null
  empresa: string | null
  tipo: 'natural' | 'juridico'
  documento: string | null
  telefono: string | null
  email: string | null
  direccion: string | null
}

export type Numeracion = { prefijo: string; consecutivo: number; resolucion: string | null }

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const dinero = (n: number) => r2(n).toFixed(2)

/** Dígito de verificación de un NIT colombiano (algoritmo DIAN, módulo 11). */
export function dvNit(nit: string): string {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]
  const d = nit.replace(/\D/g, '')
  let suma = 0
  for (let i = 0; i < d.length; i++) suma += Number(d[d.length - 1 - i]) * pesos[i]
  const r = suma % 11
  return String(r > 1 ? 11 - r : r)
}

export const CONSUMIDOR_FINAL = {
  identification_number: 222222222222,
  name: 'CONSUMIDOR FINAL',
  merchant_registration: '0000000-00',
}

/**
 * Comprador. Sin documento → consumidor final. Con documento hace falta el correo
 * (DB Factus lo exige salvo para 222222222222).
 */
export function armarCliente(c: ClienteVS | null, municipioId: number, consumidorFinal = false) {
  if (consumidorFinal || !c || !c.documento?.trim()) return { ...CONSUMIDOR_FINAL }
  const juridico = c.tipo === 'juridico'
  // "900123456-7" → número y DV; el DV escrito se ignora y se calcula.
  const numero = c.documento.split('-')[0].replace(/\D/g, '')
  if (!numero) return { ...CONSUMIDOR_FINAL }
  if (!c.email?.trim()) {
    throw new ErrorFactura(
      'FALTA_CORREO',
      'El cliente no tiene correo. Agrégalo en su ficha o factura a consumidor final.',
    )
  }
  const nombre = (juridico && c.empresa?.trim()) || [c.nombre, c.apellido].filter(Boolean).join(' ').trim()
  return {
    identification_number: numero,
    ...(juridico ? { dv: dvNit(numero) } : {}),
    name: nombre.toUpperCase(),
    phone: (c.telefono ?? '').replace(/\D/g, '') || '0000000',
    address: c.direccion?.trim() || 'Sin dirección',
    email: c.email.trim(),
    merchant_registration: '0000000-00',
    type_document_identification_id: juridico ? 6 : 3, // NIT · cédula
    type_organization_id: juridico ? 1 : 2,
    type_liability_id: 117,
    type_regime_id: juridico ? 1 : 2,
    municipality_id: municipioId,
  }
}

export class ErrorFactura extends Error {
  constructor(public codigo: string, mensaje: string) {
    super(mensaje)
  }
}

function codigoDe(desc: string, i: number) {
  const limpio = desc.normalize('NFD').replace(/[^\w]/g, '').toUpperCase().slice(0, 8)
  return `VS${i + 1}-${limpio || 'ITEM'}`
}

/**
 * Líneas con descuento e IVA por línea. Devuelve también los totales del documento,
 * calculados como la suma de las líneas ya redondeadas.
 */
export function armarLineas(items: ItemCotizacion[], descuentoPct: number, ivaPct: number) {
  if (items.length === 0) throw new ErrorFactura('SIN_ITEMS', 'La cotización no tiene ítems para facturar.')
  const lineas = items.map((it, i) => {
    const bruto = r2(it.precio_total)
    const cant = Math.max(1, Number(it.cantidad) || 1)
    // Si el precio total no se divide exacto por la cantidad, va como 1 unidad del conjunto:
    // la DIAN exige cantidad × precio = valor bruto.
    const unit = r2(bruto / cant)
    const exacto = r2(unit * cant) === bruto
    const cantidad = exacto ? cant : 1
    const precio = exacto ? unit : bruto
    const descripcion = exacto || cant === 1 ? it.descripcion : `${it.descripcion} (${cant} unidades)`
    const descuento = r2(bruto * (descuentoPct / 100))
    const base = r2(bruto - descuento)
    const iva = ivaPct > 0 ? r2(base * (ivaPct / 100)) : 0
    const linea: Record<string, unknown> = {
      unit_measure_id: 70,
      invoiced_quantity: String(cantidad),
      line_extension_amount: dinero(base),
      free_of_charge_indicator: false,
      description: descripcion.slice(0, 300),
      code: it.referencia_codigo?.trim() || codigoDe(it.descripcion, i),
      type_item_identification_id: 4,
      price_amount: dinero(precio),
      base_quantity: '1',
    }
    if (descuento > 0) {
      linea.allowance_charges = [{
        charge_indicator: false, allowance_charge_reason: 'DESCUENTO',
        amount: dinero(descuento), base_amount: dinero(bruto),
      }]
    }
    if (iva > 0) {
      linea.tax_totals = [{ tax_id: 1, tax_amount: dinero(iva), taxable_amount: dinero(base), percent: dinero(ivaPct) }]
    }
    return { linea, base, iva }
  })
  const base = r2(lineas.reduce((s, l) => s + l.base, 0))
  const iva = r2(lineas.reduce((s, l) => s + l.iva, 0))
  const total = r2(base + iva)
  const totales = {
    line_extension_amount: dinero(base),
    tax_exclusive_amount: dinero(iva > 0 ? base : 0),
    tax_inclusive_amount: dinero(total),
    payable_amount: dinero(total),
  }
  const tax_totals = iva > 0
    ? [{ tax_id: 1, tax_amount: dinero(iva), percent: dinero(ivaPct), taxable_amount: dinero(base) }]
    : undefined
  return { lineas: lineas.map((l) => l.linea), totales, tax_totals, total }
}

/** Fecha y hora de Colombia (UTC−5, sin horario de verano). */
export function ahoraColombia(d = new Date()) {
  const co = new Date(d.getTime() - 5 * 3600_000).toISOString()
  return { fecha: co.slice(0, 10), hora: co.slice(11, 19) }
}

const MEDIO_PAGO: Record<string, number> = { efectivo: 10, transferencia: 47, tarjeta: 48, financiera: 1 }

export function armarFactura(input: {
  numeracion: Numeracion
  cliente: Record<string, unknown>
  items: ItemCotizacion[]
  descuentoPct: number
  ivaPct: number
  totalCotizacion: number
  credito: { dias: number } | null
  metodoPago: string | null
  notas: string
  ahora?: Date
}) {
  const { fecha, hora } = ahoraColombia(input.ahora)
  const { lineas, totales, tax_totals, total } = armarLineas(input.items, input.descuentoPct, input.ivaPct)
  // El cliente ya vio un total. Por redondeo por línea puede moverse unos centavos;
  // más de $1 de diferencia es un error de datos y no se manda.
  const diferencia = r2(total - input.totalCotizacion)
  if (Math.abs(diferencia) > 1) {
    throw new ErrorFactura(
      'NO_CUADRA',
      `La factura daría $${total.toLocaleString('es-CO')} y la cotización dice $${input.totalCotizacion.toLocaleString('es-CO')}. Revisa los ítems.`,
    )
  }
  let vence = fecha
  if (input.credito) {
    const v = new Date(`${fecha}T12:00:00Z`)
    v.setUTCDate(v.getUTCDate() + input.credito.dias)
    vence = v.toISOString().slice(0, 10)
  }
  const factura: Record<string, unknown> = {
    number: input.numeracion.consecutivo,
    type_document_id: 1,
    date: fecha,
    time: hora,
    ...(input.numeracion.resolucion ? { resolution_number: input.numeracion.resolucion } : { resolution_number: '18760000001' }),
    prefix: input.numeracion.prefijo,
    notes: input.notas.slice(0, 1000),
    customer: input.cliente,
    payment_form: {
      payment_form_id: input.credito ? 2 : 1,
      payment_method_id: (input.metodoPago && MEDIO_PAGO[input.metodoPago]) || (input.credito ? 1 : 10),
      payment_due_date: vence,
      duration_measure: String(input.credito?.dias ?? 0),
    },
    legal_monetary_totals: totales,
    invoice_lines: lineas,
  }
  if (tax_totals) factura.tax_totals = tax_totals
  return { factura, total, diferencia }
}

/** Nota crédito de anulación total (concepto 2) a partir de la factura enviada. */
export function armarNotaAnulacion(input: {
  factura: Record<string, unknown>
  numeroFactura: string
  cufe: string
  fechaFactura: string
  numeracion: Numeracion
  motivo: string
  ahora?: Date
}) {
  const { fecha, hora } = ahoraColombia(input.ahora)
  const f = input.factura
  const nota: Record<string, unknown> = {
    billing_reference: { number: input.numeroFactura, uuid: input.cufe, issue_date: input.fechaFactura },
    discrepancyresponsecode: 2,
    discrepancyresponsedescription: input.motivo.slice(0, 250) || 'Anulación de la factura',
    prefix: input.numeracion.prefijo,
    number: input.numeracion.consecutivo,
    type_document_id: 4,
    date: fecha,
    time: hora,
    customer: f.customer,
    legal_monetary_totals: f.legal_monetary_totals,
    credit_note_lines: f.invoice_lines,
  }
  if (f.tax_totals) nota.tax_totals = f.tax_totals
  return nota
}

/** Mensaje claro para la vidriería. El detalle técnico queda guardado en `respuesta`. */
export function explicarError(codigo: string | undefined, errores: string[]): string {
  const reales = errores.filter((e) => !/Notificaci[oó]n/i.test(e))
  const texto = reales.join(' ')
  if (/FAU14|FAU|totales|Valor a Pagar/i.test(texto)) return 'Los totales no cuadran con las líneas. Revisa precios, descuento e IVA.'
  if (/digito de verificacion|\.dv/i.test(texto)) return 'El dígito de verificación del NIT del cliente no es válido. Revisa el NIT.'
  if (/email/i.test(texto)) return 'Falta el correo del cliente.'
  if (/municipality|municipio/i.test(texto)) return 'El municipio del cliente no es válido.'
  if (/CBG04|referenciada no existe/i.test(texto)) return 'La DIAN no encuentra la factura que se quiere anular.'
  switch (codigo) {
    case 'no_autorizado': return 'La llave de DB Factus no es válida o fue revocada. Avisa al soporte de VidrioSystem.'
    case 'sin_documentos': return 'Se acabó el paquete de documentos electrónicos. Avisa al soporte de VidrioSystem.'
    case 'ocupado': return 'Hay otro documento enviándose. Intenta de nuevo en unos segundos.'
    case 'envio_incierto': return 'La DIAN no respondió. El documento queda en verificación; no lo vuelvas a enviar.'
    case 'empresa_no_habilitada': return 'La vidriería aún no está habilitada para facturar en producción.'
    case 'numero_ya_usado': return 'Ese número de factura ya se había usado. Intenta de nuevo: se usará el siguiente.'
    case 'servicio_no_disponible':
    case 'sandbox_no_disponible': return 'El servicio de facturación está temporalmente fuera. Intenta en unos minutos.'
  }
  return reales[0] ?? 'La DIAN rechazó el documento.'
}
