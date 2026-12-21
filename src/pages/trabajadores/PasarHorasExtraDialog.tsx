import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputDinero } from '@/components/shared/InputDinero'
import { usePasarHorasExtra } from '@/hooks/useAsistencia'
import { useToast } from '@/hooks/useToast'
import { etiquetaHorasAnotadas, etiquetaTurno, horaCorta, turnoDeAsistencia, type AsistenciaConMovimiento } from '@/lib/asistencia'
import { etiquetaQuincena, quincenaDe } from '@/lib/quincenas'
import { formatCOP, formatFecha, mensajeError } from '@/lib/utils'
import type { Empleado } from '@/types/database'

interface Props {
  asistencia: AsistenciaConMovimiento | null
  empleado: Pick<Empleado, 'nombre' | 'tarifa_hora_extra'> | null
  onOpenChange: (open: boolean) => void
}

/**
 * Confirma las horas extra de un día y las pasa a la libreta. Las horas vienen
 * calculadas y la tarifa es la del trabajador; ambas se pueden cambiar (un
 * domingo, por ejemplo, con la tarifa dominical).
 */
export function PasarHorasExtraDialog({ asistencia, empleado, onOpenChange }: Props) {
  const pasar = usePasarHorasExtra()
  const { toast } = useToast()
  const [horas, setHoras] = useState('')
  const [tarifa, setTarifa] = useState('')

  useEffect(() => {
    if (!asistencia || !empleado) return
    setHoras(String(Number(asistencia.horas_extra)).replace('.', ','))
    setTarifa(empleado.tarifa_hora_extra != null ? String(Math.round(empleado.tarifa_hora_extra)) : '')
  }, [asistencia, empleado])

  if (!asistencia || !empleado) return null

  const horasNum = Number(horas.replace(',', '.'))
  const tarifaNum = Number(tarifa)
  const total = horasNum > 0 && tarifaNum > 0 ? Math.round(horasNum * tarifaNum * 100) / 100 : 0
  const valido = horasNum > 0 && tarifaNum > 0
  const turno = turnoDeAsistencia(asistencia)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valido) return
    try {
      await pasar.mutateAsync({
        asistenciaId: asistencia.id,
        // Solo se mandan si cambian: así queda claro que se usó lo calculado.
        horas: horasNum === Number(asistencia.horas_extra) ? null : horasNum,
        tarifa: tarifaNum === empleado.tarifa_hora_extra ? null : tarifaNum,
      })
      toast({ title: 'Horas extra pasadas a la libreta', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudieron pasar las horas'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pasar horas extra</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {empleado.nombre} · {formatFecha(asistencia.fecha)} · quincena {etiquetaQuincena(quincenaDe(asistencia.fecha))}
          </p>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" data-campos-flechas>
          <p className="rounded-[10px] bg-gris-900/[0.04] px-3 py-2 text-sm text-gris-600">
            {turno
              ? <>Turno {etiquetaTurno(turno)}, salió a las {horaCorta(asistencia.salida_2 ?? asistencia.salida)}.</>
              : <>
                  Día no laboral: trabajó {etiquetaHorasAnotadas(asistencia)} y todo cuenta como extra
                  {asistencia.llegada_2 && (asistencia.almuerzo_pagado ? ', también el almuerzo' : ', sin el almuerzo')}.
                </>}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Horas</Label>
              <Input
                inputMode="decimal"
                value={horas}
                onChange={(e) => setHoras(e.target.value.replace(/[^\d.,]/g, ''))}
                autoFocus
                className="text-right tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label>Valor hora</Label>
              <InputDinero value={tarifa} onChange={setTarifa} />
            </div>
          </div>
          {!turno && (
            <p className="text-xs text-muted-foreground">Si es domingo o festivo, puedes poner aquí la tarifa dominical.</p>
          )}
          <p className="text-right text-sm">
            Total: <span className="font-semibold tabular-nums">{formatCOP(total)}</span>
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={!valido || pasar.isPending}>
              {pasar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Pasar a la libreta
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
