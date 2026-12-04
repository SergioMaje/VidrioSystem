import type { Posicion } from '@/hooks/useIndicador'
import { cn } from '@/lib/utils'

/**
 * Pieza de vidrio que se desliza bajo el elemento activo (menú, pestañas, filtros), con un
 * rebote y una «gota» que se estira en el sentido del movimiento. La posición la da useIndicador.
 */
export function PiezaVidrio({ pos }: { pos: Posicion }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 z-0 transition-[transform,width,height,opacity] duration-[560ms] [transition-timing-function:cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none"
      style={{
        transform: `translate(${pos.left}px, ${pos.top}px)`,
        width: pos.width,
        height: pos.height,
        opacity: pos.visible ? 1 : 0,
      }}
    >
      <span
        key={pos.mov}
        className={cn(
          'block h-full w-full rounded-[10px] bg-gradient-to-b from-superficie/95 to-superficie/70 backdrop-blur-md',
          'shadow-[inset_0_1px_0_rgba(255,255,255,1),inset_0_0_0_0.5px_rgba(255,255,255,0.8),0_0_0_0.5px_rgba(0,0,0,0.07),0_2px_6px_-1px_rgba(0,0,0,0.1),0_8px_20px_-8px_rgba(0,0,0,0.12)]',
          pos.mov > 0 && (pos.eje === 'y' ? 'animate-[gota-y_560ms_cubic-bezier(0.32,0.72,0,1)]' : 'animate-[gota-x_560ms_cubic-bezier(0.32,0.72,0,1)]'),
          'motion-reduce:animate-none'
        )}
      />
    </span>
  )
}
