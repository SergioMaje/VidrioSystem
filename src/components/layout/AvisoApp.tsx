import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const TONOS = {
  naranja: 'from-[#ffb340] to-[#ff9500] shadow-[0_2px_6px_-1px_rgba(255,149,0,0.55)]',
  rojo: 'from-[#ff6961] to-[#ff3b30] shadow-[0_2px_6px_-1px_rgba(255,59,48,0.5)]',
  azul: 'from-[#2f8cff] to-[#0071e3] shadow-[0_2px_6px_-1px_rgba(0,113,227,0.5)]',
} as const

/**
 * Aviso de toda la app (caja pendiente, anticipos por autorizar…) con aspecto de
 * notificación de Apple: tarjeta de vidrio flotante bajo la barra, ícono en un círculo de
 * color, título oscuro, detalle gris y la acción en una píldora a la derecha. En el
 * celular la acción baja a su propia línea.
 */
export function AvisoApp({
  tono = 'naranja',
  icono: Icono,
  titulo,
  children,
  accion,
}: {
  tono?: keyof typeof TONOS
  icono: LucideIcon
  titulo: ReactNode
  children?: ReactNode
  accion?: ReactNode
}) {
  return (
    <div className="px-4 pt-3 lg:px-6" role="status">
      <div
        className={cn(
          'aviso-app-entrada flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-superficie/80 bg-superficie/75 px-3.5 py-2.5 backdrop-blur-2xl',
          'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.18)]'
        )}
      >
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-b text-white',
            TONOS[tono]
          )}
          aria-hidden
        >
          <Icono className="h-4 w-4" strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[13px] font-semibold text-gris-900">{titulo}</p>
          {children && <div className="mt-0.5 text-xs text-gris-500">{children}</div>}
        </div>
        {accion && <div className="flex w-full shrink-0 flex-wrap gap-2 pl-11 sm:w-auto sm:pl-0">{accion}</div>}
      </div>
    </div>
  )
}

const CLASE_ACCION = cn(
  'inline-flex h-7 items-center rounded-full bg-gradient-to-b from-superficie to-superficie/80 px-3 text-xs font-medium text-gris-900 transition-shadow',
  'shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.1),0_1px_3px_rgba(0,0,0,0.1)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.12),0_3px_10px_-2px_rgba(0,0,0,0.16)]'
)

/**
 * Acción del aviso: píldora blanca, como los botones de las notificaciones de macOS.
 * Con `to` navega; con `onClick` es un botón (por ejemplo, «Más tarde»).
 */
export function AccionAviso({ to, onClick, children }: { to?: string; onClick?: () => void; children: ReactNode }) {
  if (to) {
    return (
      <Link to={to} className={CLASE_ACCION}>
        {children}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} className={cn(CLASE_ACCION, 'text-gris-500')}>
      {children}
    </button>
  )
}
