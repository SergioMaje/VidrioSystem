import { useSyncExternalStore } from 'react'
import { suavizar } from './useAvanceScroll'

export type Estado = 'apagado' | 'andando' | 'pausa'

/** Momentos en que se detiene: sección, punto de su recorrido (0 a 1) y segundos para leerlo. */
const PARADAS: { nombre: string; seccion: string; paradas: [number, number][] }[] = [
  { nombre: 'Inicio', seccion: '.lp-portada:not(.lp-cierre)', paradas: [[0.62, 2.2]] },
  { nombre: 'Cotizar', seccion: '.lp-medidas', paradas: [[0.1, 2.6], [0.22, 1.5], [0.32, 1], [0.42, 1], [0.68, 2.6], [0.83, 1.8], [1, 2]] },
  { nombre: 'Pedidos', seccion: '.lp-pedido', paradas: [[0.03, 2.2], [0.28, 2], [0.515, 2], [0.98, 2.6]] },
  { nombre: 'Inventario', seccion: '.lp-inventario', paradas: [[0.21, 2.2], [0.56, 2.2], [1, 2.8]] },
  { nombre: 'Caja', seccion: '.lp-caja', paradas: [[0.35, 2.8], [0.62, 2.4], [1, 2.4]] },
  { nombre: 'Equipo', seccion: '.lp-equipo', paradas: [[0.05, 2], [0.28, 1], [0.49, 1], [0.7, 1], [1, 2.4]] },
  { nombre: 'Preguntas', seccion: '#preguntas', paradas: [[0, 2.6]] },
  { nombre: 'Cierre', seccion: '.lp-cierre', paradas: [[1, 1]] },
]
const LISTA = PARADAS.flatMap(({ nombre, seccion, paradas }) => paradas.map(([punto, segundos]) => ({ nombre, seccion, punto, segundos })))
/** Lo que tarda en bajar una pantalla de alto (ms). */
const PASO = 1150
const TECLAS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

let foto: { estado: Estado; nombre: string } = { estado: 'apagado', nombre: '' }
let soltar = () => {}
let cuadro = 0
let reloj = 0
const oyentes = new Set<() => void>()

const cambiar = (estado: Estado, nombre = foto.nombre) => {
  if (estado === foto.estado && nombre === foto.nombre) return
  foto = { estado, nombre }
  oyentes.forEach((f) => f())
}

/** Dónde queda en la página el punto de una parada. */
const lugar = ({ seccion, punto }: (typeof LISTA)[number]) => {
  const el = document.querySelector<HTMLElement>(seccion)
  if (!el) return null
  const alto = el.offsetHeight - window.innerHeight * (1 + Number(el.dataset.cola ?? 0))
  return el.getBoundingClientRect().top + window.scrollY + Math.max(0, alto) * punto
}

const frenar = () => {
  cancelAnimationFrame(cuadro)
  window.clearTimeout(reloj)
  soltar()
  soltar = () => {}
}

const irA = (i: number) => {
  const parada = LISTA[i]
  const meta = parada && lugar(parada)
  if (meta == null) { apagarRecorrido(); return }
  cambiar('andando', parada.nombre)
  const desde = window.scrollY
  const dura = Math.min(4200, Math.max(1000, (Math.abs(meta - desde) / window.innerHeight) * PASO))
  let inicio = 0
  const bajar = (ahora: number) => {
    inicio ||= ahora
    const t = Math.min(1, (ahora - inicio) / dura)
    window.scrollTo({ top: desde + (meta - desde) * suavizar(t), behavior: 'instant' })
    if (t < 1) cuadro = requestAnimationFrame(bajar)
    else reloj = window.setTimeout(() => irA(i + 1), parada.segundos * 1000)
  }
  cuadro = requestAnimationFrame(bajar)
}

/** Cualquier gesto de quien mira manda más que el recorrido: se detiene al instante. */
const vigilar = () => {
  const propio = (e: Event) => e.target instanceof Element && !!e.target.closest('.lp-guia')
  const gesto = (e: Event) => { if (!propio(e)) pausarRecorrido() }
  const tecla = (e: KeyboardEvent) => {
    if (e.key === 'Escape') apagarRecorrido()
    else if (TECLAS.has(e.key) && !propio(e)) pausarRecorrido()
  }
  const oculta = () => { if (document.hidden) pausarRecorrido() }
  const pausar = () => pausarRecorrido()
  window.addEventListener('wheel', pausar, { passive: true })
  window.addEventListener('touchstart', gesto, { passive: true })
  window.addEventListener('pointerdown', gesto)
  window.addEventListener('keydown', tecla)
  window.addEventListener('resize', pausar)
  document.addEventListener('visibilitychange', oculta)
  soltar = () => {
    window.removeEventListener('wheel', pausar)
    window.removeEventListener('touchstart', gesto)
    window.removeEventListener('pointerdown', gesto)
    window.removeEventListener('keydown', tecla)
    window.removeEventListener('resize', pausar)
    document.removeEventListener('visibilitychange', oculta)
  }
}

/** Arranca o sigue desde la próxima parada hacia abajo. */
export function seguirRecorrido() {
  frenar()
  const i = LISTA.findIndex((p) => (lugar(p) ?? -1) > window.scrollY + 8)
  if (i < 0) { apagarRecorrido(); return }
  vigilar()
  irA(i)
}

export function pausarRecorrido() {
  if (foto.estado !== 'andando') return
  frenar()
  cambiar('pausa')
}

export function apagarRecorrido() {
  frenar()
  cambiar('apagado', '')
}

export const useRecorrido = () => useSyncExternalStore(
  (avisar) => { oyentes.add(avisar); return () => { oyentes.delete(avisar) } },
  () => foto,
)
