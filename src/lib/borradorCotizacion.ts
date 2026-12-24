/**
 * Borrador local de una cotización en curso. Mientras el vendedor arma una
 * cotización, el formulario se copia en localStorage: si se va a otra sección,
 * recarga o se cierra la pestaña, al volver se recupera tal como estaba.
 *
 * Un borrador por vidriería, usuario y formulario (nueva, editar <id>,
 * agregar opción a <id>), para que en un computador compartido nadie vea el de
 * otro. Se borra al guardar, al descartar o a los 7 días.
 */

const PREFIJO = 'vidriosystem:borrador-cotizacion'
const VERSION = 1
const DIAS_VIGENCIA = 7

export type ModoBorrador = { modo: 'nueva' } | { modo: 'editar' | 'agregar'; id: string }

export type BorradorCotizacion<Datos> = {
  version: typeof VERSION
  /** Cuándo se guardó por última vez (ISO). */
  guardadoEn: string
  /**
   * El formulario como estaba al cargar. Al editar, si la cotización cambió en
   * la base desde entonces, el borrador ya no aplica.
   */
  inicial: string
  datos: Datos
}

export function claveBorrador(empresaId: string, usuarioId: string, m: ModoBorrador): string {
  const sufijo = m.modo === 'nueva' ? 'nueva' : `${m.modo}:${m.id}`
  return `${PREFIJO}:${empresaId}:${usuarioId}:${sufijo}`
}

export function leerBorrador<Datos>(clave: string): BorradorCotizacion<Datos> | null {
  try {
    const crudo = localStorage.getItem(clave)
    if (!crudo) return null
    const b = JSON.parse(crudo) as BorradorCotizacion<Datos>
    const vencido = Date.now() - new Date(b?.guardadoEn).getTime() > DIAS_VIGENCIA * 24 * 60 * 60 * 1000
    if (b?.version !== VERSION || typeof b.inicial !== 'string' || !b.datos || Number.isNaN(new Date(b.guardadoEn).getTime()) || vencido) {
      localStorage.removeItem(clave)
      return null
    }
    return b
  } catch {
    // JSON dañado o localStorage no disponible (modo privado): como si no hubiera.
    borrarBorrador(clave)
    return null
  }
}

export function guardarBorrador<Datos>(clave: string, inicial: string, datos: Datos): void {
  const b: BorradorCotizacion<Datos> = { version: VERSION, guardadoEn: new Date().toISOString(), inicial, datos }
  try {
    localStorage.setItem(clave, JSON.stringify(b))
  } catch {
    // Sin espacio o sin acceso: se sigue sin respaldo local.
  }
}

export function borrarBorrador(clave: string): void {
  try {
    localStorage.removeItem(clave)
  } catch {
    // Nada que hacer.
  }
}

// ── Partes del formulario que viven aparte (el ítem a medio armar, la pestaña) ──
// Se guardan bajo `<clave>:<parte>` para borrarlas junto con el borrador.

type ValorLocal<T> = { guardadoEn: string; valor: T }

export function claveParte(clave: string | null, parte: string): string | null {
  return clave ? `${clave}:${parte}` : null
}

export function leerParte<T>(clave: string | null): ValorLocal<T> | null {
  if (!clave) return null
  try {
    const crudo = localStorage.getItem(clave)
    if (!crudo) return null
    const v = JSON.parse(crudo) as ValorLocal<T>
    const t = new Date(v?.guardadoEn).getTime()
    if (Number.isNaN(t) || Date.now() - t > DIAS_VIGENCIA * 24 * 60 * 60 * 1000 || v.valor === undefined) {
      localStorage.removeItem(clave)
      return null
    }
    return v
  } catch {
    borrarBorrador(clave)
    return null
  }
}

/** Guarda la parte, o la quita si `valor` es null (no hay nada que conservar). */
export function guardarParte<T>(clave: string | null, valor: T | null): void {
  if (!clave) return
  if (valor === null) return borrarBorrador(clave)
  try {
    localStorage.setItem(clave, JSON.stringify({ guardadoEn: new Date().toISOString(), valor }))
  } catch {
    // Sin espacio o sin acceso.
  }
}

/** Claves de las partes guardadas de un borrador. */
function partesDe(clave: string): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(`${clave}:`))
  } catch {
    return []
  }
}

/** La fecha más reciente entre el borrador y sus partes; null si no hay nada. */
export function ultimoGuardado(clave: string): string | null {
  const fechas = [leerBorrador(clave)?.guardadoEn, ...partesDe(clave).map((k) => leerParte(k)?.guardadoEn)]
    .filter((f): f is string => !!f)
    .sort()
  return fechas.at(-1) ?? null
}

/** Hay algo del formulario por recuperar fuera del borrador principal. */
export function hayPartes(clave: string): boolean {
  return partesDe(clave).some((k) => leerParte(k) !== null)
}

/** Borra el borrador y todas sus partes. */
export function borrarTodo(clave: string): void {
  borrarBorrador(clave)
  partesDe(clave).forEach(borrarBorrador)
}

/** "hace un momento", "hace 5 min", "hace 2 h", "hace 3 días". */
export function haceCuanto(iso: string, ahora = Date.now()): string {
  const min = Math.floor((ahora - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const horas = Math.floor(min / 60)
  if (horas < 24) return `hace ${horas} h`
  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`
}
