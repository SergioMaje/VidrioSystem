/**
 * Navegación con teclado sobre el DOM de la página actual. Las páginas solo
 * marcan sus elementos con atributos `data-*`; `useAtajosGlobales` decide
 * cuándo llamar a estas funciones.
 *
 * - `data-fila`: fila de un listado que se abre con clic (↑/↓ y Enter).
 * - `data-busqueda`: el buscador del listado (/ y ↑ desde la primera fila).
 * - `data-pestanas-flechas`: TabsList que cambia con ←/→.
 * - `data-volver`: botón "volver" de la página (Escape).
 * - `data-campos-flechas`: bloque de formulario cuyas casillas se recorren
 *   con ←/→ (también dentro de diálogos). Las flechas no salen del bloque.
 */

/** Props para un `<tr>` que se abre con clic: entra en la navegación con flechas. */
export const FILA_NAVEGABLE = { tabIndex: -1, 'data-fila': '' } as const

/** Resaltado de la fila con foco; se suma al className del `<tr>`. */
export const filaNavegableClase =
  'focus:bg-muted/60 focus:outline-none focus:shadow-[inset_3px_0_0_hsl(var(--primary))]'

export const esEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

/** Diálogo, menú o lista desplegable abiertos: ellos manejan su teclado. */
export const hayCapaAbierta = () =>
  !!document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')

/** Elementos que ya usan las flechas por su cuenta (Radix los maneja). */
export const manejaSusFlechas = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  !!el.closest('[role="tablist"], [role="radiogroup"], [role="menubar"], [aria-expanded="true"]')

const principal = () => document.querySelector('main')

const visible = (el: HTMLElement) => el.offsetParent !== null

export function filasNavegables(): HTMLElement[] {
  const main = principal()
  if (!main) return []
  return Array.from(main.querySelectorAll<HTMLElement>('[data-fila]')).filter(visible)
}

export const esFila = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement && el.hasAttribute('data-fila')

export function buscadorDePagina(): HTMLInputElement | null {
  const el = principal()?.querySelector<HTMLInputElement>('[data-busqueda]')
  return el && visible(el) ? el : null
}

/**
 * Mueve el foco entre las filas. Devuelve false si no hay filas (para que la
 * página haga su scroll normal). Desde la primera fila, ↑ vuelve al buscador.
 */
export function moverFila(destino: 1 | -1 | 'inicio' | 'fin', actual: EventTarget | null): boolean {
  const filas = filasNavegables()
  if (filas.length === 0) return false
  const indice = esFila(actual) ? filas.indexOf(actual) : -1

  let siguiente: number
  if (destino === 'inicio') siguiente = 0
  else if (destino === 'fin') siguiente = filas.length - 1
  else if (indice === -1) siguiente = destino === 1 ? 0 : filas.length - 1
  else siguiente = indice + destino

  if (siguiente < 0) {
    const buscador = buscadorDePagina()
    if (buscador) buscador.focus()
    return true
  }
  const fila = filas[Math.min(siguiente, filas.length - 1)]
  fila.focus()
  fila.scrollIntoView({ block: 'nearest' })
  return true
}

/** Pasa a la pestaña vecina del TabsList marcado. False si la página no tiene. */
export function cambiarPestana(delta: 1 | -1): boolean {
  const lista = principal()?.querySelector<HTMLElement>('[data-pestanas-flechas]')
  if (!lista) return false
  const pestanas = Array.from(lista.querySelectorAll<HTMLButtonElement>('[role="tab"]')).filter(
    (p) => !p.disabled
  )
  const activa = pestanas.findIndex((p) => p.getAttribute('data-state') === 'active')
  const vecina = pestanas[activa + delta]
  if (!vecina) return true
  // Radix activa la pestaña al recibir el foco (activación automática), no en
  // click. Se suelta el foco después para que ↑/↓ sigan yendo a las filas.
  vecina.focus()
  vecina.blur()
  return true
}

// `date` queda fuera: ahí ←/→ cambian entre día, mes y año.
const SELECTOR_CAMPO = [
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="date"]):not([type="file"])',
  'textarea',
  'button[role="combobox"]',
].join(', ')

function camposDe(contenedor: HTMLElement): HTMLElement[] {
  return Array.from(contenedor.querySelectorAll<HTMLElement>(SELECTOR_CAMPO)).filter(
    (el) => visible(el) && !(el as HTMLInputElement).disabled && !(el as HTMLInputElement).readOnly
  )
}

/**
 * Si ←/→ deben salir de la casilla. En texto, solo con el cursor en el borde
 * (o todo seleccionado); en number/email el navegador no expone el cursor
 * (`selectionStart` es null), así que se sale siempre.
 */
function puedeSalir(el: HTMLElement, delta: 1 | -1): boolean {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return true
  const { selectionStart: inicio, selectionEnd: fin, value } = el
  if (inicio === null || fin === null) return true
  if (inicio === 0 && fin === value.length) return true
  if (inicio !== fin) return false
  return delta === -1 ? inicio === 0 : inicio === value.length
}

/**
 * Pasa el foco a la casilla vecina dentro del bloque `data-campos-flechas`.
 * Devuelve false si la tecla debe seguir su curso normal (fuera de un bloque
 * o con el cursor a mitad del texto). En el borde del bloque no se mueve.
 */
export function moverCampo(delta: 1 | -1, objetivo: EventTarget | null): boolean {
  if (!(objetivo instanceof HTMLElement)) return false
  const bloque = objetivo.closest<HTMLElement>('[data-campos-flechas]')
  if (!bloque || !objetivo.matches(SELECTOR_CAMPO) || !puedeSalir(objetivo, delta)) return false
  const campos = camposDe(bloque)
  const indice = campos.indexOf(objetivo)
  if (indice === -1) return false
  const vecino = campos[indice + delta]
  if (!vecino) return true
  vecino.focus()
  // Seleccionado: lo que se escriba reemplaza el valor, como en una hoja de cálculo.
  if (vecino instanceof HTMLInputElement || vecino instanceof HTMLTextAreaElement) vecino.select()
  vecino.scrollIntoView({ block: 'nearest' })
  return true
}

export function botonVolver(): HTMLElement | null {
  // El de la página o el de la barra de arriba (BotonVolver).
  return principal()?.querySelector<HTMLElement>('[data-volver]') ?? document.querySelector<HTMLElement>('header [data-volver]')
}
