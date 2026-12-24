import { seccionVisible } from '@/lib/secciones'
import type { CotizacionItem, CotizacionPredeterminada } from '@/types/database'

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

/** Lo que hace falta de un ítem (de la base o del formulario) para volverlo predeterminada. */
export type ItemConvertible = Pick<
  CotizacionItem,
  | 'descripcion' | 'precio_unitario' | 'ancho_cm' | 'alto_cm' | 'notas' | 'notas_cotizacion'
  | 'referencia_id' | 'predeterminada_id' | 'seccion'
>

/** Largo máximo del nombre de una predeterminada (check de la tabla). */
export const MAX_NOMBRE_PREDETERMINADA = 80

/**
 * Solo los ítems libres: los del catálogo tienen plantilla de materiales, y
 * los que salieron de una predeterminada ya lo son.
 */
export function esItemConvertible(item: Pick<ItemConvertible, 'referencia_id' | 'predeterminada_id'>): boolean {
  return !item.referencia_id && !item.predeterminada_id
}

/**
 * Valores para arrancar una predeterminada desde un ítem ya cotizado. Sin
 * medidas no hay valor del m²: queda vacío (es opcional).
 */
export function valoresDesdeItem(item: ItemConvertible): Partial<
  Pick<CotizacionPredeterminada, 'nombre' | 'descripcion' | 'precio_m2' | 'notas' | 'notas_cotizacion' | 'seccion'>
> {
  const descripcion = item.descripcion.trim()
  return {
    nombre: descripcion.slice(0, MAX_NOMBRE_PREDETERMINADA).trim(),
    descripcion,
    precio_m2: precioM2DesdeItem(item.precio_unitario, item.ancho_cm, item.alto_cm) ?? undefined,
    notas: item.notas,
    notas_cotizacion: item.notas_cotizacion,
    // La del ítem si ya la tiene; si no, la que dan sus palabras.
    seccion: seccionVisible(item),
  }
}

/** Para comparar descripciones sin que importen mayúsculas ni espacios de más. */
export function claveDescripcion(texto: string): string {
  return texto.trim().replace(/\s+/g, ' ').toLowerCase()
}
