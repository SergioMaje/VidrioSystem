import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * En el celular las tablas se vuelven una lista de filas de dos líneas, como Mail o
 * Contactos: nada de deslizar hacia el lado. La tabla se muestra desde `md`.
 */
export function ListaMovil({ children, className }: { children: ReactNode; className?: string }) {
  return <ul data-lista-movil className={cn('divide-y divide-gris-900/[0.06] md:hidden', className)}>{children}</ul>
}

interface FilaMovilProps {
  titulo: ReactNode
  subtitulo?: ReactNode
  valor?: ReactNode
  detalle?: ReactNode
  /** Elemento a la izquierda (avatar, punto de color). */
  inicio?: ReactNode
  onClick?: () => void
}

export function FilaMovil({ titulo, subtitulo, valor, detalle, inicio, onClick }: FilaMovilProps) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-gris-900/[0.05]"
      >
        {inicio}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium text-gris-900">{titulo}</div>
          {subtitulo && <div className="mt-0.5 truncate text-[13px] text-gris-500">{subtitulo}</div>}
        </div>
        {(valor || detalle) && (
          <div className="shrink-0 text-right">
            {valor && <div className="text-[15px] tabular-nums text-gris-900">{valor}</div>}
            {detalle && <div className="mt-0.5 text-[13px]">{detalle}</div>}
          </div>
        )}
        {onClick && <ChevronRight className="h-4 w-4 shrink-0 text-gris-300" />}
      </button>
    </li>
  )
}
