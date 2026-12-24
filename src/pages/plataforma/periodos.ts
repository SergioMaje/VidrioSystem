import type { GrupoActividad } from '@/types/database'

/**
 * Periodos del selector de los gráficos, como en las estadísticas de YouTube Studio:
 * ventanas móviles, meses y años del calendario, desde siempre y un rango propio.
 * Fechas en texto ISO (AAAA-MM-DD) con la fecha local de Colombia.
 */

export interface Rango {
  desde: string | null // null = desde la primera cotización
  hasta: string
  grupo: GrupoActividad
}

export interface Periodo {
  id: string
  nombre: string
  actual: Rango
  /** Periodo con el que se compara; null si no aplica (desde siempre). */
  anterior: Rango | null
}

export type IdPeriodo =
  | 'd7'
  | 'd28'
  | 'd90'
  | 'd365'
  | 'mes_actual'
  | 'mes_anterior'
  | 'anio_actual'
  | 'anio_anterior'
  | 'siempre'
  | 'personalizado'

export function hoyISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
}

function aFecha(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}
function aISO(f: Date): string {
  return f.toISOString().slice(0, 10)
}
function masDias(iso: string, n: number): string {
  const f = aFecha(iso)
  f.setUTCDate(f.getUTCDate() + n)
  return aISO(f)
}
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 86_400_000) + 1
}
function inicioMes(iso: string, desplazar = 0): string {
  const f = aFecha(iso)
  return aISO(new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + desplazar, 1)))
}
function finMes(iso: string): string {
  const f = aFecha(iso)
  return aISO(new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)))
}
/** El mismo día un mes (o año) atrás, sin pasarse del último día de ese mes. */
function mismoDiaAtras(iso: string, meses: number): string {
  const f = aFecha(iso)
  const ultimo = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() - meses + 1, 0)).getUTCDate()
  return aISO(new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() - meses, Math.min(f.getUTCDate(), ultimo))))
}

/** Día a día hasta ~3 meses; por semana hasta ~1 año y medio; por mes después. */
export function grupoPara(dias: number): GrupoActividad {
  if (dias <= 92) return 'dia'
  if (dias <= 550) return 'semana'
  return 'mes'
}

function movil(dias: number, hoy: string): Pick<Periodo, 'actual' | 'anterior'> {
  const desde = masDias(hoy, -(dias - 1))
  const grupo = grupoPara(dias)
  return {
    actual: { desde, hasta: hoy, grupo },
    anterior: { desde: masDias(desde, -dias), hasta: masDias(desde, -1), grupo },
  }
}

/** Rango propio: se compara con los mismos días justo antes. */
export function personalizado(desde: string, hasta: string): Periodo {
  const dias = diasEntre(desde, hasta)
  const grupo = grupoPara(dias)
  return {
    id: 'personalizado',
    nombre: 'Personalizado',
    actual: { desde, hasta, grupo },
    anterior: { desde: masDias(desde, -dias), hasta: masDias(desde, -1), grupo },
  }
}

const nombreMes = new Intl.DateTimeFormat('es-CO', { month: 'long', timeZone: 'UTC' })

export function periodo(id: Exclude<IdPeriodo, 'personalizado'>, hoy = hoyISO()): Periodo {
  const anio = Number(hoy.slice(0, 4))
  switch (id) {
    case 'd7':
      return { id, nombre: 'Últimos 7 días', ...movil(7, hoy) }
    case 'd28':
      return { id, nombre: 'Últimos 28 días', ...movil(28, hoy) }
    case 'd90':
      return { id, nombre: 'Últimos 90 días', ...movil(90, hoy) }
    case 'd365':
      return { id, nombre: 'Últimos 365 días', ...movil(365, hoy) }
    case 'mes_actual': {
      const desde = inicioMes(hoy)
      return {
        id,
        nombre: capitalizar(nombreMes.format(aFecha(desde))),
        actual: { desde, hasta: hoy, grupo: 'dia' },
        anterior: { desde: inicioMes(hoy, -1), hasta: mismoDiaAtras(hoy, 1), grupo: 'dia' },
      }
    }
    case 'mes_anterior': {
      const desde = inicioMes(hoy, -1)
      return {
        id,
        nombre: capitalizar(nombreMes.format(aFecha(desde))),
        actual: { desde, hasta: finMes(desde), grupo: 'dia' },
        anterior: { desde: inicioMes(hoy, -2), hasta: finMes(inicioMes(hoy, -2)), grupo: 'dia' },
      }
    }
    case 'anio_actual':
      return {
        id,
        nombre: String(anio),
        actual: { desde: `${anio}-01-01`, hasta: hoy, grupo: 'mes' },
        anterior: { desde: `${anio - 1}-01-01`, hasta: mismoDiaAtras(hoy, 12), grupo: 'mes' },
      }
    case 'anio_anterior':
      return {
        id,
        nombre: String(anio - 1),
        actual: { desde: `${anio - 1}-01-01`, hasta: `${anio - 1}-12-31`, grupo: 'mes' },
        anterior: { desde: `${anio - 2}-01-01`, hasta: `${anio - 2}-12-31`, grupo: 'mes' },
      }
    case 'siempre':
      return { id, nombre: 'Desde siempre', actual: { desde: null, hasta: hoy, grupo: 'mes' }, anterior: null }
  }
}

export const MENU_PERIODOS: Exclude<IdPeriodo, 'personalizado'>[][] = [
  ['d7', 'd28', 'd90', 'd365'],
  ['mes_actual', 'mes_anterior'],
  ['anio_actual', 'anio_anterior'],
  ['siempre'],
]

function capitalizar(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const mesCorto = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' })

/** «6 nov» o «6 nov 2026» (sin el «de» ni el punto que pone Intl en español). */
function fechaCorta(iso: string, conAnio = false): string {
  const f = aFecha(iso)
  const mes = mesCorto.format(f).replace('.', '')
  return `${f.getUTCDate()} ${mes}${conAnio ? ` ${f.getUTCFullYear()}` : ''}`
}

/** «6 nov – 3 dic 2026» */
export function textoRango(desde: string | null, hasta: string): string {
  if (!desde) return `Hasta el ${fechaCorta(hasta, true)}`
  const mismoAnio = desde.slice(0, 4) === hasta.slice(0, 4)
  return `${fechaCorta(desde, !mismoAnio)} – ${fechaCorta(hasta, true)}`
}

const etiquetaMes = new Intl.DateTimeFormat('es-CO', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const mesLargo = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const diaLargo = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Texto del eje X. */
export function etiquetaEje(periodoISO: string, grupo: GrupoActividad): string {
  const f = aFecha(periodoISO)
  return grupo === 'mes' ? etiquetaMes.format(f).replace('.', '') : fechaCorta(periodoISO)
}

/** Texto de la burbuja: el día, la semana o el mes completo. */
export function etiquetaLarga(periodoISO: string, grupo: GrupoActividad): string {
  const f = aFecha(periodoISO)
  if (grupo === 'dia') return capitalizar(diaLargo.format(f))
  if (grupo === 'mes') return capitalizar(mesLargo.format(f))
  return `Semana del ${textoRango(periodoISO, masDias(periodoISO, 6))}`
}
