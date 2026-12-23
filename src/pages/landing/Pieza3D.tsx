import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

export type Material = 'aluminio' | 'vidrio' | 'espejo' | 'herraje' | 'panel' | 'esmerilado'

export interface MedidasPieza {
  /** Ancho, alto y fondo en centímetros. */
  w: number
  h: number
  d: number
  /** Centro de la pieza respecto al centro del producto, en centímetros. */
  x?: number
  y?: number
  z?: number
  /** Cuánto se aparta cuando el producto se desarma (`--sep` de 0 a 1). */
  ex?: number
  ey?: number
  ez?: number
  material?: Material
}

const CARAS = ['frente', 'izquierda', 'derecha', 'arriba', 'abajo']

/** Una caja en 3D hecha con CSS: un perfil, un vidrio o una manija. */
export function Pieza3D({ w, h, d, x = 0, y = 0, z = 0, ex = 0, ey = 0, ez = 0, material = 'aluminio' }: MedidasPieza) {
  const medidas = { '--w': w, '--h': h, '--d': d, '--x': x, '--y': y, '--z': z, '--ex': ex, '--ey': ey, '--ez': ez }
  return (
    <span className={cn('lp-pieza', `lp-${material}`)} style={medidas as CSSProperties}>
      {CARAS.map((c) => (
        <i key={c} className={`lp-cara lp-cara-${c}`} />
      ))}
    </span>
  )
}

/** Cuatro perfiles alrededor de un hueco de `w` × `h` (medidas por fuera). */
export function Cerco({ w, h, d, g, x = 0, z = 0, ex = 0, ez = 0, abre = 0 }: {
  w: number
  h: number
  d: number
  /** Cara del perfil. */
  g: number
  x?: number
  z?: number
  ex?: number
  ez?: number
  /** Cuánto se separan los perfiles entre sí al desarmar. */
  abre?: number
}) {
  const alto = h - g * 2
  return (
    <>
      <Pieza3D w={w} h={g} d={d} x={x} y={-(h - g) / 2} z={z} ex={ex} ey={-abre} ez={ez} />
      <Pieza3D w={w} h={g} d={d} x={x} y={(h - g) / 2} z={z} ex={ex} ey={abre} ez={ez} />
      <Pieza3D w={g} h={alto} d={d} x={x - (w - g) / 2} z={z} ex={ex - abre} ez={ez} />
      <Pieza3D w={g} h={alto} d={d} x={x + (w - g) / 2} z={z} ex={ex + abre} ez={ez} />
    </>
  )
}

/** Ventana corrediza de 180 × 120 cm; con `--sep` se desarma. */
export function Ventana3D() {
  return (
    <>
      <Cerco w={180} h={120} d={12} g={4} abre={20} ez={-34} />
      <Cerco w={90} h={112} d={4} g={4} x={-41} z={-3} abre={7} ex={-10} />
      <Pieza3D w={82} h={104} d={1} x={-41} z={-3} ex={-10} ez={26} material="vidrio" />
      <Cerco w={90} h={112} d={4} g={4} x={41} z={3} abre={7} ex={10} ez={44} />
      <Pieza3D w={82} h={104} d={1} x={41} z={3} ex={10} ez={72} material="vidrio" />
      <Pieza3D w={1.6} h={18} d={2} x={83.5} z={6} ex={18} ez={44} material="herraje" />
    </>
  )
}
