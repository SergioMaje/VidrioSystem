import type { CotizacionPredeterminada } from '@/types/database'

/** Área en m² de una pieza de ancho × alto en cm; null si falta alguna medida. */
export function areaM2DeMedidas(anchoCm: number, altoCm: number): number | null {
  if (!(anchoCm > 0) || !(altoCm > 0)) return null
  return (anchoCm / 100) * (altoCm / 100)
}

export interface CalculoPredeterminada {
  /** Área real de la pieza. */
  area: number
  /** Área que se cobra: la real o el mínimo de la predeterminada, la mayor. */
  areaCobrada: number
  /** true si se está cobrando el área mínima. */
  aplicaMinimo: boolean
  /** Valor del m² con que se calculó. */
  precioM2: number
  /** Precio unitario, redondeado al peso. */
  precio: number
}

/**
 * Precio de una unidad según la predeterminada:
 * máx(área, área mínima) × valor del m², redondeado al peso.
 * Null mientras falte ancho o alto, o si la predeterminada no tiene valor del m².
 */
export function calcularPrecioPredeterminada(
  pred: Pick<CotizacionPredeterminada, 'precio_m2' | 'area_minima_m2'>,
  anchoCm: number,
  altoCm: number
): CalculoPredeterminada | null {
  if (pred.precio_m2 == null) return null
  const area = areaM2DeMedidas(anchoCm, altoCm)
  if (area == null) return null
  const minimo = pred.area_minima_m2 ?? 0
  const areaCobrada = Math.max(area, minimo)
  return {
    area,
    areaCobrada,
    aplicaMinimo: minimo > area,
    precioM2: pred.precio_m2,
    precio: Math.round(areaCobrada * pred.precio_m2),
  }
}

/** Valor del m² que resulta de un precio y unas medidas: el atajo "Guardar como predeterminada". */
export function precioM2DesdeItem(precioUnitario: number, anchoCm: number | null, altoCm: number | null): number | null {
  const area = areaM2DeMedidas(anchoCm ?? 0, altoCm ?? 0)
  if (area == null || !(precioUnitario > 0)) return null
  return Math.round(precioUnitario / area)
}
