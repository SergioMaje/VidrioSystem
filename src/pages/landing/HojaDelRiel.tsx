import { useEffect, useRef, type PointerEvent as Puntero } from 'react'
import { menosMovimiento } from './useAvanceScroll'

/**
 * La hoja de vidrio del riel. Va con resorte hasta el enlace de la sección actual, se mece con la
 * velocidad como algo colgado y sus rodachinas giran. También se puede arrastrar a otra sección.
 * Escribe variables CSS directo y solo trabaja mientras se mueve.
 */
export function HojaDelRiel({ actual }: { actual: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seccion = useRef(actual)
  const mano = useRef<{ desde: number; x: number; movio: boolean } | null>(null)
  const despertar = useRef(() => {})

  useEffect(() => {
    const el = ref.current!
    const menu = el.parentElement!
    const s = { x: 0, v: 0, w: 90, y: -112, giro: 0, vg: 0, puesta: false }
    let cuadro = 0
    let antes = 0
    const paso = (ahora: number) => {
      cuadro = 0
      const dt = Math.min((ahora - antes) / 1000, 1 / 30)
      antes = ahora
      const a = menu.querySelector<HTMLElement>(`a[href="#${seccion.current}"]`)
      const quieto = menosMovimiento()
      const my = a ? 0 : -112
      const mx = mano.current ? mano.current.x : a ? a.offsetLeft : s.x
      const mw = a ? a.offsetWidth : s.w
      if (!s.puesta || quieto) { s.x = mx; s.w = mw; s.v = 0; s.puesta = !!a }
      const previo = s.v
      s.v += ((mx - s.x) * 130 - s.v * 19) * dt
      s.x += s.v * dt
      const k = 1 - Math.exp(-dt * 13)
      s.w += (mw - s.w) * k
      s.y = quieto ? my : s.y + (my - s.y) * (1 - Math.exp(-dt * 9))
      s.vg += (-s.giro * 150 - s.vg * 7 - (s.v - previo) / Math.max(dt, 0.001) * 0.012) * dt
      s.giro = quieto ? 0 : Math.max(-7, Math.min(7, s.giro + s.vg * dt))
      if (!a && s.y < -111) s.puesta = false
      el.style.setProperty('--x', `${s.x.toFixed(2)}px`)
      el.style.setProperty('--y', `${s.y.toFixed(2)}px`)
      el.style.setProperty('--ancho', `${s.w.toFixed(2)}px`)
      el.style.setProperty('--giro', `${s.giro.toFixed(3)}deg`)
      el.style.setProperty('--rueda', `${(s.x * 8.8).toFixed(1)}deg`)
      const inquieta = Math.abs(mx - s.x) + Math.abs(s.v) + Math.abs(mw - s.w) + Math.abs(my - s.y) + Math.abs(s.giro) * 4 + Math.abs(s.vg)
      if (inquieta > 0.4) pedir()
    }
    const pedir = () => { if (!cuadro) { if (performance.now() - antes > 60) antes = performance.now(); cuadro = requestAnimationFrame(paso) } }
    despertar.current = pedir
    window.addEventListener('resize', despertar.current)
    const alCambiar = despertar.current
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('resize', alCambiar)
    }
  }, [])
  useEffect(() => { seccion.current = actual; despertar.current() }, [actual])

  const tomar = (e: Puntero<HTMLSpanElement>) => {
    const x = parseFloat(e.currentTarget.style.getPropertyValue('--x')) || 0
    e.currentTarget.setPointerCapture(e.pointerId)
    mano.current = { desde: e.clientX - x, x, movio: false }
  }
  const llevar = (e: Puntero<HTMLSpanElement>) => {
    const m = mano.current
    if (!m) return
    const tope = e.currentTarget.parentElement!.clientWidth - e.currentTarget.offsetWidth
    const x = Math.max(0, Math.min(tope, e.clientX - m.desde))
    if (Math.abs(x - m.x) > 3) m.movio = true
    m.x = x
    despertar.current()
  }
  const soltar = (e: Puntero<HTMLSpanElement>) => {
    const m = mano.current
    mano.current = null
    if (!m) return
    const medio = m.x + e.currentTarget.offsetWidth / 2
    const enlaces = [...e.currentTarget.parentElement!.querySelectorAll('a')]
    const lejos = (a: HTMLElement) => Math.abs(a.offsetLeft + a.offsetWidth / 2 - medio)
    const cerca = enlaces.reduce((a, b) => (lejos(b) < lejos(a) ? b : a))
    if (cerca.hash !== `#${seccion.current}` || !m.movio) cerca.click()
    despertar.current()
  }

  return (
    <span ref={ref} className="lp-corredera" aria-hidden onPointerDown={tomar} onPointerMove={llevar} onPointerUp={soltar} onPointerCancel={() => { mano.current = null; despertar.current() }}>
      <span className="lp-corredera-vidrio" />
      <span className="lp-rodachina" /><span className="lp-rodachina" />
    </span>
  )
}
