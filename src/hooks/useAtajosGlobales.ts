import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { itemsDelRol, enSeccion, rutaPadre } from '@/components/layout/navegacion'
import type { Rol } from '@/lib/roles'
import { ACCIONES_ATAJO, atajosActuales, comboDeEvento, mismoCombo, type AccionAtajo } from '@/lib/atajos'
import { useNavegarSeguro } from '@/providers/cambiosSinGuardar'
import {
  botonVolver, buscadorDePagina, cambiarPestana, esEditable, esFila,
  hayCapaAbierta, manejaSusFlechas, moverCampo, moverFila,
} from '@/lib/navegacionTeclado'

const EVENTO_AYUDA_ATAJOS = 'vidriosystem:ayuda-atajos'

/** Abre la ventana de atajos desde cualquier parte (botones, menús). */
export function abrirAyudaAtajos() {
  window.dispatchEvent(new Event(EVENTO_AYUDA_ATAJOS))
}

/**
 * Atajos de toda la app (fuera de los diálogos).
 *
 * Personalizables (`src/lib/atajos.ts`, por defecto): Alt+↑/↓ sección del menú,
 * ←/→ pestaña, Inicio/Fin (⌘↑/⌘↓ en Mac) primera/última fila, / buscador, ? ayuda.
 *
 * Fijos:
 * - ↑/↓ recorren las filas del listado; Enter abre la fila;
 * - ←/→ dentro de un bloque `data-campos-flechas`: casilla anterior/siguiente
 *   (también en diálogos);
 * - Escape: quita el foco de un campo o fila y, si no hay ninguno, vuelve
 *   atrás con el botón "volver" de la página (respeta de dónde se vino).
 *
 * Escucha en fase de captura para ver el estado de la pantalla antes de que
 * Radix cierre un diálogo con ese mismo Escape: así un Escape cierra el
 * diálogo y no navega además.
 */
export function useAtajosGlobales(rol: Rol | null | undefined) {
  const navegarSeguro = useNavegarSeguro()
  const { pathname } = useLocation()
  const [ayudaAbierta, setAyudaAbierta] = useState(false)

  // Los valores que cambian se leen de una ref: el listener se registra una vez.
  const contexto = useRef({ pathname, rol, navegarSeguro })
  contexto.current = { pathname, rol, navegarSeguro }

  useEffect(() => {
    const irASeccionVecina = (delta: 1 | -1) => {
      const { pathname, rol, navegarSeguro } = contexto.current
      const secciones = itemsDelRol(rol)
      const actual = secciones.findIndex((i) => enSeccion(pathname, i))
      // Fuera de una sección conocida, ↓ va a la primera y ↑ a la última.
      const destino = actual === -1 ? (delta === 1 ? 0 : secciones.length - 1) : actual + delta
      const item = secciones[destino]
      if (item) navegarSeguro(item.to)
    }

    /** Ejecuta la acción personalizable que toque; true si la atendió. */
    const ejecutar = (accion: AccionAtajo, e: KeyboardEvent, objetivo: EventTarget | null): boolean => {
      switch (accion) {
        case 'seccionAnterior':
        case 'seccionSiguiente':
          if (!e.repeat) irASeccionVecina(accion === 'seccionSiguiente' ? 1 : -1)
          return true
        case 'pestanaAnterior':
        case 'pestanaSiguiente':
          if (manejaSusFlechas(objetivo)) return false
          return cambiarPestana(accion === 'pestanaSiguiente' ? 1 : -1)
        case 'primeraFila':
        case 'ultimaFila':
          if (!esFila(objetivo)) return false
          return moverFila(accion === 'primeraFila' ? 'inicio' : 'fin', objetivo)
        case 'buscar': {
          const buscador = buscadorDePagina()
          if (!buscador) return false
          buscador.focus()
          buscador.select()
          return true
        }
        case 'ayuda':
          if (!e.repeat) setAyudaAbierta(true)
          return true
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return
      const objetivo = e.target

      // Atajos que cada usuario puede cambiar (Configuración › Atajos de teclado).
      // Con Ctrl/⌘ o Alt/⌥ sirven también escribiendo en un campo; sin ellos, no.
      const combo = comboDeEvento(e)
      if (combo && !hayCapaAbierta() && (combo.mod || combo.alt || !esEditable(objetivo))) {
        const vigentes = atajosActuales()
        const accion = ACCIONES_ATAJO.find((a) => mismoCombo(vigentes[a.id], combo))?.id
        if (accion && ejecutar(accion, e, objetivo)) {
          e.preventDefault()
          return
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.key === 'Escape') {
        if (hayCapaAbierta()) return
        if (esEditable(objetivo) || esFila(objetivo)) {
          ;(objetivo as HTMLElement).blur()
          return
        }
        const volver = botonVolver()
        if (volver) {
          e.preventDefault()
          volver.click()
          return
        }
        const padre = rutaPadre(contexto.current.pathname)
        if (padre) {
          e.preventDefault()
          contexto.current.navegarSeguro(padre)
        }
        return
      }

      // ←/→ entre casillas de un formulario marcado. Va antes del chequeo de
      // capas para que también sirva en diálogos (el de cliente): el foco
      // atrapado por el diálogo hace que solo se encuentre su propio bloque.
      // Con la tecla sostenida no salta: la casilla nueva queda seleccionada y
      // el autorrepetir recorrería todo el bloque de un tirón.
      if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !e.shiftKey && !e.repeat && !manejaSusFlechas(objetivo) &&
        moverCampo(e.key === 'ArrowRight' ? 1 : -1, objetivo)
      ) {
        e.preventDefault()
        return
      }

      if (hayCapaAbierta()) return

      // Desde el buscador, ↓ baja a los resultados. El resto de teclas son del campo.
      if (esEditable(objetivo)) {
        if (
          e.key === 'ArrowDown' && !e.shiftKey &&
          objetivo === buscadorDePagina() &&
          moverFila(1, null)
        ) {
          e.preventDefault()
        }
        return
      }

      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp':
          if (manejaSusFlechas(objetivo)) return
          if (moverFila(e.key === 'ArrowDown' ? 1 : -1, objetivo)) e.preventDefault()
          return
        case 'Enter':
          if (esFila(objetivo) && !e.repeat) {
            e.preventDefault()
            objetivo.click()
          }
          return
      }
    }

    // La ayuda también se abre desde el menú de la cuenta, Configuración y la pista del menú.
    const abrirAyuda = () => setAyudaAbierta(true)
    window.addEventListener('keydown', onKeyDown, { capture: true })
    window.addEventListener(EVENTO_AYUDA_ATAJOS, abrirAyuda)
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true })
      window.removeEventListener(EVENTO_AYUDA_ATAJOS, abrirAyuda)
    }
  }, [])

  return { ayudaAbierta, setAyudaAbierta }
}
