import { useSyncExternalStore } from 'react'
import { ATAJO_ALT, ATAJO_CTRL, ES_MAC } from '@/hooks/useAtajoConfirmar'

/**
 * Atajos que cada usuario puede cambiar y restablecer.
 *
 * Se guardan por usuario en este aparato (localStorage): un Mac y un PC tienen
 * teclados distintos, así que lo cómodo en uno no tiene por qué servir en el otro.
 * Las teclas básicas (↑/↓ en filas, Enter, Esc, Ctrl+Enter) no se cambian.
 */

/** Una combinación. `mod` es Ctrl en Windows/Linux y ⌘ en Mac. */
export interface Combo {
  key: string
  mod?: boolean
  alt?: boolean
  shift?: boolean
}

export type AccionAtajo =
  | 'seccionAnterior'
  | 'seccionSiguiente'
  | 'pestanaAnterior'
  | 'pestanaSiguiente'
  | 'primeraFila'
  | 'ultimaFila'
  | 'buscar'
  | 'ayuda'

export const ACCIONES_ATAJO: { id: AccionAtajo; nombre: string; grupo: 'Moverse' | 'Listados' | 'Ayuda'; defecto: Combo }[] = [
  { id: 'seccionAnterior', nombre: 'Sección anterior del menú', grupo: 'Moverse', defecto: { key: 'ArrowUp', alt: true } },
  { id: 'seccionSiguiente', nombre: 'Sección siguiente del menú', grupo: 'Moverse', defecto: { key: 'ArrowDown', alt: true } },
  { id: 'pestanaAnterior', nombre: 'Pestaña anterior', grupo: 'Moverse', defecto: { key: 'ArrowLeft' } },
  { id: 'pestanaSiguiente', nombre: 'Pestaña siguiente', grupo: 'Moverse', defecto: { key: 'ArrowRight' } },
  // Mac no tiene Inicio/Fin: allí lo normal es ⌘↑/⌘↓.
  { id: 'primeraFila', nombre: 'Primera fila del listado', grupo: 'Listados', defecto: ES_MAC ? { key: 'ArrowUp', mod: true } : { key: 'Home' } },
  { id: 'ultimaFila', nombre: 'Última fila del listado', grupo: 'Listados', defecto: ES_MAC ? { key: 'ArrowDown', mod: true } : { key: 'End' } },
  { id: 'buscar', nombre: 'Ir al buscador', grupo: 'Listados', defecto: { key: '/' } },
  { id: 'ayuda', nombre: 'Abrir la lista de atajos', grupo: 'Ayuda', defecto: { key: '?' } },
]

const DEFECTOS = Object.fromEntries(ACCIONES_ATAJO.map((a) => [a.id, a.defecto])) as Record<AccionAtajo, Combo>

// ---------- Almacén (fuera de React: lo lee también el listener global) ----------

let clave: string | null = null
let personalizados: Partial<Record<AccionAtajo, Combo>> = {}
let actuales: Record<AccionAtajo, Combo> = { ...DEFECTOS }
const oyentes = new Set<() => void>()

function recalcular() {
  actuales = { ...DEFECTOS, ...personalizados }
  oyentes.forEach((f) => f())
}

function guardar() {
  if (!clave) return
  try {
    if (Object.keys(personalizados).length) localStorage.setItem(clave, JSON.stringify(personalizados))
    else localStorage.removeItem(clave)
  } catch {
    // Sin almacenamiento (modo privado estricto): vale para esta sesión.
  }
}

/** Carga los atajos del usuario que entró (null = nadie: quedan los de fábrica). */
export function cargarAtajosDeUsuario(usuarioId: string | null) {
  const nueva = usuarioId ? `vidriosystem:atajos:${usuarioId}` : null
  if (nueva === clave) return
  clave = nueva
  personalizados = {}
  if (clave) {
    try {
      const crudo = JSON.parse(localStorage.getItem(clave) ?? '{}') as Record<string, Combo>
      for (const a of ACCIONES_ATAJO) {
        const c = crudo[a.id]
        if (c && typeof c.key === 'string' && c.key) personalizados[a.id] = c
      }
    } catch {
      personalizados = {}
    }
  }
  recalcular()
}

export const atajosActuales = () => actuales

export function cambiarAtajo(id: AccionAtajo, combo: Combo) {
  if (mismoCombo(combo, DEFECTOS[id])) delete personalizados[id]
  else personalizados[id] = combo
  guardar()
  recalcular()
}

export function restablecerAtajo(id: AccionAtajo) {
  delete personalizados[id]
  guardar()
  recalcular()
}

export function restablecerTodos() {
  personalizados = {}
  guardar()
  recalcular()
}

export const esPersonalizado = (id: AccionAtajo) => id in personalizados

/** Los atajos vigentes, y se vuelve a pintar cuando cambian. */
export function useAtajos() {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
    atajosActuales
  )
}

// ---------- Teclas ----------

export const mismoCombo = (a: Combo, b: Combo) =>
  a.key === b.key && !!a.mod === !!b.mod && !!a.alt === !!b.alt && !!a.shift === !!b.shift

/** Solo modificadores, sin tecla todavía. */
const SOLO_MODIFICADOR = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Fn']

/**
 * La combinación de un evento, o null si no sirve como atajo (solo un
 * modificador, o la tecla Ctrl en Mac / ⊞ en Windows, que no se usan).
 */
export function comboDeEvento(e: KeyboardEvent): Combo | null {
  if (SOLO_MODIFICADOR.includes(e.key) || e.key === 'Dead' || e.key === 'Unidentified') return null
  let alt = e.altKey
  let mod = ES_MAC ? e.metaKey : e.ctrlKey
  const otro = ES_MAC ? e.ctrlKey : e.metaKey
  // AltGr en Windows llega como Ctrl+Alt: con él se escriben @, #, etc. No es atajo.
  if (!ES_MAC && e.ctrlKey && e.altKey && e.getModifierState?.('AltGraph')) {
    alt = false
    mod = false
  }
  if (otro) return null
  let key = e.key
  let shift = e.shiftKey
  if (key.length === 1) {
    // Con ⌥ (Mac) o Ctrl la letra cambia (⌥S = ß): se usa la tecla física.
    if ((alt || mod) && /^(Key[A-Z]|Digit\d)$/.test(e.code)) key = e.code.slice(-1)
    key = key.toLowerCase()
    // En un carácter, Shift ya está en el propio carácter (? es Shift+/ o Shift+').
    shift = false
  }
  return { key, ...(mod && { mod }), ...(alt && { alt }), ...(shift && { shift }) }
}

export const coincide = (e: KeyboardEvent, combo: Combo) => {
  const c = comboDeEvento(e)
  return !!c && mismoCombo(c, combo)
}

const NOMBRES_TECLA: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Home: 'Inicio', End: 'Fin', PageUp: 'RePág', PageDown: 'AvPág',
  ' ': 'Espacio', Delete: 'Supr', Insert: 'Insert',
}

/** Las teclas de un combo, para mostrarlas cada una en su `<Kbd>`. */
export function teclasDeCombo(c: Combo): string[] {
  const teclas: string[] = []
  if (c.mod) teclas.push(ATAJO_CTRL)
  if (c.alt) teclas.push(ATAJO_ALT)
  if (c.shift) teclas.push(ES_MAC ? '⇧' : 'Shift')
  teclas.push(NOMBRES_TECLA[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key))
  return teclas
}

/**
 * Por qué no se puede usar un combo, o null si sirve. Quedan fuera las teclas
 * fijas de la app y las que el navegador no deja tomar (cerrar pestaña, etc.).
 */
export function motivoRechazo(c: Combo, id: AccionAtajo): string | null {
  const simple = !c.mod && !c.alt
  if (['Tab', 'Escape'].includes(c.key)) return 'Tab y Esc no se pueden usar.'
  if (simple && ['Enter', 'ArrowUp', 'ArrowDown', ' ', 'Backspace'].includes(c.key))
    return 'Esa tecla ya la usa la app (filas, confirmar o escribir). Combínala con ' + ATAJO_CTRL + ' o ' + ATAJO_ALT + '.'
  if (c.mod && ['w', 't', 'n', 'q', 'r', 'l'].includes(c.key))
    return 'El navegador no deja usar esa combinación (cierra, abre o recarga pestañas).'
  if (c.mod && c.key === 'Enter') return `${ATAJO_CTRL}+Enter ya confirma cobros y cierres.`
  if (simple && c.key.length === 1 && /[\p{L}\p{N}]/u.test(c.key))
    return 'Una letra o número sola se escribe por error. Combínala con ' + ATAJO_CTRL + ' o ' + ATAJO_ALT + '.'
  const otra = ACCIONES_ATAJO.find((a) => a.id !== id && mismoCombo(actuales[a.id], c))
  if (otra) return `Ya la usa «${otra.nombre}».`
  return null
}
