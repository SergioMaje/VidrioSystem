import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Puntero } from 'react'
import { Link } from 'react-router-dom'
import { Marca } from '@/components/shared/FondoApple'
import { SECCIONES } from './secciones'
import { menosMovimiento, tramo } from './useAvanceScroll'

/** Cuál sección ocupa el centro de la pantalla. Se montan unas sobre otras: manda la última. */
function useSeccionActual() {
  const [actual, setActual] = useState('')
  useEffect(() => {
    const visibles = new Set<string>()
    const o = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => (e.isIntersecting ? visibles.add(e.target.id) : visibles.delete(e.target.id)))
      setActual(SECCIONES.filter((s) => visibles.has(s.id)).pop()?.id ?? '')
    }, { rootMargin: '-50% 0px -50% 0px' })
    SECCIONES.forEach(({ id }) => { const el = document.getElementById(id); if (el) o.observe(el) })
    const cierre = document.querySelector('.lp-cierre')
    if (cierre) o.observe(cierre)
    return () => o.disconnect()
  }, [])
  return actual
}

/**
 * La hoja de vidrio del riel. Va con resorte hasta el enlace de la sección actual, se mece con la
 * velocidad como algo colgado y sus rodachinas giran. También se puede arrastrar a otra sección.
 * Escribe variables CSS directo y solo trabaja mientras se mueve.
 */
function Hoja({ actual }: { actual: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seccion = useRef(actual)
  const mano = useRef<{ desde: number; x: number; movio: boolean } | null>(null)
  const despertar = useRef(() => {})

  useEffect(() => {
    const el = ref.current!
    const menu = el.parentElement!
    const s = { x: 0, v: 0, w: 90, y: -80, giro: 0, vg: 0, puesta: false }
    let cuadro = 0
    let antes = 0
    const paso = (ahora: number) => {
      cuadro = 0
      const dt = Math.min((ahora - antes) / 1000, 1 / 30)
      antes = ahora
      const a = menu.querySelector<HTMLElement>(`a[href="#${seccion.current}"]`)
      const quieto = menosMovimiento()
      const my = a ? 0 : -80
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
      if (!a && s.y < -79) s.puesta = false
      el.style.setProperty('--x', `${s.x.toFixed(2)}px`)
      el.style.setProperty('--y', `${s.y.toFixed(2)}px`)
      el.style.setProperty('--ancho', `${s.w.toFixed(2)}px`)
      el.style.setProperty('--giro', `${s.giro.toFixed(3)}deg`)
      el.style.setProperty('--rueda', `${(s.x * 8.8).toFixed(1)}deg`)
      const inquieta = Math.abs(mx - s.x) + Math.abs(s.v) + Math.abs(mw - s.w) + Math.abs(my - s.y) + Math.abs(s.giro) * 4 + Math.abs(s.vg)
      if (inquieta > 0.4) pedir()
    }
    const pedir = () => { if (!cuadro) { if (performance.now() - antes > 60) antes = performance.now(); cuadro = requestAnimationFrame(paso) } }
    const avanzar = () => {
      const c = document.getElementById(seccion.current)
      if (!c) return
      const r = c.getBoundingClientRect()
      el.style.setProperty('--parte', tramo(-r.top, 0, Math.max(1, r.height - window.innerHeight)).toFixed(3))
    }
    despertar.current = () => { avanzar(); pedir() }
    window.addEventListener('scroll', avanzar, { passive: true })
    window.addEventListener('resize', despertar.current)
    const alCambiar = despertar.current
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('scroll', avanzar)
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

export function Barra() {
  const actual = useSeccionActual()
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const boton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); boton.current?.focus() } }
    const fuera = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false) }
    window.addEventListener('keydown', tecla)
    window.addEventListener('pointerdown', fuera)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('pointerdown', fuera)
    }
  }, [abierto])

  return (
    <header ref={ref} className="lp-barra" data-abierto={abierto || undefined}>
      <Marca />
      <nav id="lp-menu" className="lp-menu" aria-label="Secciones">
        {SECCIONES.map(({ id, texto }, i) => (
          <a key={id} href={`#${id}`} style={{ '--i': i } as CSSProperties} aria-current={actual === id ? 'true' : undefined} onClick={() => setAbierto(false)}>{texto}</a>
        ))}
        <Hoja actual={actual} />
      </nav>
      <div className="lp-barra-fin">
        <Link to="/login" className="lp-entrar">Iniciar sesión</Link>
        <button
          ref={boton} type="button" className="lp-abrir" aria-expanded={abierto} aria-controls="lp-menu"
          aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setAbierto((a) => !a)}
        >
          <span /><span />
        </button>
      </div>
    </header>
  )
}
