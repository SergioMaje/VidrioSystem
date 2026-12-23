import type { CanvasTexture } from 'three'
import { lienzo, type Paleta } from './materiales'

/** Lo que va impreso o en pantalla dentro de las escenas. Todos los datos son inventados. */
const LETRA = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
type C = CanvasRenderingContext2D
type Alinea = 'left' | 'right' | 'center'

function texto(c: C, t: string, x: number, y: number, tam: number, color: string, peso = 400, alinea: Alinea = 'left', ancho?: number) {
  c.font = `${peso} ${tam}px ${LETRA}`
  c.fillStyle = color
  c.textAlign = alinea
  c.textBaseline = 'alphabetic'
  c.letterSpacing = `${-tam * (tam > 40 ? 0.025 : 0.008)}px`
  c.fillText(t, x, y, ancho)
}
function redondo(c: C, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = color
  c.fill()
}
function raya(c: C, x0: number, x1: number, y: number, color: string) {
  c.fillStyle = color
  c.fillRect(x0, y, x1 - x0, 2)
}
function punto(c: C, x: number, y: number, r: number, color: string) {
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fillStyle = color
  c.fill()
}
function chulo(c: C, x: number, y: number, r: number, color: string) {
  punto(c, x, y, r, color)
  c.strokeStyle = '#fff'
  c.lineWidth = r * 0.24
  c.lineCap = c.lineJoin = 'round'
  c.beginPath()
  c.moveTo(x - r * 0.42, y + r * 0.04)
  c.lineTo(x - r * 0.1, y + r * 0.36)
  c.lineTo(x + r * 0.46, y - r * 0.32)
  c.stroke()
}

type Tinte = 'claro' | 'bronce' | 'templado'
const TINTES: Record<Tinte, [string, string]> = {
  claro: ['#bfdfeb', '#eaf6fa'], bronce: ['#8d6a4d', '#c4a386'], templado: ['#8fc4b7', '#d3ece5'],
}

/** Dibujo plano de una ventana corrediza, como sale en la cotización. */
function ventanaPlana(c: C, x: number, y: number, w: number, h: number, tinte: Tinte) {
  const g = w * 0.026
  const marco = c.createLinearGradient(x, y, x + w, y + h)
  marco.addColorStop(0, '#dfe3e6'); marco.addColorStop(0.5, '#b4bbc1'); marco.addColorStop(1, '#d3d8dc')
  c.fillStyle = marco
  c.fillRect(x, y, w, h)
  const hw = (w - g * 2) / 2 + g
  for (const [hx, delante] of [[x + g, false], [x + w - g - hw, true]] as const) {
    c.fillStyle = delante ? '#c8ced3' : '#b9c0c6'
    c.fillRect(hx, y + g, hw, h - g * 2)
    const v = c.createLinearGradient(hx, y, hx + hw, y + h)
    const [a, b] = TINTES[tinte]
    v.addColorStop(0, a); v.addColorStop(0.42, b); v.addColorStop(0.43, a); v.addColorStop(1, b)
    c.fillStyle = v
    c.fillRect(hx + g, y + g * 2, hw - g * 2, h - g * 4)
    c.strokeStyle = 'rgba(40,50,60,.35)'
    c.lineWidth = 2
    c.strokeRect(hx, y + g, hw, h - g * 2)
  }
  c.strokeRect(x, y, w, h)
  redondo(c, x + w - g * 1.8, y + h / 2 - h * 0.09, g * 0.6, h * 0.18, g * 0.3, '#22262a')
}

/** Miniatura de cada producto de la lista. */
function miniatura(c: C, tipo: number, x: number, y: number, s: number, pal: Paleta) {
  redondo(c, x, y, s, s, s * 0.22, pal.oscuro ? '#2b2f34' : '#eef2f5')
  const m = s * 0.2
  c.lineWidth = s * 0.05
  c.strokeStyle = pal.oscuro ? '#b9c2ca' : '#76818b'
  const vidrio = pal.oscuro ? '#46606d' : '#c5e3ee'
  const caja = (a: number, b: number, w: number, h: number) => { c.fillStyle = vidrio; c.fillRect(a, b, w, h); c.strokeRect(a, b, w, h) }
  if (tipo === 0) { caja(x + m, y + m * 1.3, (s - m * 2) / 2, s - m * 2.6); caja(x + s / 2, y + m * 1.3, (s - m * 2) / 2, s - m * 2.6) }
  if (tipo === 1) { caja(x + m * 1.2, y + m * 0.8, (s - m * 2.4) / 2, s - m * 1.6); caja(x + s / 2, y + m * 0.8, (s - m * 2.4) / 2, s - m * 1.6) }
  if (tipo === 2) caja(x + m, y + m * 1.2, s - m * 2, s - m * 2.4)
  if (tipo === 3) { caja(x + m * 1.5, y + m * 0.8, s - m * 3, s - m * 1.6); punto(c, x + s - m * 1.9, y + s / 2, s * 0.035, c.strokeStyle as string) }
}

const COTIZACIONES = [
  ['Ventana corrediza', '180 × 120 cm', 'Laura Restrepo', '$ 860.000', 'Aprobada', 'verde'],
  ['División de baño', '140 × 190 cm', 'Hotel El Mirador', '$ 1.240.000', 'Enviada', 'azul'],
  ['Espejo biselado', '90 × 70 cm', 'Andrés Molina', '$ 215.000', 'Enviada', 'azul'],
  ['Puerta batiente', '95 × 210 cm', 'Café La Esquina', '$ 1.580.000', 'Borrador', 'tinta2'],
] as const
const CIFRAS = [['Por cobrar', '$ 2.340.000'], ['En el taller', '6 órdenes'], ['Ventas de hoy', '$ 1.120.000']]

/** La lista de cotizaciones, a la medida (en píxeles de página) que le toca en la portada. */
export function pantallaCotizaciones(w: number, h: number, pal: Paleta): CanvasTexture {
  const k = Math.min(3, 1500 / w)
  return lienzo(Math.round(w * k), Math.round(h * k), (c) => {
    c.scale(k, k)
    c.fillStyle = pal.papel
    c.fillRect(0, 0, w, h)
    const amplio = w >= 440
    const m = amplio ? 26 : 16
    const cab = amplio ? 72 : 52
    texto(c, 'Cotizaciones', m, cab / 2 + 8, amplio ? 22 : 17, pal.tinta, 600)
    const bw = amplio ? 142 : 116
    redondo(c, w - m - bw, cab / 2 - 14, bw, 28, 14, pal.azul)
    texto(c, 'Nueva cotización', w - m - bw / 2, cab / 2 + 4.5, amplio ? 13 : 11, '#fff', 500, 'center')
    let y = cab
    if (amplio) {
      raya(c, 0, w, y, pal.linea)
      CIFRAS.forEach(([a, b], i) => {
        const x = (w / 3) * i
        if (i) { c.fillStyle = pal.linea; c.fillRect(x, y, 1, 66) }
        texto(c, a, x + m, y + 27, 12.5, pal.tinta2)
        texto(c, b, x + m, y + 49, 16.5, pal.tinta, 600)
      })
      y += 66
    }
    const alto = (h - y) / COTIZACIONES.length
    COTIZACIONES.forEach(([prod, med, cli, val, est, col], i) => {
      raya(c, i ? m : 0, w, y, pal.linea)
      const s = Math.min(alto * 0.62, 46)
      miniatura(c, i, m, y + (alto - s) / 2, s, pal)
      const x = m + s + (amplio ? 14 : 10)
      const t = amplio ? 15.5 : 13
      const cy = y + alto / 2
      texto(c, prod, x, cy - 3, t, pal.tinta, 600)
      const usado = c.measureText(prod).width
      if (amplio) texto(c, med, x + usado + 8, cy - 3, t, pal.tinta2)
      texto(c, cli, x, cy + t + 1, t - 2, pal.tinta2)
      texto(c, val, w - m, cy - 3, t, pal.tinta, 600, 'right')
      texto(c, est, w - m, cy + t + 1, t - 2, pal.tinta2, 400, 'right')
      punto(c, w - m - c.measureText(est).width - 11, cy + t - 3.5, 4, pal[col])
      y += alto
    })
  })
}

export const OPCIONES = [
  { codigo: 'A', vidrio: 'Vidrio claro de 4 mm', valor: '$ 860.000', tinte: 'claro' as const },
  { codigo: 'B', vidrio: 'Vidrio bronce de 5 mm', valor: '$ 940.000', tinte: 'bronce' as const },
  { codigo: 'C', vidrio: 'Templado de 6 mm', valor: '$ 1.150.000', tinte: 'templado' as const },
]

/** Hoja de cotización de 84 × 124. `conDibujo` en falso deja el hueco para la ventana en 3D. */
export function hojaCotizacion(o: (typeof OPCIONES)[number]): CanvasTexture {
  return lienzo(840, 1240, (c) => {
    c.fillStyle = '#fdfdfc'
    c.fillRect(0, 0, 840, 1240)
    texto(c, `Opción ${o.codigo}`, 70, 132, 66, '#1d1d1f', 600)
    ventanaPlana(c, 70, 185, 700, 467, o.tinte)
    texto(c, 'Ventana corrediza', 70, 762, 54, '#1d1d1f', 600)
    texto(c, '180 × 120 cm', 70, 834, 48, '#5f6266')
    texto(c, o.vidrio, 70, 902, 48, '#5f6266')
    raya(c, 70, 770, 962, 'rgba(29,29,31,.12)')
    texto(c, o.valor, 70, 1066, 84, '#1d1d1f', 600)
    texto(c, 'COT-00128 · Válida por 15 días', 70, 1150, 38, '#85898e')
  })
}

export function chapaElegida(): CanvasTexture {
  return lienzo(128, 128, (c) => chulo(c, 64, 64, 62, '#0071e3'))
}

/** Pantalla del celular: 97 × 193, con el globo donde cae la hoja. */
export function pantallaChat(pal: Paleta): CanvasTexture {
  return lienzo(970, 1930, (c) => {
    c.fillStyle = pal.oscuro ? '#101214' : '#ece7e0'
    c.fillRect(0, 0, 970, 1930)
    c.fillStyle = pal.oscuro ? '#1d2023' : '#f8f8f8'
    c.fillRect(0, 0, 970, 250)
    texto(c, '9:41', 110, 82, 42, pal.tinta, 600)
    redondo(c, 800, 52, 66, 32, 9, pal.tinta)
    redondo(c, 870, 61, 6, 14, 3, pal.tinta)
    for (let i = 0; i < 4; i++) redondo(c, 712 + i * 17, 78 - i * 7, 11, 8 + i * 7, 3, pal.tinta)
    c.strokeStyle = pal.azul
    c.lineWidth = 9
    c.lineCap = c.lineJoin = 'round'
    c.beginPath(); c.moveTo(74, 160); c.lineTo(50, 186); c.lineTo(74, 212); c.stroke()
    punto(c, 156, 186, 42, '#8fb6a8')
    texto(c, 'LR', 156, 199, 36, '#fff', 600, 'center')
    texto(c, 'Laura Restrepo', 222, 181, 44, pal.tinta, 600)
    texto(c, 'en línea', 222, 224, 32, pal.tinta2)
    redondo(c, 84, 302, 802, 1296, 46, pal.oscuro ? '#134d37' : '#d9f6cc')
    redondo(c, 40, 1800, 760, 88, 44, pal.oscuro ? '#1d2023' : '#fff')
    texto(c, 'Mensaje', 88, 1858, 38, pal.tinta2)
    punto(c, 876, 1844, 44, '#25a862')
    c.beginPath(); c.moveTo(860, 1822); c.lineTo(900, 1844); c.lineTo(860, 1866); c.closePath(); c.fillStyle = '#fff'; c.fill()
  })
}
/** Lo que aparece al llegar: pie del envío y la respuesta. */
export function respuestaChat(pal: Paleta): CanvasTexture {
  return lienzo(970, 400, (c) => {
    texto(c, 'Tu cotización COT-00128', 120, 52, 42, pal.tinta)
    texto(c, '9:41', 778, 52, 30, pal.tinta2, 400, 'right')
    c.strokeStyle = '#2f9be0'
    c.lineWidth = 5
    c.lineCap = c.lineJoin = 'round'
    for (const x of [792, 808]) { c.beginPath(); c.moveTo(x, 42); c.lineTo(x + 9, 51); c.lineTo(x + 27, 29); c.stroke() }
    redondo(c, 84, 128, 560, 104, 40, pal.oscuro ? '#24282c' : '#fff')
    texto(c, 'Perfecto, hagámosla', 122, 194, 46, pal.tinta)
  })
}

export interface Vinilo { titulo: string; numero: string; valor: string; estado: string; color: 'verde' | 'azul' }
/** Vinilo pegado en el vidrio de una puerta: 90 × 110. */
export function vinilo(d: Vinilo, pal: Paleta): CanvasTexture {
  return lienzo(900, 1100, (c) => {
    const t = pal.oscuro ? '#f5f5f7' : '#15181a'
    texto(c, d.titulo, 84, 190, 146, t, 600)
    texto(c, d.numero, 84, 286, 70, pal.oscuro ? '#c3c8cd' : '#454a4f')
    texto(c, d.valor, 84, 482, 112, t, 600)
    chulo(c, 124, 604, 40, pal[d.color])
    texto(c, d.estado, 188, 631, 76, t, 500)
  })
}

/** Texto suelto sobre fondo transparente (medidas de los recortes y cotas). */
export function rotulo(t: string, color: string, fondo?: string, w = 512, h = 128): CanvasTexture {
  return lienzo(w, h, (c) => pintarRotulo(c, t, color, fondo, w, h))
}
export function pintarRotulo(c: C, t: string, color: string, fondo: string | undefined, w: number, h: number) {
  c.clearRect(0, 0, w, h)
  if (fondo) {
    c.font = `600 ${h * 0.6}px ${LETRA}`
    const a = c.measureText(t).width + h * 0.7
    redondo(c, (w - a) / 2, h * 0.06, a, h * 0.88, h * 0.44, fondo)
  }
  texto(c, t, w / 2, h * 0.71, h * 0.6, color, 600, 'center')
}

export interface Tablero { titulo: string; nota: string; color?: 'verde' | 'rojo'; filas: [string, string, string?][]; total: [string, string] }
/** Tablero de la caja, la cartera y el resultado: 196 × 136. */
export function tablero(d: Tablero, pal: Paleta): CanvasTexture {
  return lienzo(1568, 1088, (c) => {
    c.fillStyle = pal.papel
    c.fillRect(0, 0, 1568, 1088)
    texto(c, d.titulo, 112, 176, 92, pal.tinta, 600)
    texto(c, d.nota, 1456, 170, 58, pal.tinta2, 500, 'right')
    if (d.color) punto(c, 1456 - c.measureText(d.nota).width - 40, 151, 19, pal[d.color])
    const n = d.filas.length + 1
    const y0 = 262
    const alto = (1010 - y0) / n
    d.filas.forEach(([a, b, nota], i) => {
      const y = y0 + i * alto
      raya(c, 112, 1456, y, pal.linea)
      texto(c, a, 112, y + alto / 2 + (nota ? 0 : 20), 60, pal.tinta)
      if (nota) texto(c, nota, 112, y + alto / 2 + 56, 46, nota.includes('mora') ? pal.rojo : pal.tinta2)
      texto(c, b, 1456, y + alto / 2 + 20, 60, pal.tinta, 500, 'right')
    })
    const y = y0 + d.filas.length * alto
    c.fillStyle = pal.tinta
    c.fillRect(112, y, 1344, 4)
    texto(c, d.total[0], 112, y + alto / 2 + 24, 66, pal.tinta, 600)
    texto(c, d.total[1], 1456, y + alto / 2 + 24, 76, pal.tinta, 600, 'right')
  })
}

export interface HojaRol { titulo: string; filas: string[]; total?: string }
/** Texto de cada hoja de la división de baño: 120 × 120. */
export function textoRol(d: HojaRol, pal: Paleta): CanvasTexture {
  return lienzo(1080, 1080, (c) => {
    const t = pal.oscuro ? '#f5f5f7' : '#15181a'
    const t2 = pal.oscuro ? '#cfd3d8' : '#33383c'
    texto(c, d.titulo, 60, 190, 122, t, 600, 'left', 960)
    const fila = (s: string, y: number, peso: number, tam: number) => {
      const [a, b] = s.split('  ')
      texto(c, a, 60, y, tam, peso > 500 ? t : t2, peso)
      if (b) texto(c, b, 1020, y, tam, t, peso > 500 ? 600 : 500, 'right')
    }
    d.filas.forEach((f, i) => {
      raya(c, 60, 1020, 268 + i * 142, pal.oscuro ? 'rgba(255,255,255,.2)' : 'rgba(20,30,35,.18)')
      fila(f, 360 + i * 142, 400, 66)
    })
    if (d.total) {
      const y = 268 + d.filas.length * 142
      c.fillStyle = t
      c.fillRect(60, y, 960, 4)
      fila(d.total, y + 102, 600, 74)
    }
  })
}
