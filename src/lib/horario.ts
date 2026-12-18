import { DIAS_SEMANA, aHHMM } from '@/lib/asistencia'
import type { HorarioTrabajo } from '@/types/database'

/** Día listo para guardar_horario (HH:MM). */
export interface DiaHorario {
  dia: number
  entrada: string
  salida: string
}

/** Un día del editor: si se trabaja y su turno (HH:MM). */
export interface DiaEditable {
  trabaja: boolean
  entrada: string
  salida: string
}

export type SemanaEditable = Record<number, DiaEditable>

/** Lunes a viernes 7:00–17:00, sábado 7:00–12:00: punto de partida sin horario guardado. */
export function semanaPorDefecto(): SemanaEditable {
  return Object.fromEntries(DIAS_SEMANA.map(({ dia }) => [
    dia,
    { trabaja: dia <= 6, entrada: '07:00', salida: dia === 6 ? '12:00' : '17:00' },
  ]))
}

/** Semana a partir de las filas guardadas; sin filas, la semana por defecto. */
export function semanaDe(filas: HorarioTrabajo[]): SemanaEditable {
  if (filas.length === 0) return semanaPorDefecto()
  const base = semanaPorDefecto()
  return Object.fromEntries(DIAS_SEMANA.map(({ dia }) => {
    const f = filas.find((h) => h.dia_semana === dia)
    return [dia, f ? { trabaja: true, entrada: aHHMM(f.entrada), salida: aHHMM(f.salida) } : { ...base[dia], trabaja: false }]
  }))
}

/** Los días que se trabajan, listos para guardar_horario. */
export function diasDe(semana: SemanaEditable): DiaHorario[] {
  return DIAS_SEMANA
    .filter(({ dia }) => semana[dia].trabaja)
    .map(({ dia }) => ({ dia, entrada: semana[dia].entrada, salida: semana[dia].salida }))
}

/** Primer error de la semana, o null si está bien. */
export function errorSemana(semana: SemanaEditable): string | null {
  for (const { dia, nombre } of DIAS_SEMANA) {
    const d = semana[dia]
    if (!d.trabaja) continue
    if (!d.entrada || !d.salida) return `Completa la entrada y la salida del ${nombre.toLowerCase()}`
    if (d.salida <= d.entrada) return `El ${nombre.toLowerCase()} la salida debe ser después de la entrada`
  }
  return null
}
