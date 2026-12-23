import { escapar } from '@/lib/documentos'

/**
 * Negrita en los textos libres (notas, especificaciones, condiciones, mensaje
 * del recibo). Se guarda como `**texto**` en la base, igual que en Markdown:
 * así no hace falta migración, los textos viejos se ven igual y nunca se guarda
 * HTML que luego haya que limpiar.
 *
 * Como en Markdown, la marca pega con el texto (`**hola**`, no `** hola **`) y
 * no cruza saltos de línea; un `**` sin cerrar se imprime tal cual.
 */
const NEGRITA = /\*\*(?=\S)([^\n]*?\S)\*\*/g

/** Para los documentos impresos e imagen: escapa, marca la negrita y los saltos. */
export function textoConFormatoHtml(texto: string): string {
  // Escapar primero: lo que escribió el usuario nunca entra como HTML.
  return escapar(texto).replace(NEGRITA, '<strong>$1</strong>').replace(/\n/g, '<br/>')
}

/** Quita las marcas donde no cabe formato (Excel, textos de una línea). */
export function quitarMarcas(texto: string): string {
  return texto.replace(NEGRITA, '$1')
}

export type TramoTexto = { texto: string; negrita: boolean }

/** Parte una línea en tramos normales y en negrita, para pintarla en React. */
export function tramosConFormato(linea: string): TramoTexto[] {
  const tramos: TramoTexto[] = []
  let desde = 0
  for (const m of linea.matchAll(NEGRITA)) {
    const i = m.index ?? 0
    if (i > desde) tramos.push({ texto: linea.slice(desde, i), negrita: false })
    tramos.push({ texto: m[1], negrita: true })
    desde = i + m[0].length
  }
  if (desde < linea.length) tramos.push({ texto: linea.slice(desde), negrita: false })
  return tramos
}

/** Reemplazo a aplicar en el cuadro: cambiar `[desde, hasta)` por `texto` y seleccionar `[selInicio, selFin)`. */
export type CambioNegrita = { desde: number; hasta: number; texto: string; selInicio: number; selFin: number }

const ENVUELTA = /^\*\*(?=\S)[^\n]*\S\*\*$/

/**
 * Pone o quita la negrita de la selección (botón N y Ctrl+B).
 * - Sin selección: inserta `****` con el cursor en medio.
 * - Selección ya envuelta (con o sin los `**` dentro): los quita.
 * - Si no: envuelve cada línea, sin los espacios de los bordes (doble clic en
 *   una palabra suele traer el espacio de después).
 */
export function alternarNegrita(valor: string, inicio: number, fin: number): CambioNegrita {
  if (inicio === fin) {
    return { desde: inicio, hasta: fin, texto: '****', selInicio: inicio + 2, selFin: inicio + 2 }
  }
  const sel = valor.slice(inicio, fin)

  // Los `**` quedaron justo afuera de la selección.
  if (!sel.includes('\n') && valor.slice(inicio - 2, inicio) === '**' && valor.slice(fin, fin + 2) === '**' && inicio >= 2) {
    return { desde: inicio - 2, hasta: fin + 2, texto: sel, selInicio: inicio - 2, selFin: fin - 2 }
  }

  const lineas = sel.split('\n')
  const conTexto = lineas.filter((l) => l.trim())
  if (conTexto.length === 0) {
    return { desde: inicio, hasta: fin, texto: sel, selInicio: inicio, selFin: fin }
  }

  const quitar = conTexto.every((l) => ENVUELTA.test(l.trim()))
  const texto = lineas
    .map((l) => {
      const m = /^(\s*)(.*?)(\s*)$/.exec(l)!
      const [, antes, medio, despues] = m
      if (!medio) return l
      const nuevo = quitar ? medio.slice(2, -2) : `**${medio}**`
      return antes + nuevo + despues
    })
    .join('\n')
  return { desde: inicio, hasta: fin, texto, selInicio: inicio, selFin: inicio + texto.length }
}
