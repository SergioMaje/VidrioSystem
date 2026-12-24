import { DIAS_SEMANA, aHHMM } from '@/lib/asistencia'
import type { HorarioTrabajo } from '@/types/database'

/** Día listo para guardar_horario (HH:MM). La segunda jornada es opcional. */
export interface DiaHorario {
  dia: number
  entrada: string
  salida: string
  entrada_2?: string
  salida_2?: string
}

/** Una jornada del editor (HH:MM). */
export interface JornadaEditable {
  entrada: string
  salida: string
}

/** Un día del editor: si se trabaja, su primera jornada y, si la tiene, la segunda. */
export interface DiaEditable extends JornadaEditable {
  trabaja: boolean
  segunda: JornadaEditable | null
}

export type SemanaEditable = Record<number, DiaEditable>

/**
 * Lo que propone el botón «Segunda jornada». Si el día va de corrido hasta
 * después de la 1:00 p. m., lo parte en dos: la mañana hasta las 12:00 y la
 * tarde de 1:00 p. m. hasta la salida que tenía. Si no, propone una tarde
 * que empieza una hora después de la salida y termina a las 5:00 p. m.
 */
export function partirDia(d: JornadaEditable): Pick<DiaEditable, 'salida' | 'segunda'> {
  if (d.entrada < '12:00' && d.salida > '13:00') {
    return { salida: '12:00', segunda: { entrada: '13:00', salida: d.salida } }
  }
  const [h, m] = (d.salida || '12:00').split(':').map(Number)
  const entrada = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  return { salida: d.salida, segunda: { entrada, salida: entrada < '17:00' ? '17:00' : '' } }
}

/**
 * Punto de partida sin horario guardado: lunes a viernes 7:00–12:00 y
 * 1:00–5:00 p. m., sábado 7:00–12:00.
 */
export function semanaPorDefecto(): SemanaEditable {
  return Object.fromEntries(DIAS_SEMANA.map(({ dia }) => [
    dia,
    {
      trabaja: dia <= 6,
      entrada: '07:00',
      salida: '12:00',
      segunda: dia <= 5 ? { entrada: '13:00', salida: '17:00' } : null,
    },
  ]))
}

/** Semana a partir de las filas guardadas; sin filas, la semana por defecto. */
export function semanaDe(filas: HorarioTrabajo[]): SemanaEditable {
  if (filas.length === 0) return semanaPorDefecto()
  const base = semanaPorDefecto()
  return Object.fromEntries(DIAS_SEMANA.map(({ dia }) => {
    const f = filas.find((h) => h.dia_semana === dia)
    return [dia, f
      ? {
          trabaja: true,
          entrada: aHHMM(f.entrada),
          salida: aHHMM(f.salida),
          segunda: f.entrada_2 && f.salida_2 ? { entrada: aHHMM(f.entrada_2), salida: aHHMM(f.salida_2) } : null,
        }
      : { ...base[dia], trabaja: false }]
  }))
}

/** Los días que se trabajan, listos para guardar_horario. */
export function diasDe(semana: SemanaEditable): DiaHorario[] {
  return DIAS_SEMANA
    .filter(({ dia }) => semana[dia].trabaja)
    .map(({ dia }) => {
      const d = semana[dia]
      return {
        dia,
        entrada: d.entrada,
        salida: d.salida,
        ...(d.segunda ? { entrada_2: d.segunda.entrada, salida_2: d.segunda.salida } : {}),
      }
    })
}

/** Primer error de la semana, o null si está bien. */
export function errorSemana(semana: SemanaEditable): string | null {
  for (const { dia, nombre } of DIAS_SEMANA) {
    const d = semana[dia]
    const n = nombre.toLowerCase()
    if (!d.trabaja) continue
    if (!d.entrada || !d.salida) return `Completa la entrada y la salida del ${n}`
    if (d.salida <= d.entrada) return `El ${n} la salida debe ser después de la entrada`
    if (!d.segunda) continue
    if (!d.segunda.entrada || !d.segunda.salida) return `Completa la segunda jornada del ${n}`
    if (d.segunda.entrada < d.salida) return `El ${n} la segunda jornada debe empezar después de la salida de la primera`
    if (d.segunda.salida <= d.segunda.entrada) return `El ${n} la salida de la segunda jornada debe ser después de su entrada`
  }
  return null
}
