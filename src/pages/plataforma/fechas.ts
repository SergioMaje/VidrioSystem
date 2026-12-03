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
