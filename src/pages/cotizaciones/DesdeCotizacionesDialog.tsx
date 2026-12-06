import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  LIMITE_ITEMS_COTIZADOS,
  usePredeterminadas,
  useItemsCotizadosParaPredeterminada,
  type ItemCotizadoParaPredeterminada,
} from '@/hooks/usePredeterminadas'
import { claveDescripcion, precioM2DesdeItem } from '@/lib/predeterminadas'
import { cn, formatCOP, formatFecha, nombreCompleto } from '@/lib/utils'

interface DesdeCotizacionesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** El admin eligió un ítem: se abre el formulario de la predeterminada. */
  onElegir: (item: ItemCotizadoParaPredeterminada) => void
}

/** Espera a que el admin deje de escribir para no consultar en cada letra. */
function useRetrasado(valor: string, ms = 300) {
  const [retrasado, setRetrasado] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setRetrasado(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return retrasado
}

/**
 * Buscador de ítems ya cotizados para volverlos predeterminadas. Se queda
 * abierto detrás del formulario: así se pueden convertir varios seguidos.
 */
export function DesdeCotizacionesDialog({ open, onOpenChange, onElegir }: DesdeCotizacionesDialogProps) {
  const [busqueda, setBusqueda] = useState('')
  const q = useRetrasado(busqueda)
  const { data: items, isLoading, isFetching, error } = useItemsCotizadosParaPredeterminada(q, open)
  const { data: predeterminadas } = usePredeterminadas()
  const listaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) setBusqueda('')
  }, [open])

  // Las que ya existen se marcan para no repetirlas.
  const yaExisten = useMemo(
    () => new Set((predeterminadas ?? []).filter((p) => p.activa).map((p) => claveDescripcion(p.descripcion))),
    [predeterminadas]
  )

  const botones = () => Array.from(listaRef.current?.querySelectorAll<HTMLButtonElement>('button[data-item]') ?? [])

  // ↑/↓ recorren la lista; desde el buscador, ↓ entra a la primera.
  const moverFoco = (e: React.KeyboardEvent, desde: number) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const lista = botones()
    if (lista.length === 0) return
    e.preventDefault()
    const destino = desde + (e.key === 'ArrowDown' ? 1 : -1)
    if (destino < 0) {
      document.getElementById('desde-cotizaciones-busqueda')?.focus()
      return
    }
    lista[Math.min(destino, lista.length - 1)]?.focus()
  }

  const corta = busqueda.trim().length === 1

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col">
        <DialogHeader>
          <DialogTitle>Desde cotizaciones anteriores</DialogTitle>
          <DialogDescription>
            Elige un producto que ya cotizaste para guardarlo como predeterminada. El valor del m² sale
            de su precio y sus medidas, y puedes cambiar todo antes de guardar.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="desde-cotizaciones-busqueda"
            placeholder="Buscar por descripción…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            onKeyDown={(e) => moverFoco(e, -1)}
            className="pl-9"
            autoFocus
          />
          {isFetching && !isLoading && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>

        <div ref={listaRef} className="-mx-6 min-h-0 flex-1 overflow-y-auto border-y">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p className="px-6 py-8 text-center text-sm text-destructive">No se pudieron traer los ítems</p>
          ) : !items?.length ? (
            <p className="px-6 py-8 text-center text-[13px] text-gris-400">
              {corta
                ? 'Escribe al menos dos letras'
                : q
                  ? 'No hay ítems cotizados a mano con esa descripción'
                  : 'Aún no hay ítems cotizados a mano'}
            </p>
          ) : (
            items.map((item, idx) => {
              const precioM2 = precioM2DesdeItem(item.precio_unitario, item.ancho_cm, item.alto_cm)
              const existe = yaExisten.has(claveDescripcion(item.descripcion))
              const cliente = item.cotizacion.cliente
              return (
                <button
                  key={item.id}
                  type="button"
                  data-item=""
                  onClick={() => onElegir(item)}
                  onKeyDown={(e) => moverFoco(e, idx)}
                  className={cn(
                    'flex w-full items-start justify-between gap-3 border-b px-6 py-3 text-left text-sm transition-colors last:border-b-0',
                    'hover:bg-muted/40 focus:bg-muted/60 focus:outline-none focus:shadow-[inset_3px_0_0_hsl(var(--primary))]'
                  )}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium leading-snug">
                      {item.descripcion}
                      {existe && <Badge variant="secondary" className="ml-2 align-middle">Ya es predeterminada</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.cotizacion.numero} · {formatFecha(item.cotizacion.fecha_emision)}
                      {cliente && ` · ${nombreCompleto(cliente)}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p>{precioM2 != null ? `${formatCOP(precioM2)}/m²` : <span className="text-gris-400">Sin medidas</span>}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.ancho_cm && item.alto_cm ? `${item.ancho_cm} × ${item.alto_cm} cm · ` : ''}
                      {formatCOP(item.precio_unitario)}
                    </p>
                  </div>
                </button>
              )
            })
          )}
        </div>

        {items?.length === LIMITE_ITEMS_COTIZADOS && (
          <p className="text-xs text-muted-foreground">
            Se muestran los {LIMITE_ITEMS_COTIZADOS} más recientes. Escribe para encontrar otros.
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
