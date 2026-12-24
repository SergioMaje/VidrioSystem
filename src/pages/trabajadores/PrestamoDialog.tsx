import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { useCajaActual } from '@/hooks/useCajaSesiones'
import { usePrestarAEmpleado } from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import { etiquetaQuincena, quincenaSiguiente } from '@/lib/quincenas'
import { formatCOP, mensajeError } from '@/lib/utils'
import type { Empleado } from '@/types/database'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empleado: Empleado
  /** Primera quincena abierta: ahí cae la primera cuota. */
  primeraQuincena: string
}

/**
 * Préstamo o adelanto a un trabajador: la plata sale de la caja abierta (como gasto
 * "Préstamo") y se le descuenta en la quincena, o repartida en cuotas.
 */
export function PrestamoDialog({ open, onOpenChange, empleado, primeraQuincena }: Props) {
  const prestar = usePrestarAEmpleado()
  const { data: caja, isLoading: cargandoCaja } = useCajaActual()
  const { toast } = useToast()

  const [monto, setMonto] = useState('')
  const [concepto, setConcepto] = useState('')
  const [cuotas, setCuotas] = useState('1')
  const [metodo, setMetodo] = useState<'efectivo' | 'transferencia'>('efectivo')

  useEffect(() => {
    if (!open) return
    setMonto('')
    setConcepto('')
    setCuotas('1')
    setMetodo('efectivo')
  }, [open])

  const montoNum = Number(monto || 0)
  const cuotasNum = Math.min(24, Math.max(1, Number(cuotas) || 1))
  const valorCuota = Math.trunc(montoNum / cuotasNum)

  // Mismo reparto que el RPC: cuotas enteras, la última con el residuo.
  const plan: { quincena: string; monto: number }[] = []
  let q = primeraQuincena
  for (let i = 1; i <= cuotasNum && montoNum > 0; i++) {
    plan.push({ quincena: q, monto: i === cuotasNum ? montoNum - valorCuota * (cuotasNum - 1) : valorCuota })
    q = quincenaSiguiente(q)
  }

  const sinCaja = !cargandoCaja && !caja
  const valido = montoNum > 0 && !sinCaja

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valido) return
    try {
      await prestar.mutateAsync({
        empleadoId: empleado.id,
        monto: montoNum,
        concepto: concepto.trim(),
        cuotas: cuotasNum,
        metodoPago: metodo,
      })
      toast({ title: 'Préstamo registrado en caja', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al registrar el préstamo'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Préstamo o adelanto</DialogTitle>
          <p className="text-sm text-muted-foreground">{empleado.nombre}</p>
        </DialogHeader>
        {sinCaja && (
          <p className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            No hay caja abierta. La plata sale de la caja: ábrela primero en Caja.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-4" data-campos-flechas>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Monto</Label>
              <InputDinero value={monto} onChange={setMonto} autoFocus />
            </div>
            <div className="space-y-1">
              <Label>Se entrega en</Label>
              <Select value={metodo} onValueChange={(v) => setMetodo(v as 'efectivo' | 'transferencia')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="efectivo">Efectivo (sale del cajón)</SelectItem>
                  <SelectItem value="transferencia">Transferencia</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Cuotas (quincenas)</Label>
              <Input
                inputMode="numeric"
                value={cuotas}
                onChange={(e) => setCuotas(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="text-right font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label>Motivo (opcional)</Label>
              <Input value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Arreglo de la moto" />
            </div>
          </div>
          {plan.length > 0 && (
            <div className="rounded-md border p-2 text-sm">
              <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Se le descuenta</p>
              <ul className="space-y-0.5">
                {plan.map((c) => (
                  <li key={c.quincena} className="flex justify-between">
                    <span>{etiquetaQuincena(c.quincena)}</span>
                    <span className="font-mono">{formatCOP(c.monto)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={!valido || prestar.isPending}>
              {prestar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Entregar {montoNum > 0 && formatCOP(montoNum)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
