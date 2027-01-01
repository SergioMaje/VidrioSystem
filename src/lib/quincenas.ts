import { hoyBogota } from '@/lib/utils'
import type { EmpleadoMovimiento, TipoMovimientoEmpleado } from '@/types/database'

/**
 * Una quincena se identifica por su primer día (YYYY-MM-DD): el 1 (del 1 al 15)
 * o el 16 (del 16 a fin de mes). Espejo de `quincena_de` en la base.
 */
export function quincenaDe(fecha: string): string {
  const [y, m, d] = fecha.slice(0, 10).split('-')
  return `${y}-${m}-${Number(d) <= 15 ? '01' : '16'}`
}

export function quincenaActual(): string {
  return quincenaDe(hoyBogota())
}

export function quincenaSiguiente(q: string): string {
  const [y, m, d] = q.split('-').map(Number)
  if (d === 1) return `${y}-${String(m).padStart(2, '0')}-16`
  const mes = m === 12 ? 1 : m + 1
  const anio = m === 12 ? y + 1 : y
  return `${anio}-${String(mes).padStart(2, '0')}-01`
}

export function quincenaAnterior(q: string): string {
  const [y, m, d] = q.split('-').map(Number)
  if (d === 16) return `${y}-${String(m).padStart(2, '0')}-01`
  const mes = m === 1 ? 12 : m - 1
  const anio = m === 1 ? y - 1 : y
  return `${anio}-${String(mes).padStart(2, '0')}-16`
}

export type FrecuenciaPrestamo = 'quincenal' | 'mensual'

/** La misma mitad del mes siguiente: del 1 al 1, del 16 al 16. */
function mesSiguiente(q: string): string {
  return quincenaSiguiente(quincenaSiguiente(q))
}

/**
 * Plan de cuotas de un préstamo. Mismo reparto que `repartir_cuotas_prestamo`:
 * pesos enteros, la última con el residuo.
 */
export function planCuotas(
  monto: number,
  cuotas: number,
  desde: string,
  frecuencia: FrecuenciaPrestamo,
): { quincena: string; monto: number }[] {
  if (monto <= 0) return []
  const valor = Math.trunc(monto / cuotas)
  let q = desde
  return Array.from({ length: cuotas }, (_, i) => {
    const cuota = { quincena: q, monto: i === cuotas - 1 ? monto - valor * (cuotas - 1) : valor }
    q = frecuencia === 'mensual' ? mesSiguiente(q) : quincenaSiguiente(q)
    return cuota
  })
}

/** Último día de la quincena: 15, o el fin de mes. */
export function finQuincena(q: string): string {
  const [y, m, d] = q.split('-').map(Number)
  const ultimo = d === 1 ? 15 : new Date(y, m, 0).getDate()
  return `${y}-${String(m).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** "1–15 nov 2026" o "16–30 nov 2026". */
export function etiquetaQuincena(q: string): string {
  const [y, m, d] = q.split('-').map(Number)
  const fin = Number(finQuincena(q).slice(8))
  return `${d}–${fin} ${MESES[m - 1]} ${y}`
}

export const TIPO_MOVIMIENTO_EMPLEADO: Record<TipoMovimientoEmpleado, { label: string; aFavor: boolean }> = {
  salario: { label: 'Salario', aFavor: true },
  hora_extra: { label: 'Horas extra', aFavor: true },
  bono: { label: 'Bono', aFavor: true },
  otro_a_favor: { label: 'Otro a favor', aFavor: true },
  prestamo: { label: 'Préstamo', aFavor: false },
  adelanto: { label: 'Adelanto', aFavor: false },
  otro_descuento: { label: 'Descuento', aFavor: false },
  saldo_pendiente: { label: 'Saldo anterior', aFavor: false },
}

/**
 * Tipos que se registran desde el diálogo genérico (los demás tienen su propio
 * flujo). El adelanto no está: sale de la caja, así que va por «Préstamo o adelanto».
 */
export const TIPOS_MANUALES: TipoMovimientoEmpleado[] = ['bono', 'otro_a_favor', 'otro_descuento']

export interface TotalesQuincena {
  aFavor: number
  enContra: number
  neto: number
}

/** Totales de los movimientos vivos. Mismo cálculo que `liquidar_quincena`. */
export function totalesQuincena(movimientos: EmpleadoMovimiento[]): TotalesQuincena {
  let aFavor = 0
  let enContra = 0
  for (const m of movimientos) {
    if (m.anulado_at) continue
    if (TIPO_MOVIMIENTO_EMPLEADO[m.tipo].aFavor) aFavor += Number(m.monto)
    else enContra += Number(m.monto)
  }
  return { aFavor, enContra, neto: aFavor - enContra }
}
