import { cn, formatMiles } from '@/lib/utils'
import { estiloSeccion, SECCIONES, type FiltroSeccion } from '@/lib/secciones'
import type { Seccion } from '@/types/database'

interface CarpetasSeccionesProps {
  activa: FiltroSeccion
  onCambiar: (filtro: FiltroSeccion) => void
  /** Cuántas cotizaciones hay en cada carpeta, con el resto de filtros aplicados. */
  conteos: Record<FiltroSeccion, number>
}

/**
 * Las carpetas del listado: Todas, una por sección con cotizaciones y Sin
 * clasificar. Una cotización cuenta en cada carpeta de sus productos, así que
 * las carpetas pueden sumar más que «Todas».
 */
export function CarpetasSecciones({ activa, onCambiar, conteos }: CarpetasSeccionesProps) {
  // Se esconden las vacías, salvo la que está elegida (si no, no se podría salir).
  const visibles = SECCIONES.filter((s) => conteos[s] > 0 || activa === s)
  const sinClasificar = conteos.sin_clasificar > 0 || activa === 'sin_clasificar'

  return (
    <div role="group" aria-label="Carpetas" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      <Carpeta activa={activa === 'todas'} onClick={() => onCambiar('todas')} texto="Todas" cantidad={conteos.todas} />
      {visibles.map((s) => {
        const { plural, color } = estiloSeccion(s)
        return (
          <Carpeta key={s} activa={activa === s} onClick={() => onCambiar(s)} texto={plural} cantidad={conteos[s]} color={color} />
        )
      })}
      {sinClasificar && (
        <Carpeta
          activa={activa === 'sin_clasificar'}
          onClick={() => onCambiar('sin_clasificar')}
          texto="Sin clasificar"
          cantidad={conteos.sin_clasificar}
          color="rgb(var(--gris-400))"
        />
      )}
    </div>
  )
}

function Carpeta({ activa, onClick, texto, cantidad, color }: {
  activa: boolean
  onClick: () => void
  texto: string
  cantidad: number
  color?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors',
        activa
          ? 'bg-background font-medium text-foreground shadow-sm ring-1 ring-gris-900/[0.08]'
          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
      )}
    >
      {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />}
      {texto}
      <span className="tabular-nums text-gris-400">{formatMiles(cantidad)}</span>
    </button>
  )
}

/** Las secciones de una cotización: punto de color y nombre, en una línea. */
export function EtiquetasSecciones({ secciones, className }: { secciones: Seccion[]; className?: string }) {
  if (secciones.length === 0) return null
  return (
    <span className={cn('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground', className)}>
      {secciones.map((s) => {
        const { label, color } = estiloSeccion(s)
        return (
          <span key={s} className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
            {label}
          </span>
        )
      })}
    </span>
  )
}
