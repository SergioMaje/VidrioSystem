import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { useRegistrarHoraExtra, useRegistrarMovimientoEmpleado } from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import { TIPO_MOVIMIENTO_EMPLEADO, TIPOS_MANUALES, etiquetaQuincena } from '@/lib/quincenas'
import { formatCOP, mensajeError } from '@/lib/utils'
import type { Empleado, TipoMovimientoEmpleado } from '@/types/database'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empleado: Empleado
  quincena: string
  /** 'hora_extra' abre el formulario de horas; 'otro', el de monto con tipo. */
  modo: 'hora_extra' | 'otro'
}

/** Registra horas extra (horas × tarifa) o un bono o descuento. Los adelantos van por PrestamoDialog. */
export function MovimientoEmpleadoDialog({ open, onOpenChange, empleado, quincena, modo }: Props) {
  const registrarHoras = useRegistrarHoraExtra()
  const registrarOtro = useRegistrarMovimientoEmpleado()
  const { toast } = useToast()

  const [horas, setHoras] = useState('')
  const [tarifa, setTarifa] = useState('')
  const [tipo, setTipo] = useState<TipoMovimientoEmpleado>('bono')
  const [monto, setMonto] = useState('')
  const [concepto, setConcepto] = useState('')

  useEffect(() => {
    if (!open) return
    setHoras('')
    setTarifa(empleado.tarifa_hora_extra != null ? String(Math.round(empleado.tarifa_hora_extra)) : '')
    setTipo('bono')
    setMonto('')
    setConcepto('')
  }, [open, empleado])

  const horasNum = Number(horas.replace(',', '.'))
  const totalHoras = horasNum > 0 && tarifa ? Math.round(horasNum * Number(tarifa) * 100) / 100 : 0
  const pendiente = registrarHoras.isPending || registrarOtro.isPending
  const valido = modo === 'hora_extra'
    ? horasNum > 0 && Number(tarifa) > 0
    : Number(monto) > 0 && concepto.trim().length > 0

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valido) return
    try {
      if (modo === 'hora_extra') {
        await registrarHoras.mutateAsync({
          empleadoId: empleado.id,
          quincena,
          horas: horasNum,
          // Solo se manda si difiere de la del trabajador: así queda claro cuál se usó.
          tarifa: Number(tarifa) === empleado.tarifa_hora_extra ? null : Number(tarifa),
          concepto: concepto.trim(),
        })
      } else {
        await registrarOtro.mutateAsync({
          empleadoId: empleado.id,
          quincena,
          tipo,
          concepto: concepto.trim(),
          monto: Number(monto),
        })
      }
      toast({ title: 'Movimiento registrado', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al registrar'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{modo === 'hora_extra' ? 'Horas extra' : 'Otro movimiento'}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {empleado.nombre} · quincena {etiquetaQuincena(quincena)}
          </p>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" data-campos-flechas>
          {modo === 'hora_extra' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Horas</Label>
                  <Input
                    inputMode="decimal"
                    value={horas}
                    onChange={(e) => setHoras(e.target.value.replace(/[^\d.,]/g, ''))}
                    autoFocus
                    placeholder="0"
                    className="text-right font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Valor hora</Label>
                  <InputDinero value={tarifa} onChange={setTarifa} />
                </div>
              </div>
              <p className="text-right text-sm">
                Total: <span className="font-mono font-semibold">{formatCOP(totalHoras)}</span>
              </p>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Tipo</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as TipoMovimientoEmpleado)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIPOS_MANUALES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_MOVIMIENTO_EMPLEADO[t].label} ({TIPO_MOVIMIENTO_EMPLEADO[t].aFavor ? 'se le paga' : 'se le descuenta'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Monto</Label>
                <InputDinero value={monto} onChange={setMonto} />
              </div>
            </div>
          )}
          <div className="space-y-1">
            <Label>{modo === 'hora_extra' ? 'Detalle (opcional)' : 'Concepto'}</Label>
            <Input
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder={modo === 'hora_extra' ? 'Instalación sábado' : 'Describe el movimiento'}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={!valido || pendiente}>
              {pendiente && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Registrar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
