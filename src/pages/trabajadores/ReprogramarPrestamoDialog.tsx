import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useCuotasPrestamo, useReprogramarPrestamo } from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import { planCuotas, type FrecuenciaPrestamo } from '@/lib/quincenas'
import { formatCOP, mensajeError } from '@/lib/utils'
import { CamposCuotas } from './CamposCuotas'
import type { Empleado, EmpleadoMovimiento } from '@/types/database'

interface Props {
  onClose: () => void
  empleado: Empleado
  /** Cualquier cuota pendiente del préstamo. */
  movimiento: EmpleadoMovimiento
  primeraQuincena: string
}

/**
 * Cambia cuándo se descuenta lo que falta de un préstamo. La caja no se toca y
 * las cuotas ya liquidadas quedan como están.
 */
export function ReprogramarPrestamoDialog({ onClose, empleado, movimiento, primeraQuincena }: Props) {
  const reprogramar = useReprogramarPrestamo()
  const { data, isLoading, error } = useCuotasPrestamo(movimiento.caja_movimiento_id)
  const { toast } = useToast()

  // null = sin tocar: se propone el mismo número de cuotas que faltan.
  const [cuotas, setCuotas] = useState<string | null>(null)
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPrestamo>('mensual')
  const [desde, setDesde] = useState(primeraQuincena)
  const [motivo, setMotivo] = useState('')

  const pendientes = (data ?? []).filter((c) => !c.liquidacion_id)
  const descontadas = (data ?? []).length - pendientes.length
  const pendiente = pendientes.reduce((s, c) => s + Number(c.monto), 0)
  const cuotasTexto = cuotas ?? String(pendientes.length || 1)
  const cuotasNum = Math.min(24, Math.max(1, Number(cuotasTexto) || 1))
  const plan = planCuotas(pendiente, cuotasNum, desde, frecuencia)
  const valido = pendiente > 0 && motivo.trim().length > 0

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valido) return
    try {
      await reprogramar.mutateAsync({
        movimientoId: movimiento.id,
        cuotas: cuotasNum,
        frecuencia,
        desde,
        motivo: motivo.trim(),
      })
      toast({ title: 'Préstamo reprogramado', variant: 'success' })
      onClose()
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al reprogramar el préstamo'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reprogramar préstamo</DialogTitle>
          <DialogDescription>
            {empleado.nombre}. Cambia cuándo se le descuenta; la caja no se mueve.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <LoadingSpinner className="py-8" />
        ) : error ? (
          <p className="text-sm text-destructive">{mensajeError(error, 'No se pudieron cargar las cuotas')}</p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4" data-campos-flechas>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                Falta por descontar{descontadas > 0 && ` (${descontadas} ${descontadas === 1 ? 'cuota ya descontada' : 'cuotas ya descontadas'})`}
              </span>
              <span className="font-mono font-semibold">{formatCOP(pendiente)}</span>
            </div>
            <CamposCuotas
              cuotas={cuotasTexto}
              onCuotas={setCuotas}
              frecuencia={frecuencia}
              onFrecuencia={setFrecuencia}
              desde={desde}
              onDesde={setDesde}
              primeraQuincena={primeraQuincena}
              plan={plan}
            />
            <div className="space-y-1">
              <Label htmlFor="reprogramar-motivo">Motivo</Label>
              <Input
                id="reprogramar-motivo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Se acordó cobrarlo cada mes"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={!valido || reprogramar.isPending}>
                {reprogramar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Reprogramar
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
