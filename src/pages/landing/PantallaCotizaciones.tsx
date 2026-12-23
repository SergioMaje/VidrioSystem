import { cn } from '@/lib/utils'

/** Cotizaciones inventadas: nunca datos de una vidriería real. */
const FILAS = [
  { producto: 'Ventana corrediza', medida: '180 × 120 cm', cliente: 'Laura Restrepo', valor: '$ 860.000', estado: 'Aprobada', punto: 'bg-apple-verde' },
  { producto: 'División de baño', medida: '140 × 190 cm', cliente: 'Hotel El Mirador', valor: '$ 1.240.000', estado: 'Enviada', punto: 'bg-apple-azul' },
  { producto: 'Espejo biselado', medida: '90 × 70 cm', cliente: 'Andrés Molina', valor: '$ 215.000', estado: 'Enviada', punto: 'bg-apple-azul' },
  { producto: 'Puerta batiente', medida: '95 × 210 cm', cliente: 'Café La Esquina', valor: '$ 1.580.000', estado: 'Borrador', punto: 'bg-gris-400' },
]

const CIFRAS = [
  { rotulo: 'Por cobrar', valor: '$ 2.340.000' },
  { rotulo: 'En el taller', valor: '6 órdenes' },
  { rotulo: 'Ventas de hoy', valor: '$ 1.120.000' },
]

/** Lo que se ve detrás de la ventana de la portada: el sistema recreado con datos de ejemplo. */
export function PantallaCotizaciones({ className }: { className?: string }) {
  return (
    <div className={cn('lp-pantalla rounded-2xl bg-superficie text-gris-900', className)}>
      <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
        <p className="text-[17px] font-semibold tracking-[-0.01em] sm:text-xl">Cotizaciones</p>
        <span className="shrink-0 rounded-full bg-apple-azul px-3 py-1 text-xs font-medium text-white sm:text-[13px]">
          Nueva cotización
        </span>
      </div>

      <div className="lp-cifras grid-cols-3 divide-x divide-gris-900/[0.06] border-y border-gris-900/[0.06]">
        {CIFRAS.map((c) => (
          <div key={c.rotulo} className="min-w-0 px-4 py-3 sm:px-6">
            <p className="truncate text-xs text-gris-500">{c.rotulo}</p>
            <p className="mt-0.5 whitespace-nowrap text-[15px] font-semibold tabular-nums">{c.valor}</p>
          </div>
        ))}
      </div>

      <ul className="divide-y divide-gris-900/[0.06]">
        {FILAS.map((f) => (
          <li key={f.producto} className="lp-fila flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6 sm:py-3.5">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium sm:text-[15px]">
                {f.producto} <span className="font-normal text-gris-500">{f.medida}</span>
              </p>
              <p className="truncate text-xs text-gris-500 sm:text-[13px]">{f.cliente}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[13px] font-medium tabular-nums sm:text-[15px]">{f.valor}</p>
              <p className="flex items-center justify-end gap-1.5 text-xs text-gris-500 sm:text-[13px]">
                <span className={cn('h-2 w-2 rounded-full', f.punto)} />
                {f.estado}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
