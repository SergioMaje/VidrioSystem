import type { CanvasTexture } from 'three'
import { azar, lienzo, type Paleta } from './materiales'
import type { Paisaje } from './portada'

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
const TINTES: Record<Tinte, string> = { claro: '#eef7f8', bronce: '#b98f69', templado: '#b5ddd0' }

/** Marco a inglete: cada lado recibe la luz distinto, como un perfil de verdad. */
function inglete(c: C, x: number, y: number, w: number, h: number, g: number) {
  const lados: [string, string, number[]][] = [
    ['#eef1f3', '#c9cfd4', [x, y, x + w, y, x + w - g, y + g, x + g, y + g]],
    ['#aab1b8', '#c3c9ce', [x + w, y, x + w, y + h, x + w - g, y + h - g, x + w - g, y + g]],
    ['#b4bbc1', '#8f979f', [x, y + h, x + w, y + h, x + w - g, y + h - g, x + g, y + h - g]],
    ['#dde1e5', '#c0c6cc', [x, y, x + g, y + g, x + g, y + h - g, x, y + h]],
  ]
  lados.forEach(([a, b, p], i) => {
    const t = i % 2 ? c.createLinearGradient(i === 1 ? x + w : x, 0, i === 1 ? x + w - g : x + g, 0) : c.createLinearGradient(0, i ? y + h - g : y, 0, i ? y + h : y + g)
    t.addColorStop(0, a); t.addColorStop(0.55, b); t.addColorStop(0.62, a); t.addColorStop(1, b)
    c.beginPath()
    for (let k = 0; k < p.length; k += 2) c.lineTo(p[k], p[k + 1])
    c.closePath()
    c.fillStyle = t
    c.fill()
    c.strokeStyle = 'rgba(40,48,56,.28)'
    c.lineWidth = 1
    c.stroke()
  })
}

/** La ventana de la cotización: aluminio con sus ingletes y la ciudad detrás del vidrio de cada opción. */
function ventanaFoto(c: C, x: number, y: number, w: number, h: number, tinte: Tinte, foto: CanvasImageSource, razon: number, horizonte: number) {
  c.save()
  c.shadowColor = 'rgba(25,35,45,.38)'
  c.shadowBlur = 26
  c.shadowOffsetY = 12
  c.fillStyle = '#b4bbc1'
  c.fillRect(x, y, w, h)
  c.restore()
  const g = w * 0.03
  inglete(c, x, y, w, h, g)
  const hw = (w - g * 2) / 2 + g / 2
  for (const [hx, delante] of [[x + g, false], [x + w - g - hw, true]] as const) {
    inglete(c, hx, y + g, hw, h - g * 2, g)
    const [vx, vy, vw, vh] = [hx + g, y + g * 2, hw - g * 2, h - g * 4]
    c.save()
    c.beginPath()
    c.rect(vx, vy, vw, vh)
    c.clip()
    // La foto se encuadra con toda la ventana, así continúa de una hoja a la otra.
    const alto = h * 1.55
    c.drawImage(foto, x + w / 2 - alto * razon * 0.5, y + h * 0.36 - alto * (1 - horizonte), alto * razon, alto)
    c.globalCompositeOperation = 'multiply'
    c.fillStyle = TINTES[tinte]
    c.fillRect(vx, vy, vw, vh)
    c.globalCompositeOperation = 'source-over'
    for (const [a, b, fuerza] of [[0.12, 0.4, 0.3], [0.46, 0.54, 0.2]]) {
      const luz = c.createLinearGradient(0, vy, 0, vy + vh)
      luz.addColorStop(0, `rgba(255,255,255,${fuerza})`)
      luz.addColorStop(1, 'rgba(255,255,255,.03)')
      c.beginPath()
      c.moveTo(vx + vw * (a + 0.4), vy); c.lineTo(vx + vw * (b + 0.4), vy)
      c.lineTo(vx + vw * b - vw * 0.12, vy + vh); c.lineTo(vx + vw * a - vw * 0.12, vy + vh)
      c.fillStyle = luz
      c.fill()
    }
    // Empaque y la sombra que el marco deja sobre el vidrio.
    c.shadowColor = 'rgba(0,0,0,.6)'
    c.shadowBlur = 12
    c.shadowOffsetY = 5
    c.strokeStyle = '#1d2124'
    c.lineWidth = 4
    c.strokeRect(vx, vy, vw, vh)
    c.restore()
    if (delante) {
      const s = c.createLinearGradient(hx - 14, 0, hx, 0)
      s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.32)')
      c.fillStyle = s
      c.fillRect(hx - 14, y + g * 2, 14, h - g * 4)
    }
  }
  redondo(c, x + w - g * 1.8, y + h / 2 - h * 0.1, g * 0.6, h * 0.2, g * 0.3, '#22262a')
  redondo(c, x + w - g * 1.66, y + h / 2 - h * 0.085, g * 0.12, h * 0.17, g * 0.06, 'rgba(255,255,255,.35)')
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

/** Hoja de cotización de 84 × 124. */
export function hojaCotizacion(o: (typeof OPCIONES)[number], ciudad: Paisaje): CanvasTexture {
  return lienzo(840, 1240, (c) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 840, 1240)
    texto(c, `Opción ${o.codigo}`, 70, 132, 66, '#1d1d1f', 600)
    ventanaFoto(c, 70, 185, 700, 467, o.tinte, ciudad.image as CanvasImageSource, ciudad.userData.razon, ciudad.userData.horizonte)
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

/** Globo de chat con su punta; `mio` lo pone del lado derecho. */
function globo(c: C, x: number, y: number, w: number, h: number, color: string, mio: boolean) {
  c.save()
  c.shadowColor = 'rgba(0,0,0,.16)'
  c.shadowBlur = 5
  c.shadowOffsetY = 2
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, mio ? [30, 0, 30, 30] : [0, 30, 30, 30])
  const p = mio ? x + w : x
  const s = mio ? 1 : -1
  c.moveTo(p, y); c.lineTo(p + s * 20, y); c.quadraticCurveTo(p + s * 16, y + 14, p, y + 32)
  c.fill()
  c.restore()
}

/** Pantalla del celular: 97 × 193, con el globo donde cae la hoja. */
export function pantallaChat(pal: Paleta): CanvasTexture {
  return lienzo(1455, 2895, (c) => {
    c.scale(1.5, 1.5)
    const osc = pal.oscuro
    c.fillStyle = osc ? '#0d1114' : '#efe9e0'
    c.fillRect(0, 0, 970, 1930)
    // Fondo del chat: ventanas, reglas y gotas en línea fina.
    const r = azar(23)
    c.strokeStyle = osc ? 'rgba(255,255,255,.045)' : 'rgba(90,70,45,.085)'
    c.lineWidth = 3
    for (let f = 0; f < 15; f++) for (let k = 0; k < 8; k++) {
      c.save()
      c.translate(k * 132 + (f % 2) * 66 + r() * 22, 290 + f * 108 + r() * 22)
      c.rotate((r() - 0.5) * 0.9)
      c.beginPath()
      const tipo = Math.floor(r() * 4)
      if (tipo === 0) { c.rect(-25, -18, 50, 36); c.moveTo(0, -18); c.lineTo(0, 18) }
      if (tipo === 1) { c.rect(-30, -9, 60, 18); for (let q = -20; q <= 20; q += 10) { c.moveTo(q, -9); c.lineTo(q, 0) } }
      if (tipo === 2) { c.moveTo(0, -20); c.bezierCurveTo(20, 4, 14, 20, 0, 20); c.bezierCurveTo(-14, 20, -20, 4, 0, -20) }
      if (tipo === 3) { c.rect(-14, -24, 28, 48); c.moveTo(7, 0); c.lineTo(7, 7) }
      c.stroke()
      c.restore()
    }
    c.fillStyle = osc ? '#1b1f22' : '#f9f8f6'
    c.fillRect(0, 0, 970, 250)
    raya(c, 0, 970, 249, pal.linea)
    texto(c, '9:41', 100, 82, 42, pal.tinta, 600)
    for (let i = 0; i < 4; i++) redondo(c, 690 + i * 15, 78 - i * 7, 10, 8 + i * 7, 3, pal.tinta)
    c.strokeStyle = pal.tinta
    c.lineWidth = 6
    c.lineCap = c.lineJoin = 'round'
    for (const q of [10, 20, 30]) { c.beginPath(); c.arc(778, 84, q, -Math.PI * 0.75, -Math.PI * 0.25); c.stroke() }
    c.lineWidth = 3
    c.beginPath(); c.roundRect(820, 53, 62, 31, 9); c.stroke()
    redondo(c, 825, 58, 44, 21, 5, pal.tinta)
    redondo(c, 885, 62, 5, 13, 3, pal.tinta)
    c.strokeStyle = pal.azul
    c.lineWidth = 8
    c.beginPath(); c.moveTo(68, 162); c.lineTo(46, 186); c.lineTo(68, 210); c.stroke()
    const foto = c.createLinearGradient(100, 140, 190, 230)
    foto.addColorStop(0, '#9cc7b8'); foto.addColorStop(1, '#5f9384')
    c.beginPath(); c.arc(146, 186, 43, 0, 7); c.fillStyle = foto; c.fill()
    texto(c, 'LR', 146, 198, 35, '#fff', 600, 'center')
    texto(c, 'Laura Restrepo', 212, 180, 43, pal.tinta, 600)
    texto(c, 'en línea', 212, 222, 31, pal.tinta2)
    // Videollamada y llamada.
    c.strokeStyle = pal.azul
    c.lineWidth = 5
    c.beginPath(); c.roundRect(738, 168, 48, 36, 9); c.moveTo(790, 181); c.lineTo(806, 171); c.lineTo(806, 201); c.lineTo(790, 191); c.stroke()
    c.beginPath(); c.moveTo(862, 172); c.bezierCurveTo(858, 196, 878, 216, 902, 212); c.lineTo(904, 198); c.lineTo(890, 192); c.lineTo(884, 198)
    c.bezierCurveTo(878, 195, 875, 191, 873, 186); c.lineTo(879, 180); c.lineTo(874, 168); c.closePath(); c.stroke()

    redondo(c, 430, 280, 110, 52, 18, osc ? '#1b1f22' : 'rgba(255,255,255,.92)')
    texto(c, 'Hoy', 485, 317, 29, pal.tinta2, 500, 'center')
    globo(c, 48, 362, 640, 108, osc ? '#20262a' : '#ffffff', false)
    texto(c, '¿Cuánto vale la ventana?', 78, 430, 42, pal.tinta)
    texto(c, '9:38', 664, 452, 26, pal.tinta2, 400, 'right')
    globo(c, 250, 502, 672, 1040, osc ? '#134d37' : '#d9fdd3', true)

    c.strokeStyle = pal.azul
    c.lineWidth = 6
    c.beginPath(); c.moveTo(56, 1802); c.lineTo(56, 1838); c.moveTo(38, 1820); c.lineTo(74, 1820); c.stroke()
    redondo(c, 108, 1776, 710, 88, 44, osc ? '#20262a' : '#ffffff')
    texto(c, 'Mensaje', 146, 1833, 38, pal.tinta2)
    punto(c, 886, 1820, 44, '#1fa855')
    c.beginPath(); c.moveTo(870, 1799); c.lineTo(908, 1820); c.lineTo(870, 1841); c.lineTo(877, 1820); c.closePath(); c.fillStyle = '#fff'; c.fill()
    redondo(c, 325, 1900, 320, 11, 6, pal.tinta)
  })
}
/** Lo que aparece al llegar: pie del envío y la respuesta. */
export function respuestaChat(pal: Paleta): CanvasTexture {
  return lienzo(1455, 600, (c) => {
    c.scale(1.5, 1.5)
    texto(c, 'Tu cotización COT-00128', 280, 54, 38, pal.tinta)
    texto(c, '9:41', 844, 56, 27, pal.tinta2, 400, 'right')
    c.strokeStyle = '#34a5e8'
    c.lineWidth = 4.5
    c.lineCap = c.lineJoin = 'round'
    for (const x of [856, 869]) { c.beginPath(); c.moveTo(x, 46); c.lineTo(x + 8, 54); c.lineTo(x + 24, 34); c.stroke() }
    globo(c, 48, 118, 570, 108, pal.oscuro ? '#20262a' : '#ffffff', false)
    texto(c, 'Perfecto, hagámosla', 78, 186, 42, pal.tinta)
    texto(c, '9:42', 594, 208, 26, pal.tinta2, 400, 'right')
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
