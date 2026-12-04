import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface Cifra {
  titulo: string
  valor: ReactNode
  nota?: ReactNode
  /** Color de la cifra cuando importa (lo que falta, lo vencido). Lo normal va en tinta. */
  tono?: 'rojo' | 'verde' | 'naranja'
}

const TONO = { rojo: 'text-apple-rojo-texto', verde: 'text-apple-verde-texto', naranja: 'text-apple-naranja-texto' }

/**
 * Cifras en una sola franja de vidrio con líneas finas entre ellas, como en Inicio y en
 * el panel: se leen de corrido y no compiten como tarjetas sueltas.
 */
export function FranjaCifras({ cifras, className }: { cifras: Cifra[]; className?: string }) {
  const columnas = cifras.length >= 4 ? 'lg:grid-cols-4' : cifras.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-gris-900/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-14px_rgba(0,0,0,0.12)]',
        columnas,
        cifras.length === 3 && 'grid-cols-1 sm:grid-cols-3',
        className
      )}
    >
      {cifras.map((c) => (
        <div key={c.titulo} className="min-w-0 bg-superficie/90 px-4 py-4 sm:px-5">
          <p className="text-[12px] leading-snug text-gris-500 sm:text-[13px]">{c.titulo}</p>
          <p className={cn('mt-1 text-[19px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-gris-900 sm:text-[24px]', c.tono && TONO[c.tono])}>
            {c.valor}
          </p>
          {c.nota && <p className="mt-0.5 text-xs text-gris-500">{c.nota}</p>}
        </div>
      ))}
    </div>
  )
}
