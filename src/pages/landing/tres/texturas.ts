import { RepeatWrapping } from 'three'
import { azar, lienzo } from './materiales'

/** Piso de tablones de roble: cada tabla con su tono, su veta y sus juntas. */
/** Disco de roble: una sola lámina de madera, con la veta corrida de lado a lado. */
export function roble(oscuro: boolean) {
  return lienzo(1024, 1024, (c) => {
    const r = azar(23)
    c.fillStyle = oscuro ? '#5a4330' : '#bd9a72'
    c.fillRect(0, 0, 1024, 1024)
    // Bandas anchas de tono y encima la veta fina, que ondula apenas.
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '255,226,184' : '86,50,20'},${0.03 + r() * 0.07})`
      c.fillRect(0, r() * 1024, 1024, 10 + r() * 60)
    }
    for (let i = 0; i < 520; i++) {
      const y = r() * 1024
      const onda = 2 + r() * 7
      const fase = r() * 6.28
      c.strokeStyle = `rgba(${r() > 0.35 ? '92,54,22' : '255,232,196'},${0.05 + r() * 0.16})`
      c.lineWidth = 0.6 + r() * 1.6
      c.beginPath()
      for (let x = 0; x <= 1024; x += 64) c.lineTo(x, y + Math.sin(x / 190 + fase) * onda)
      c.stroke()
    }
    // Poros: rayitas cortas y oscuras a lo largo de la veta.
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = `rgba(66,36,12,${0.1 + r() * 0.2})`
      c.fillRect(r() * 1024, r() * 1024, 6 + r() * 26, 1)
    }
  })
}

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
    c.fillStyle = relieve ? '#404040' : oscuro ? '#101513' : '#d5dbd6'
    c.fillRect(0, 0, 1024, 1024)
    const w = 256
    const h = 128
    for (let f = 0; f < 8; f++) for (let k = -1; k < 4; k++) {
      const x = k * w + (f % 2 ? w / 2 : 0)
      const l = (oscuro ? 25 : 45) + (r() - 0.5) * (oscuro ? 5 : 11)
      const matiz = 157 + r() * 14
      const dibujar = (dx: number) => {
        c.beginPath()
        c.roundRect(x + dx + 3, f * h + 3, w - 6, h - 6, 5)
        if (relieve) c.fillStyle = `rgb(${200 + r() * 12},${200},${200})`
        else {
          const g = c.createLinearGradient(x + dx, f * h, x + dx, f * h + h)
          g.addColorStop(0, `hsl(${matiz} ${oscuro ? 20 : 19}% ${l + 3}%)`)
          g.addColorStop(1, `hsl(${matiz} ${oscuro ? 20 : 21}% ${l - 2.5}%)`)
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

/** Luz de techo que baña la pared y se apaga hacia el piso y los lados. */
export const banoDeLuz = (oscuro: boolean, suelta = false) => lienzo(512, 512, (c) => {
  const s = c.createLinearGradient(0, 0, 0, 512)
  const n = oscuro ? '0,0,0' : '38,46,54'
  // Suelta: se apaga antes de llegar a los bordes, para muros más altos que ella.
  s.addColorStop(0, `rgba(${n},${suelta ? 0 : 0.05})`)
  s.addColorStop(0.55, `rgba(${n},${suelta ? 0 : 0.03})`)
  s.addColorStop(0.93, `rgba(${n},${suelta ? 0.05 : 0.17})`)
  s.addColorStop(1, `rgba(${n},${suelta ? 0.12 : 0.36})`)
  c.fillStyle = s
  c.fillRect(0, 0, 512, 512)
  const l = suelta ? c.createRadialGradient(256, 256, 10, 256, 256, 250) : c.createRadialGradient(256, 60, 10, 256, 150, 250)
  l.addColorStop(0, `rgba(255,246,230,${oscuro ? 0.17 : 0.6})`)
  l.addColorStop(1, 'rgba(255,246,230,0)')
  c.fillStyle = l
  c.fillRect(0, 0, 512, 512)
})
