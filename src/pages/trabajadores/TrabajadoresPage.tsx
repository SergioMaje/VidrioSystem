import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { HardHat, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { TrabajadorFormDialog } from './TrabajadorFormDialog'
import { useEmpleados, useLiquidaciones, useMovimientosQuincena } from '@/hooks/useTrabajadores'
import { etiquetaQuincena, quincenaActual, totalesQuincena } from '@/lib/quincenas'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import { cn, formatCOP } from '@/lib/utils'

/**
 * Trabajadores: la libreta de cada uno en la quincena actual. A favor es lo que
 * se le debe pagar (horas extra, bonos); en contra, lo que debe (préstamos,
 * adelantos). El neto se paga al liquidar.
 */
export function TrabajadoresPage() {
  const navigate = useNavigate()
  const quincena = quincenaActual()
  const [busqueda, setBusqueda] = useState('')
  const [verRetirados, setVerRetirados] = useState(false)
  const [formOpen, setFormOpen] = useState(false)

  const { data: empleados, isLoading } = useEmpleados()
  const { data: movimientos } = useMovimientosQuincena(quincena)
  const { data: liquidaciones } = useLiquidaciones({ quincena })

  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (empleados ?? [])
      .filter((e) => verRetirados || e.activo)
      .filter((e) => !q || e.nombre.toLowerCase().includes(q) || (e.cargo ?? '').toLowerCase().includes(q))
      .map((e) => ({
        empleado: e,
        totales: totalesQuincena((movimientos ?? []).filter((m) => m.empleado_id === e.id)),
        liquidada: (liquidaciones ?? []).some((l) => l.empleado_id === e.id),
      }))
  }, [empleados, movimientos, liquidaciones, busqueda, verRetirados])

  const resumen = useMemo(
    () => filas.reduce(
      (acc, f) => ({ aFavor: acc.aFavor + f.totales.aFavor, enContra: acc.enContra + f.totales.enContra }),
      { aFavor: 0, enContra: 0 },
    ),
    [filas],
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-busqueda
            placeholder="Buscar trabajador..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={verRetirados} onChange={(e) => setVerRetirados(e.target.checked)} />
            Ver retirados
          </label>
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo trabajador
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Quincena</p>
            <p className="text-lg font-semibold">{etiquetaQuincena(quincena)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Por pagar a trabajadores</p>
            <p className="font-mono text-lg font-semibold text-emerald-700">{formatCOP(resumen.aFavor)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Por descontar</p>
            <p className="font-mono text-lg font-semibold text-amber-700">{formatCOP(resumen.enContra)}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filas.length === 0 ? (
            <EmptyState
              icon={HardHat}
              title="No hay trabajadores"
              description="Agrega a tus trabajadores para llevar sus horas extra y préstamos por quincena"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Trabajador</th>
                    <th className="px-4 py-3 text-right">A favor</th>
                    <th className="px-4 py-3 text-right">En contra</th>
                    <th className="px-4 py-3 text-right">Neto</th>
                    <th className="px-4 py-3">Quincena</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map(({ empleado, totales, liquidada }) => (
                    <tr
                      key={empleado.id}
                      {...FILA_NAVEGABLE}
                      className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                      onClick={() => navigate(`/trabajadores/${empleado.id}`)}
                      title="Ver la cuenta del trabajador"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium">
                          {empleado.nombre}
                          {!empleado.activo && <Badge variant="secondary" className="ml-2">Retirado</Badge>}
                        </p>
                        {empleado.cargo && <p className="text-xs text-muted-foreground">{empleado.cargo}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{formatCOP(totales.aFavor)}</td>
                      <td className="px-4 py-3 text-right font-mono">{formatCOP(totales.enContra)}</td>
                      <td className={cn('px-4 py-3 text-right font-mono font-semibold', totales.neto < 0 && 'text-destructive')}>
                        {formatCOP(totales.neto)}
                      </td>
                      <td className="px-4 py-3">
                        {liquidada
                          ? <Badge variant="secondary">Liquidada</Badge>
                          : <Badge variant="outline">Abierta</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <TrabajadorFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  )
}
