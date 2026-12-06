import { useState } from 'react'
import { Archive, ArchiveRestore, Bookmark, History, Pencil, Plus, Search } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import {
  useActualizarPredeterminada,
  usePredeterminadas,
  type ItemCotizadoParaPredeterminada,
  type PredeterminadaInput,
} from '@/hooks/usePredeterminadas'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { formatCantidad, formatCOP } from '@/lib/utils'
import { valoresDesdeItem } from '@/lib/predeterminadas'
import { PredeterminadaDialog } from './PredeterminadaDialog'
import { DesdeCotizacionesDialog } from './DesdeCotizacionesDialog'
import { EtiquetasSecciones } from './CarpetasSecciones'
import type { CotizacionPredeterminada } from '@/types/database'

/**
 * Cotizaciones predeterminadas: los productos que se cotizan seguido. El admin
 * las crea, edita y archiva; los demás las ven y las usan al cotizar.
 */
export function PredeterminadasTab() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const { data: predeterminadas, isLoading } = usePredeterminadas()
  const actualizar = useActualizarPredeterminada()
  const { toast } = useToast()
  const [busqueda, setBusqueda] = useState('')
  // pred: la que se edita; valores y origen: al crearla desde un ítem ya cotizado.
  const [dialogo, setDialogo] = useState<{
    pred: CotizacionPredeterminada | null
    valores?: Partial<PredeterminadaInput>
    origen?: { numero: string; fecha: string }
  } | null>(null)
  const [desdeCotizacionesOpen, setDesdeCotizacionesOpen] = useState(false)

  const elegirItem = (item: ItemCotizadoParaPredeterminada) =>
    setDialogo({
      pred: null,
      valores: valoresDesdeItem(item),
      origen: { numero: item.cotizacion.numero, fecha: item.cotizacion.fecha_emision },
    })

  const q = busqueda.trim().toLowerCase()
  const filtradas = (predeterminadas ?? [])
    .filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.descripcion.toLowerCase().includes(q))
    // Las activas primero; dentro de cada grupo, por nombre (así llegan de la base).
    .sort((a, b) => Number(b.activa) - Number(a.activa))

  const cambiarActiva = async (pred: CotizacionPredeterminada) => {
    try {
      await actualizar.mutateAsync({ id: pred.id, activa: !pred.activa })
      toast({ title: pred.activa ? `"${pred.nombre}" archivada` : `"${pred.nombre}" reactivada`, variant: 'success' })
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'No se pudo guardar', variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-busqueda
            placeholder="Buscar predeterminada..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-9"
          />
        </div>
        {esAdmin && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDesdeCotizacionesOpen(true)}>
              <History className="mr-2 h-4 w-4" />
              Desde cotizaciones anteriores
            </Button>
            <Button onClick={() => setDialogo({ pred: null })}>
              <Plus className="mr-2 h-4 w-4" />
              Nueva predeterminada
            </Button>
          </div>
        )}
      </div>

      <p className="text-sm text-muted-foreground">
        Productos que se cotizan seguido. Al crear una cotización, en la pestaña «Predeterminada» se
        elige uno, se escriben las medidas y el precio sale del valor del m².
        {esAdmin && ' También puedes sacarlas de productos que ya cotizaste.'}
        {!esAdmin && ' Solo un administrador puede crearlas o cambiarlas.'}
      </p>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filtradas.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title={q ? 'Ninguna coincide' : 'Sin predeterminadas'}
              description={
                q ? 'Prueba con otro nombre'
                  : esAdmin ? 'Crea la primera con «Nueva predeterminada»'
                  : 'Un administrador puede crearlas'
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Nombre</th>
                    <th className="px-4 py-3 text-right">Valor m²</th>
                    <th className="px-4 py-3 text-right">Área mínima</th>
                    <th className="px-4 py-3">Estado</th>
                    {esAdmin && <th className="px-4 py-3" aria-label="Acciones" />}
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((pred) => (
                    <tr key={pred.id} className="border-b last:border-0">
                      <td className="px-4 py-3">
                        <span className="font-medium">{pred.nombre}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{pred.descripcion}</span>
                        {pred.seccion && <EtiquetasSecciones secciones={[pred.seccion]} className="mt-0.5" />}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {pred.precio_m2 != null ? formatCOP(pred.precio_m2) : <span className="font-sans text-gris-400">Al cotizar</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {pred.area_minima_m2 != null ? `${formatCantidad(pred.area_minima_m2)} m²` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {pred.activa ? <Badge variant="success">Activa</Badge> : <Badge variant="secondary">Archivada</Badge>}
                      </td>
                      {esAdmin && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Editar"
                              aria-label={`Editar ${pred.nombre}`}
                              onClick={() => setDialogo({ pred })}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              title={pred.activa ? 'Archivar' : 'Reactivar'}
                              aria-label={`${pred.activa ? 'Archivar' : 'Reactivar'} ${pred.nombre}`}
                              disabled={actualizar.isPending}
                              onClick={() => cambiarActiva(pred)}
                            >
                              {pred.activa ? <Archive className="h-3.5 w-3.5" /> : <ArchiveRestore className="h-3.5 w-3.5" />}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PredeterminadaDialog
        open={dialogo !== null}
        onOpenChange={(abierto) => !abierto && setDialogo(null)}
        predeterminada={dialogo?.pred}
        valoresIniciales={dialogo?.valores}
        origen={dialogo?.origen}
      />
      <DesdeCotizacionesDialog
        open={desdeCotizacionesOpen}
        onOpenChange={setDesdeCotizacionesOpen}
        onElegir={elegirItem}
      />
    </div>
  )
}
