/**
 * Une el scroll (React y CSS) con el 3D sin que la página pública dependa de three: las escenas
 * se dibujan con CSS desde el primer momento y, cuando el motor termina de cargar, él se suscribe aquí.
 */
export type NombreEscena = 'portada' | 'cierre' | 'medidas' | 'pedido' | 'inventario' | 'caja' | 'equipo'

export interface Tarima {
  /** Donde se escribe `data-tres` cuando el 3D ya se ve. */
  raiz: HTMLElement
  nombre: NombreEscena
  avance: number
}

type Oyente = (t: Tarima, cambio: 'entra' | 'sale' | 'avanza') => void

const tarimas = new Map<HTMLElement, Tarima>()
let oyente: Oyente | null = null

export function registrarTarima(raiz: HTMLElement, nombre: NombreEscena, avance = 0): () => void {
  const t: Tarima = { raiz, nombre, avance }
  tarimas.set(raiz, t)
  oyente?.(t, 'entra')
  return () => {
    tarimas.delete(raiz)
    oyente?.(t, 'sale')
  }
}

export function avisarAvance(raiz: HTMLElement, avance: number) {
  const t = tarimas.get(raiz)
  if (!t || t.avance === avance) return
  t.avance = avance
  oyente?.(t, 'avanza')
}

export function escucharTarimas(nuevo: Oyente): () => void {
  oyente = nuevo
  tarimas.forEach((t) => nuevo(t, 'entra'))
  return () => { oyente = null }
}

/** Medidas que escoge el visitante en «Escribe las medidas»; la ventana en 3D las sigue. */
export const medidas = { ancho: 180, alto: 120, tocadas: false }
let alMedir: (() => void) | null = null
export function cambiarMedidas(ancho: number, alto: number) {
  medidas.ancho = ancho
  medidas.alto = alto
  medidas.tocadas = true
  alMedir?.()
}
export function escucharMedidas(f: (() => void) | null) { alMedir = f }
