import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { useCajaActual } from '@/hooks/useCajaSesiones'
import { useLiquidarQuincena } from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import { etiquetaQuincena, type TotalesQuincena } from '@/lib/quincenas'
import { cn, formatCOP, mensajeError } from '@/lib/utils'
import type { Empleado, FormaPagoLiquidacion } from '@/types/database'

const FORMAS_PAGO: Record<FormaPagoLiquidacion, string> = {
  efectivo: 'Efectivo de la caja',
  transferencia: 'Transferencia',
  por_fuera: 'Pagado por fuera',
}

const AYUDA_FORMA: Record<FormaPagoLiquidacion, string> = {
  efectivo: 'Se registra el gasto Nómina por el neto y sale del cajón.',
  transferencia: 'Se registra el gasto Nómina por el neto; no toca el arqueo.',
  por_fuera: 'Solo se liquida: no queda movimiento en caja.',
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empleado: Empleado
  quincena: string
  totales: TotalesQuincena
}

/**
 * Cierra la quincena: suma el salario propuesto a lo que ya tiene la libreta y
 * deja el neto. Si da negativo, la diferencia pasa a la quincena siguiente.
 * El neto se paga desde la caja (efectivo o transferencia) o por fuera.
 */
export function LiquidarQuincenaDialog({ open, onOpenChange, empleado, quincena, totales }: Props) {
  const liquidar = useLiquidarQuincena()
  const { toast } = useToast()
  const { data: caja, isLoading: cargandoCaja } = useCajaActual()
  const [salario, setSalario] = useState('')
  const [formaPago, setFormaPago] = useState<FormaPagoLiquidacion>('efectivo')

  useEffect(() => {
    if (!open) return
    setSalario(empleado.salario_quincenal != null ? String(Math.round(empleado.salario_quincenal)) : '')
    setFormaPago('efectivo')
  }, [open, empleado])

  const salarioNum = Number(salario || 0)
  const aFavor = totales.aFavor + salarioNum
  const neto = aFavor - totales.enContra
  // Sin neto a pagar no sale nada de la caja, aunque se elija efectivo.
  const usaCaja = neto > 0 && formaPago !== 'por_fuera'
  const sinCaja = usaCaja && !cargandoCaja && !caja

  const onConfirmar = async () => {
    try {
      await liquidar.mutateAsync({ empleadoId: empleado.id, quincena, salario: salarioNum > 0 ? salarioNum : null, formaPago })
      toast({ title: 'Quincena liquidada', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al liquidar'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Liquidar quincena</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {empleado.nombre} · {etiquetaQuincena(quincena)}
          </p>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Salario de la quincena</Label>
            <InputDinero value={salario} onChange={setSalario} autoFocus />
            <p className="text-xs text-muted-foreground">Déjalo vacío si el salario se paga por fuera.</p>
          </div>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Salario</dt>
              <dd className="font-mono">{formatCOP(salarioNum)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Horas extra y otros a favor</dt>
              <dd className="font-mono">{formatCOP(totales.aFavor)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Préstamos y descuentos</dt>
              <dd className={totales.enContra === 0 ? 'font-mono text-gris-400' : 'font-mono'}>{totales.enContra > 0 && '− '}{formatCOP(totales.enContra)}</dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <dt>{neto >= 0 ? 'Neto a pagar' : 'Queda debiendo'}</dt>
              <dd className={cn('font-mono', neto < 0 && 'text-destructive')}>{formatCOP(Math.abs(neto))}</dd>
            </div>
          </dl>
          {neto > 0 && (
            <div className="space-y-1">
              <Label>Cómo se paga</Label>
              <Select value={formaPago} onValueChange={(v) => setFormaPago(v as FormaPagoLiquidacion)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(FORMAS_PAGO) as FormaPagoLiquidacion[]).map((f) => (
                    <SelectItem key={f} value={f}>{FORMAS_PAGO[f]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{AYUDA_FORMA[formaPago]}</p>
            </div>
          )}
          {sinCaja && (
            <p className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              No hay caja abierta. Ábrela en Caja o elige «Pagado por fuera».
            </p>
          )}
          {neto < 0 && (
            <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
              Los descuentos superan lo que se le paga: {formatCOP(-neto)} pasan como saldo a la quincena siguiente.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={onConfirmar} disabled={liquidar.isPending || sinCaja || (aFavor === 0 && totales.enContra === 0)}>
            {liquidar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Liquidar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
