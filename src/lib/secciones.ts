import { TIPO_CATEGORIA_CONFIG } from '@/lib/cotizaciones'
import type { Seccion } from '@/types/database'

/**
 * Carpetas de las cotizaciones. Una cotización está en la carpeta de cada uno
 * de sus ítems (vista `cotizaciones_secciones`). Los colores son los mismos de
 * las categorías del envío.
 */
export const SECCIONES: Seccion[] = ['ventana', 'puerta', 'division', 'espejo', 'otro']

const PLURAL: Record<Seccion, string> = {
  ventana: 'Ventanas',
  puerta: 'Puertas',
  division: 'Divisiones',
  espejo: 'Espejos',
  otro: 'Otros',
}

export function estiloSeccion(seccion: Seccion) {
  const { label, color, fondo } = TIPO_CATEGORIA_CONFIG[seccion]
  return { label, plural: PLURAL[seccion], color, fondo }
}

/** Filtro de carpeta del listado: una sección, las sin clasificar o todas. */
export type FiltroSeccion = Seccion | 'sin_clasificar' | 'todas'

export function esFiltroSeccion(valor: string | null): valor is FiltroSeccion {
  return valor === 'todas' || valor === 'sin_clasificar' || SECCIONES.includes(valor as Seccion)
}

/** Minúsculas y sin tildes, para comparar lo que escribe el usuario. */
export function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}

/**
 * La carpeta que nombra el buscador: «espejo», «Espejos», «divisiones»,
 * «vent». Null si lo escrito no es el nombre de una sección.
 */
export function seccionBuscada(texto: string): Seccion | null {
  const q = normalizar(texto)
  if (q.length < 3) return null
  return SECCIONES.find((s) => {
    const singular = normalizar(TIPO_CATEGORIA_CONFIG[s].label)
    const plural = normalizar(PLURAL[s])
    return plural.startsWith(q) || q === singular
  }) ?? null
}

/**
 * Sección probable por las palabras de la descripción; null si no reconoce
 * ninguna. Copia de `adivinar_seccion` (migración 20261206120000): si cambia
 * una, cambia la otra. «Puerta de ducha» es una división de baño, y «ventana
 * con espejo» es una ventana.
 */
export function adivinarSeccion(descripcion: string | null | undefined): Seccion | null {
  const t = normalizar(descripcion ?? '').replace(/ñ/g, 'n')
  const empieza = (raices: string[]) => raices.some((r) => new RegExp(`(^|[^a-z0-9])${r}`).test(t))
  if (empieza(['divisi', 'mampara', 'cabina', 'ducha'])) return 'division'
  if (empieza(['puerta'])) return 'puerta'
  if (empieza(['ventan', 'proyectante', 'celosia'])) return 'ventana'
  if (empieza(['espej'])) return 'espejo'
  return null
}

/**
 * La sección que se tomó como elegida a mano en un ítem ya guardado: la que no
 * coincide con lo que dicen sus palabras (vino del vendedor, de la plantilla o
 * de la categoría del envío). Si coincide se toma como automática y se vuelve a
 * calcular si cambia la descripción.
 */
export function seccionElegidaDe(item: { seccion: Seccion | null; descripcion: string }): Seccion | null {
  return item.seccion && item.seccion !== adivinarSeccion(item.descripcion) ? item.seccion : null
}

/** La sección que se muestra de un ítem: la guardada o, si aún no tiene, la que dan sus palabras. */
export function seccionVisible(item: { seccion: Seccion | null; descripcion: string }): Seccion | null {
  return item.seccion ?? adivinarSeccion(item.descripcion)
}

/** Carpetas de una cotización, de la vista `cotizaciones_secciones`. */
export interface SeccionesCotizacion {
  secciones: Seccion[]
  /** Tiene algún ítem que no se pudo clasificar. */
  sin_clasificar: boolean
}

/**
 * Reparte una lista (cotizaciones u órdenes) en las carpetas: cuántas hay en
 * cada una y cuáles quedan en la elegida. Una fila cuenta en la carpeta de
 * cada uno de sus productos; sin cotización, sin ítems o con alguno que la base
 * no reconoció queda en «Sin clasificar».
 */
export function repartirEnCarpetas<T>(
  lista: T[],
  cotizacionDe: (fila: T) => string | null,
  seccionesPorCotizacion: Map<string, SeccionesCotizacion> | undefined,
  activa: FiltroSeccion,
) {
  const estaEn = (fila: T, filtro: FiltroSeccion) => {
    if (filtro === 'todas') return true
    const id = cotizacionDe(fila)
    const info = id ? seccionesPorCotizacion?.get(id) : undefined
    if (filtro === 'sin_clasificar') return !info || info.sin_clasificar
    return info?.secciones.includes(filtro) ?? false
  }
  const filtros: FiltroSeccion[] = ['todas', 'sin_clasificar', ...SECCIONES]
  const conteos = Object.fromEntries(
    filtros.map((f) => [f, lista.filter((fila) => estaEn(fila, f)).length])
  ) as Record<FiltroSeccion, number>
  return { conteos, filtradas: lista.filter((fila) => estaEn(fila, activa)) }
}
