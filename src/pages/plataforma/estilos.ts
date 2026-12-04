import { cn } from '@/lib/utils'

/** Superficie de vidrio de tarjetas y tablas. */
export const vidrio =
  'rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_0_0_0.5px_rgba(0,0,0,0.04),0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-14px_rgba(0,0,0,0.14)] backdrop-blur-xl'

/** Encabezados y celdas de tabla del panel. */
export const th = 'px-4 py-2.5 text-left text-xs font-medium text-gris-500'
export const td = 'px-4 py-3 align-middle'

/** Botones del panel: tinta (principal), contorno y peligro. */
export function boton(tipo: 'tinta' | 'contorno' | 'peligro' = 'contorno', chico = false) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-apple-azul/25 disabled:cursor-not-allowed disabled:bg-gris-900/[0.06] disabled:text-gris-400 disabled:shadow-none',
    chico ? 'h-8 px-3.5 text-xs' : 'h-9 px-4 text-sm',
    tipo === 'tinta' && 'bg-apple-azul text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,113,227,0.35)] hover:bg-apple-azul-oscuro',
    // Vidrio claro (como los botones secundarios de macOS); el de peligro solo cambia el texto a rojo.
    (tipo === 'contorno' || tipo === 'peligro') &&
      'bg-gradient-to-b from-superficie/90 to-superficie/65 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.08)] backdrop-blur-md hover:to-superficie/90',
    tipo === 'contorno' && 'text-gris-900',
    tipo === 'peligro' && 'text-apple-rojo-texto'
  )
}
