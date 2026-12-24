import { useEffect, type RefObject } from 'react'
import { avisarAvance } from './tres/puente'

const MENOS_MOVIMIENTO = '(prefers-reduced-motion: reduce)'

/** Parte de 0 a 1 que lleva `p` entre `desde` y `hasta`. */
export function tramo(p: number, desde: number, hasta: number): number {
  return Math.min(1, Math.max(0, (p - desde) / (hasta - desde)))
}

/** Arranca y frena suave, como algo que pesa. */
export function suavizar(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Escribe una variable CSS numérica. */
export function poner(el: HTMLElement, nombre: string, valor: number) {
  el.style.setProperty(nombre, valor.toFixed(4))
}

export function menosMovimiento(): boolean {
  return window.matchMedia(MENOS_MOVIMIENTO).matches
}

/**
 * Avance (0 a 1) del scroll dentro de una sección más alta que la pantalla, con su contenido
 * fijo (`sticky`). `pintar` escribe variables CSS directo en el elemento, sin pasar por React,
 * para no volver a dibujar la página en cada cuadro. Con movimiento reducido vale siempre 1.
 * `data-cola` en la sección son las pantallas que sigue quieta al final, mientras la siguiente la cubre.
 * Con `inercia` (ms) el avance persigue al scroll y frena suave en vez de ir pegado a él.
 */
export function useAvanceScroll(
  ref: RefObject<HTMLElement>,
  pintar: (el: HTMLElement, avance: number) => void,
  inercia = 0,
) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const consulta = window.matchMedia(MENOS_MOVIMIENTO)
    let cuadro = 0
    let actual: number | null = null
    let antes = 0

    const medir = (ahora: number) => {
      cuadro = 0
      const caja = el.getBoundingClientRect()
      // Lejos de la pantalla la escena se apaga (data-lejos en el CSS) y no se dibuja.
      const lejos = caja.bottom < -window.innerHeight || caja.top > window.innerHeight * 2
      if (lejos && actual !== null) {
        el.dataset.lejos = 'si'
        actual = tramo(-caja.top, 0, 1)
        return
      }
      if (!lejos) delete el.dataset.lejos
      const recorrido = caja.height - window.innerHeight * (1 + Number(el.dataset.cola ?? 0))
      const quieto = consulta.matches || recorrido <= 0
      const meta = quieto ? 1 : tramo(-caja.top, 0, recorrido)
      if (quieto || !inercia || actual === null) {
        actual = meta
      } else {
        // Tras una pausa el primer cuadro cuenta como uno normal, no como todo el tiempo quieto.
        const paso = Math.min(ahora - antes, 50)
        actual += (meta - actual) * (1 - Math.exp(-paso / inercia))
        if (Math.abs(meta - actual) < 0.0002) actual = meta
      }
      antes = ahora
      pintar(el, actual)
      avisarAvance(el, actual)
      if (actual !== meta) pedir()
    }
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir)
    }

    medir(performance.now())
    window.addEventListener('scroll', pedir, { passive: true })
    window.addEventListener('resize', pedir)
    consulta.addEventListener('change', pedir)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('scroll', pedir)
      window.removeEventListener('resize', pedir)
      consulta.removeEventListener('change', pedir)
    }
  }, [ref, pintar, inercia])
}
