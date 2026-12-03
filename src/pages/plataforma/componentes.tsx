import type { ReactNode } from 'react'
import { cn, formatCOP, formatFecha } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { sinUso } from './fechas'
import { estadoCobro, nombrePlan, textoCobro } from './negocio'

// Piezas del panel superadmin. Estilo sobrio: papel (stone), tinta oscura, bordes finos y
// un color solo cuando dice algo (rojo = problema, ámbar = atención, verde = bien).

/** Título de la página con su descripción y, a la derecha, sus acciones. */
export function Encabezado({
  titulo,
  descripcion,
  antes,
  children,
}: {
  titulo: ReactNode
  descripcion?: ReactNode
  antes?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-stone-200 pb-6 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {antes}
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-stone-900">{titulo}</h1>
        {descripcion && <div className="mt-1.5 text-sm text-stone-500">{descripcion}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </header>
  )
}

export interface Cifra {
  etiqueta: string
  valor: ReactNode
  nota?: ReactNode
  alerta?: boolean
}

/** Cifras principales en una sola franja, separadas por líneas (no tarjetas sueltas). */
export function Cifras({ items, cargando }: { items: Cifra[]; cargando?: boolean }) {
  return (
    <div className="grid overflow-hidden rounded-lg border border-stone-200 bg-white sm:grid-cols-2 lg:grid-cols-4">
      {items.map((c, i) => (
        <div
          key={c.etiqueta}
          className={cn(
            'px-5 py-4',
            i > 0 && 'border-t border-stone-200 sm:border-t-0',
            i % 2 === 1 && 'sm:border-l',
            i >= 2 && 'sm:border-t lg:border-t-0',
            i > 0 && 'lg:border-l'
          )}
        >
          <p className="text-xs font-medium text-stone-500">{c.etiqueta}</p>
          <p className={cn('mt-1.5 text-2xl font-semibold tabular-nums tracking-tight', c.alerta ? 'text-red-700' : 'text-stone-900')}>
            {cargando ? <span className="text-stone-300">—</span> : c.valor}
          </p>
          {c.nota && !cargando && <p className="mt-1 text-xs text-stone-500">{c.nota}</p>}
        </div>
      ))}
    </div>
  )
}

/** Bloque con título fino arriba y el contenido en papel blanco. */
export function Seccion({
  titulo,
  descripcion,
  accion,
  children,
  className,
  sinRelleno,
}: {
  titulo?: ReactNode
  descripcion?: ReactNode
  accion?: ReactNode
  children: ReactNode
  className?: string
  sinRelleno?: boolean
}) {
  return (
    <section className={cn('overflow-hidden rounded-lg border border-stone-200 bg-white', className)}>
      {(titulo || accion) && (
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-3.5">
          <div className="min-w-0">
            {titulo && <h2 className="text-sm font-semibold text-stone-900">{titulo}</h2>}
            {descripcion && <p className="mt-0.5 text-xs text-stone-500">{descripcion}</p>}
          </div>
          {accion}
        </div>
      )}
      <div className={cn(!sinRelleno && 'p-5')}>{children}</div>
    </section>
  )
}

/** Mensaje centrado para listas vacías. */
export function Vacio({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-stone-400">{children}</p>
}

const TONOS = {
  stone: 'bg-stone-100 text-stone-700',
  emerald: 'bg-emerald-50 text-emerald-800',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-800',
  blue: 'bg-sky-50 text-sky-800',
} as const

export type Tono = keyof typeof TONOS

/** Etiqueta pequeña. El color solo cuando significa algo. */
export function Etiqueta({ tono = 'stone', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium', TONOS[tono])}>
      {children}
    </span>
  )
}

export function EstadoEmpresa({ empresa }: { empresa: EmpresaResumen }) {
  if (!empresa.activa) return <Etiqueta tono="red">Suspendida</Etiqueta>
  if (sinUso(empresa)) return <Etiqueta tono="amber">Sin uso</Etiqueta>
  return <Etiqueta tono="emerald">Activa</Etiqueta>
}

export function PlanEmpresaTexto({ empresa }: { empresa: EmpresaResumen }) {
  const dePago = empresa.plan === 'mensual' || empresa.plan === 'anual'
  return (
    <div className="leading-tight">
      <p className="text-stone-900">{nombrePlan(empresa.plan)}</p>
      {dePago && (
        <p className="text-xs text-stone-500 tabular-nums">
          {formatCOP(empresa.valor_plan)} / {empresa.plan === 'anual' ? 'año' : 'mes'}
        </p>
      )}
    </div>
  )
}

export function CobroEmpresa({ empresa }: { empresa: EmpresaResumen }) {
  if (!empresa.proximo_cobro || empresa.plan === 'gratis') return <span className="text-stone-300">—</span>
  const estado = estadoCobro(empresa)
  return (
    <div className="leading-tight">
      <p className="tabular-nums text-stone-900">{formatFecha(empresa.proximo_cobro)}</p>
      <p
        className={cn(
          'text-xs',
          estado === 'vencido' ? 'font-medium text-red-700' : estado === 'por_vencer' ? 'text-amber-700' : 'text-stone-500'
        )}
      >
        {empresa.plan === 'prueba' ? 'Fin de la prueba' : textoCobro(empresa.proximo_cobro)}
      </p>
    </div>
  )
}

/** Iniciales de una vidriería, como monograma. */
export function Iniciales({ nombre, className }: { nombre: string; className?: string }) {
  const letras = nombre
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter((p) => p.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(p))
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md border border-stone-200 bg-stone-50 font-semibold text-stone-700',
        className
      )}
    >
      {letras || '?'}
    </span>
  )
}
