import type { Asistencia, EstadoAsistencia, HorarioTrabajo } from '@/types/database'

/** Estados del día: etiqueta y color del punto (variables del tema). */
export const ESTADO_ASISTENCIA: Record<EstadoAsistencia, { label: string; punto: string }> = {
  asistio: { label: 'Asistió', punto: 'bg-apple-verde' },
  falto: { label: 'Faltó', punto: 'bg-apple-rojo' },
  permiso: { label: 'Permiso', punto: 'bg-apple-azul' },
  incapacidad: { label: 'Incapacidad', punto: 'bg-apple-morado' },
  vacaciones: { label: 'Vacaciones o descanso', punto: 'bg-gris-400' },
}

export const ESTADOS_ASISTENCIA = Object.keys(ESTADO_ASISTENCIA) as EstadoAsistencia[]

/** Estados que guardan horas de llegada y salida. */
export const estadoConHoras = (e: EstadoAsistencia | null | undefined) => e === 'asistio' || e === 'permiso'

/** ISO: 1 = lunes … 7 = domingo. */
export const DIAS_SEMANA = [
  { dia: 1, nombre: 'Lunes', corto: 'lun' },
  { dia: 2, nombre: 'Martes', corto: 'mar' },
  { dia: 3, nombre: 'Miércoles', corto: 'mié' },
  { dia: 4, nombre: 'Jueves', corto: 'jue' },
  { dia: 5, nombre: 'Viernes', corto: 'vie' },
  { dia: 6, nombre: 'Sábado', corto: 'sáb' },
  { dia: 7, nombre: 'Domingo', corto: 'dom' },
] as const

/** Día ISO de una fecha YYYY-MM-DD (sin pasar por UTC). */
export function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number)
  return ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1
}

/** «07:00:00» → «07:00» (para <input type="time">). */
export const aHHMM = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')

/** «07:00:00» → «7:00 a. m.»; «18:40» → «6:40 p. m.». Espejo de `hora_12` en la base. */
export function horaCorta(t: string | null | undefined): string {
  if (!t) return ''
  const [hh, m] = t.split(':')
  const h = Number(hh)
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}`
}

/** «7:00 a. m.–5:00 p. m.» o «No laboral». */
export function etiquetaTurno(entrada: string | null | undefined, salida: string | null | undefined): string {
  return entrada && salida ? `${horaCorta(entrada)}–${horaCorta(salida)}` : 'No laboral'
}

const minutos = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** «1,5 h» */
export const formatHoras = (h: number) => `${h.toLocaleString('es-CO', { maximumFractionDigits: 2 })} h`

/** «12 min» o «1 h 05 min». */
export function formatMinutosTarde(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h} h ${String(r).padStart(2, '0')} min` : `${h} h`
}

/**
 * Llegada tarde y horas extra. Espejo de `calcular_asistencia` en la base:
 * solo cuenta lo trabajado después de la salida (en día no laboral, todo), en
 * bloques completos de media hora. Llegar antes no suma.
 */
export function calcularAsistencia(
  estado: EstadoAsistencia | null,
  llegada: string | null,
  salida: string | null,
  turnoEntrada: string | null,
  turnoSalida: string | null,
): { minutosTarde: number; horasExtra: number } {
  if (estado !== 'asistio') return { minutosTarde: 0, horasExtra: 0 }
  const minutosTarde = turnoEntrada && llegada ? Math.max(0, minutos(llegada) - minutos(turnoEntrada)) : 0
  if (!salida) return { minutosTarde, horasExtra: 0 }
  const trabajados = turnoSalida
    ? Math.max(0, minutos(salida) - minutos(turnoSalida))
    : llegada ? minutos(salida) - minutos(llegada) : 0
  return { minutosTarde, horasExtra: Math.floor(trabajados / 30) * 0.5 }
}

/**
 * Turno de un trabajador para una fecha, como `turno_de` en la base: festivo o
 * día sin fila = no laboral (null).
 */
export function turnoDe(
  horarios: HorarioTrabajo[],
  empleado: { id: string; horario_propio: boolean },
  fecha: string,
  festivo: boolean,
): { entrada: string; salida: string } | null {
  if (festivo) return null
  const dia = diaSemana(fecha)
  const fila = horarios.find((h) =>
    h.dia_semana === dia && (empleado.horario_propio ? h.empleado_id === empleado.id : h.empleado_id === null))
  return fila ? { entrada: fila.entrada, salida: fila.salida } : null
}

/** Asistencia con el estado de su movimiento en la libreta. */
export type AsistenciaConMovimiento = Asistencia & {
  movimiento: { anulado_at: string | null } | null
}

/** ¿Sus horas extra ya están vivas en la libreta? */
export const extrasPasadas = (a: AsistenciaConMovimiento) => !!a.movimiento && !a.movimiento.anulado_at

/** Totales de una lista de días (para la quincena de un trabajador). */
export function totalesAsistencia(asistencias: AsistenciaConMovimiento[]) {
  const t = { asistio: 0, falto: 0, permiso: 0, incapacidad: 0, vacaciones: 0, minutosTarde: 0, llegadasTarde: 0, extrasPasadas: 0, extrasPendientes: 0 }
  for (const a of asistencias) {
    t[a.estado] += 1
    t.minutosTarde += a.minutos_tarde
    if (a.minutos_tarde > 0) t.llegadasTarde += 1
    if (Number(a.horas_extra) > 0) {
      if (extrasPasadas(a)) t.extrasPasadas += Number(a.horas_extra)
      else t.extrasPendientes += Number(a.horas_extra)
    }
  }
  return t
}

/**
 * Lee una hora escrita a mano, con a. m./p. m. o en 24 horas: «7», «712»,
 * «7:12 am», «640p», «6:40 p. m.», «1840». Sin a. m./p. m., de la 1 a las 5
 * se toma como de la tarde (nadie entra a la vidriería a las 3 de la mañana).
 * Devuelve «HH:MM», '' si está vacío, o null si no es una hora válida.
 */
export function leerHora(texto: string): string | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, '')
  if (!t) return ''
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?(?:([ap])\.?(?:m\.?)?)?$/.exec(t)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  const sufijo = m[3]
  if (min > 59) return null
  if (sufijo) {
    if (h < 1 || h > 12) return null
    if (sufijo === 'p' && h < 12) h += 12
    if (sufijo === 'a' && h === 12) h = 0
  } else {
    if (h > 23) return null
    if (h >= 1 && h <= 5) h += 12
  }
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

const horaBogotaFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Hora actual en Colombia, «HH:MM» (24 h). */
export function horaBogota(ahora = new Date()): string {
  return horaBogotaFmt.format(ahora)
}

/**
 * Recordatorio de hoy: la salida del horario general de la empresa y si ya
 * empezó la ventana de aviso (X minutos antes). null si hoy no es laboral
 * para la empresa (sin turno o festivo).
 */
export function recordatorioDeHoy(
  horarios: HorarioTrabajo[],
  hoy: string,
  festivoHoy: boolean,
  minutosAntes: number,
  ahora: string,
): { salida: string; activo: boolean } | null {
  if (festivoHoy) return null
  const dia = diaSemana(hoy)
  const fila = horarios.find((h) => h.empleado_id === null && h.dia_semana === dia)
  if (!fila) return null
  return { salida: fila.salida, activo: minutos(ahora) >= minutos(fila.salida) - minutosAntes }
}

/** «2 sin salida · 1 sin anotar · 1,5 h extra por pasar». */
export function describirPendiente(p: { sin_anotar: number; sin_salida: number; extras_por_pasar: number }): string {
  return [
    p.sin_salida > 0 && `${p.sin_salida} sin salida`,
    p.sin_anotar > 0 && `${p.sin_anotar} sin anotar`,
    p.extras_por_pasar > 0 && `${formatHoras(p.extras_por_pasar)} extra por pasar`,
  ].filter(Boolean).join(' · ')
}
