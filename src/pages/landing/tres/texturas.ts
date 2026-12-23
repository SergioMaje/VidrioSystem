import { RepeatWrapping } from 'three'
import { azar, lienzo } from './materiales'

/** Piso de tablones de roble: cada tabla con su tono, su veta y sus juntas. */
export function tablones(oscuro: boolean) {
  const t = lienzo(1024, 1024, (c) => {
    const r = azar(23)
    const n = 7
    const a = 1024 / n
    for (let i = 0; i < n; i++) {
      const corte = r() * 1024
      for (const [y, h] of [[corte - 1024, 1024], [corte, 1024]]) {
        const l = (oscuro ? 24 : 66) + (r() - 0.5) * (oscuro ? 6 : 9)
        const tono = `hsl(${31 + r() * 5} ${oscuro ? 20 : 33}% ${l}%)`
        c.save()
        c.beginPath(); c.rect(i * a, y, a, h); c.clip()
        c.fillStyle = tono
        c.fillRect(i * a, y, a, h)
        for (let k = 0; k < 70; k++) {
          const x = i * a + r() * a
          c.strokeStyle = `rgba(${r() > 0.35 ? '70,42,20' : '255,235,205'},${0.03 + r() * 0.09})`
          c.lineWidth = 0.6 + r() * 2.2
          c.beginPath(); c.moveTo(x, y)
          const f = r() * 14 - 7
          c.bezierCurveTo(x + f, y + h * 0.3, x - f, y + h * 0.7, x + f * 0.4, y + h)
          c.stroke()
        }
        c.restore()
        c.fillStyle = 'rgba(25,14,6,.55)'
        c.fillRect(i * a, y, a, 2.5)
      }
      c.fillStyle = 'rgba(25,14,6,.55)'
      c.fillRect(i * a, 0, 2.5, 1024)
    }
  })
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(14, 14)
  return t
}

/** Baldosa de baño, con relieve en la junta. */
export function baldosas(oscuro: boolean, relieve: boolean) {
  const t = lienzo(1024, 1024, (c) => {
    const r = azar(5)
    c.fillStyle = relieve ? '#404040' : oscuro ? '#15181a' : '#aeb7b8'
    c.fillRect(0, 0, 1024, 1024)
    const w = 256
    const h = 128
    for (let f = 0; f < 8; f++) for (let k = -1; k < 4; k++) {
      const x = k * w + (f % 2 ? w / 2 : 0)
      const l = (oscuro ? 21 : 80) + (r() - 0.5) * 2.2
      const dibujar = (dx: number) => {
        c.beginPath()
        c.roundRect(x + dx + 3, f * h + 3, w - 6, h - 6, 5)
        if (relieve) c.fillStyle = `rgb(${200 + r() * 12},${200},${200})`
        else {
          const g = c.createLinearGradient(x + dx, f * h, x + dx, f * h + h)
          g.addColorStop(0, `hsl(195 ${oscuro ? 9 : 12}% ${l + 1.5}%)`)
          g.addColorStop(1, `hsl(195 ${oscuro ? 9 : 12}% ${l - 1.5}%)`)
          c.fillStyle = g
        }
        c.fill()
      }
      dibujar(0)
      if (k === -1) dibujar(1024)
    }
  }, !relieve)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** Paño de la mesa de corte, con la cuadrícula que usan los vidrieros para medir. */
export function pano(oscuro: boolean) {
  return lienzo(1180, 730, (c) => {
    const r = azar(9)
    c.fillStyle = oscuro ? '#23312e' : '#4f6b64'
    c.fillRect(0, 0, 1180, 730)
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.07})`
      c.fillRect(r() * 1180, r() * 730, 1 + r() * 3, 1)
    }
    c.fillStyle = 'rgba(255,255,255,.13)'
    for (let x = 90; x < 1180; x += 50) c.fillRect(x, 0, x % 250 === 90 ? 2.5 : 1, 730)
    for (let y = 40; y < 730; y += 50) c.fillRect(0, y, 1180, y % 250 === 40 ? 2.5 : 1)
  })
}
