import { useLayoutEffect, useState, type RefObject } from 'react'

export interface Posicion {
  top: number
  left: number
  width: number
  height: number
  visible: boolean
  /** Sube cada vez que el activo cambia de lugar: reinicia la animación de «gota». */
  mov: number
  /** Hacia dónde se movió por última vez (para estirar la gota en ese sentido). */
  eje: 'x' | 'y'
}

const OCULTO: Posicion = { top: 0, left: 0, width: 0, height: 0, visible: false, mov: 0, eje: 'x' }

/**
 * Sigue la posición del elemento activo dentro de un contenedor (el ítem del menú, la
 * pestaña elegida) para dibujar debajo una pieza de vidrio que se desliza de uno a otro,
 * como en los controles segmentados de Apple. `selector` encuentra el activo, p. ej.
 * '[aria-current="page"]' o '[data-state="active"]'.
 */
export function useIndicador(contenedor: RefObject<HTMLElement | null>, selector: string): Posicion {
  const [pos, setPos] = useState<Posicion>(OCULTO)

  useLayoutEffect(() => {
    const raiz = contenedor.current
    if (!raiz) return
    const medir = () => {
      const activo = raiz.querySelector<HTMLElement>(selector)
      if (!activo) return setPos((p) => (p.visible ? { ...p, visible: false } : p))
      const r = raiz.getBoundingClientRect()
      const a = activo.getBoundingClientRect()
      const top = a.top - r.top + raiz.scrollTop
      const left = a.left - r.left + raiz.scrollLeft
      setPos((p) => {
        if (p.visible && p.top === top && p.left === left && p.width === a.width && p.height === a.height) return p
        // Solo cuenta como «movimiento» si cambió de elemento (no al redimensionar la ventana).
        const salto = p.visible && (Math.abs(p.top - top) > 4 || Math.abs(p.left - left) > 4)
        const eje = Math.abs(p.top - top) > Math.abs(p.left - left) ? 'y' : 'x'
        return { top, left, width: a.width, height: a.height, visible: true, mov: salto ? p.mov + 1 : p.mov, eje: salto ? eje : p.eje }
      })
    }
    medir()
    const cambios = new MutationObserver(medir)
    cambios.observe(raiz, { attributes: true, subtree: true, childList: true, attributeFilter: ['aria-current', 'data-state', 'aria-selected', 'class'] })
    const tamano = new ResizeObserver(medir)
    tamano.observe(raiz)
    window.addEventListener('resize', medir)
    return () => {
      cambios.disconnect()
      tamano.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [contenedor, selector])

  return pos
}

