/** Formatos de contacto que comparten la lista y la ficha del cliente. */

import { soloDigitos } from './utils'

export function iniciales(nombre: string) {
  const p = nombre.trim().split(/\s+/).filter(Boolean)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?'
}

/** 3001234567 → 300 123 4567 (celular colombiano); lo demás se deja como lo escribieron. */
export function formatearTelefono(t: string | null) {
  if (!t) return null
  const d = soloDigitos(t)
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : t
}

/** Cédula o NIT con puntos de miles: 1000000000 → 1.000.000.000; 900123456-7 se respeta. */
export function formatearDocumento(t: string | null) {
  if (!t) return null
  // Con texto, no con Number: un número de más de 15 dígitos se redondea y mostraría otros.
  return /^\d{4,12}$/.test(t) ? t.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : t
}
