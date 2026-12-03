import { cn } from '@/lib/utils'

/** Encabezados y celdas de tabla del panel. */
export const th = 'px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-stone-400'
export const td = 'px-4 py-3 align-middle'

/** Botones del panel: tinta (principal), contorno y peligro. */
export function boton(tipo: 'tinta' | 'contorno' | 'peligro' = 'contorno', chico = false) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
    chico ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-sm',
    tipo === 'tinta' && 'bg-stone-900 text-white hover:bg-stone-800',
    tipo === 'contorno' && 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50',
    tipo === 'peligro' && 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
  )
}
