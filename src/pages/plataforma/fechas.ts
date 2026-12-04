/** Días sin actividad a partir de los cuales una vidriería se marca "sin uso". */
export const DIAS_SIN_USO = 14

export function diasDesde(fecha: string | null): number | null {
  if (!fecha) return null
  return Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000)
}

export function haceCuanto(fecha: string | null): string {
  const dias = diasDesde(fecha)
  if (dias === null) return 'Nunca'
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  if (dias < 30) return `Hace ${dias} días`
  const meses = Math.floor(dias / 30)
  return meses === 1 ? 'Hace 1 mes' : `Hace ${meses} meses`
}

export function sinUso(e: { activa: boolean; ultima_actividad: string | null }): boolean {
  return e.activa && (diasDesde(e.ultima_actividad) ?? Infinity) >= DIAS_SIN_USO
}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/
const mesCorto = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'America/Bogota' })
const hora = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })
const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })

/** Fecha del panel al estilo Apple: «3 dic 2026». Acepta AAAA-MM-DD o fecha con hora. */
export function fechaCorta(fecha: string): string {
  const iso = SOLO_FECHA.test(fecha) ? fecha : partes.format(new Date(fecha))
  const [a, m, d] = iso.split('-').map(Number)
  const mes = mesCorto.format(new Date(Date.UTC(a, m - 1, 15))).replace('.', '')
  return `${d} ${mes} ${a}`
}

/** «5:13 p. m.» */
export function horaCorta(fecha: string): string {
  return hora.format(new Date(fecha))
}

/** «3 dic 2026, 5:13 p. m.» */
export function fechaHoraCorta(fecha: string): string {
  return `${fechaCorta(fecha)}, ${horaCorta(fecha)}`
}

/** Etiqueta de mes para ejes: «ene», y con el año en enero o en la primera barra («ene 26»). */
export function etiquetaMesEje(iso: string, primera = false): string {
  const [a, m] = iso.split('-').map(Number)
  const mes = mesCorto.format(new Date(Date.UTC(a, m - 1, 15))).replace('.', '')
  return m === 1 || primera ? `${mes} ${String(a).slice(2)}` : mes
}
