import { useEffect, useState } from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EditorHorario } from '@/components/shared/EditorHorario'
import { useGuardarHorario, useHorarios } from '@/hooks/useAsistencia'
import { useConfiguracionEmpresa, useGuardarAlmuerzoNoLaboral, useGuardarMinutosRecordatorio } from '@/hooks/useConfiguracionEmpresa'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { diasDe, errorSemana, semanaDe, type SemanaEditable } from '@/lib/horario'
import { mensajeError } from '@/lib/utils'

/**
 * Horario de trabajo de la vidriería: qué días se trabaja y en qué turno. Con
 * él la planilla de asistencia calcula las llegadas tarde y las horas extra.
 * Un trabajador puede tener uno propio en su ficha.
 */
export function HorarioTrabajoCard() {
  const { data: horarios, isLoading } = useHorarios()
  const guardar = useGuardarHorario()
  const { data: config } = useConfiguracionEmpresa()
  const guardarMinutos = useGuardarMinutosRecordatorio()
  const guardarAlmuerzo = useGuardarAlmuerzoNoLaboral()
  const { toast } = useToast()
  const [semana, setSemana] = useState<SemanaEditable | null>(null)
  const [cambiado, setCambiado] = useState(false)

  useEffect(() => {
    if (horarios && !cambiado) setSemana(semanaDe(horarios.filter((h) => h.empleado_id === null)))
  }, [horarios, cambiado])

  const sinGuardar = !!horarios && !horarios.some((h) => h.empleado_id === null)
  const error = semana ? errorSemana(semana) : null

  const onMinutos = async (valor: string) => {
    if (!config) return
    try {
      await guardarMinutos.mutateAsync({ id: config.id, minutos: Number(valor) })
      toast({ title: 'Recordatorio guardado', variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo guardar el recordatorio'), variant: 'destructive' })
    }
  }

  const onAlmuerzo = async (valor: string) => {
    if (!config) return
    try {
      await guardarAlmuerzo.mutateAsync({ id: config.id, pagado: valor === 'pagado' })
      toast({ title: 'Ajuste guardado', variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo guardar el ajuste'), variant: 'destructive' })
    }
  }

  const onGuardar = async () => {
    if (!semana || error) return
    try {
      await guardar.mutateAsync({ empleadoId: null, dias: diasDe(semana) })
      setCambiado(false)
      toast({ title: 'Horario guardado', variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo guardar el horario'), variant: 'destructive' })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-4 w-4 text-muted-foreground" />
          Horario de trabajo
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Los días y el turno de los trabajadores. Un día puede tener dos jornadas, por ejemplo la mañana y la tarde.
          Llegar después de la entrada de cada jornada cuenta como tarde y lo que pase de la última salida, como horas
          extra. Lo trabajado en un día sin marcar, o en un festivo, es todo extra.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading || !semana ? (
          <LoadingSpinner className="py-6" />
        ) : (
          <>
            {sinGuardar && !cambiado && (
              <p className="text-sm text-apple-naranja-texto">Aún no hay horario guardado: este es una propuesta.</p>
            )}
            <EditorHorario semana={semana} onCambio={(s) => { setSemana(s); setCambiado(true) }} />
            <div className="flex flex-wrap items-center justify-end gap-3">
              {error && <p className="text-sm text-apple-rojo-texto">{error}</p>}
              <Button onClick={onGuardar} disabled={!!error || guardar.isPending || (!cambiado && !sinGuardar)}>
                {guardar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar horario
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Label htmlFor="minutos-recordatorio" className="text-sm font-normal">Recordar el fin de la jornada</Label>
              <Select
                value={String(config?.minutos_recordatorio_asistencia ?? 30)}
                onValueChange={onMinutos}
                disabled={!config || guardarMinutos.isPending}
              >
                <SelectTrigger id="minutos-recordatorio" className="h-9 w-44 rounded-[10px] border-transparent bg-gris-900/[0.045]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[15, 30, 45, 60].map((m) => (
                    <SelectItem key={m} value={String(m)}>{m === 60 ? '1 hora antes' : `${m} minutos antes`}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="w-full text-xs text-muted-foreground">
                Antes de la salida del horario, la app te recuerda anotar las salidas y las horas extra del día.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Label htmlFor="almuerzo-no-laboral" className="text-sm font-normal">En días no laborales, el almuerzo</Label>
              <Select
                value={config?.almuerzo_pagado_no_laboral ? 'pagado' : 'no-pagado'}
                onValueChange={onAlmuerzo}
                disabled={!config || guardarAlmuerzo.isPending}
              >
                <SelectTrigger id="almuerzo-no-laboral" className="h-9 w-44 rounded-[10px] border-transparent bg-gris-900/[0.045]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no-pagado">No se paga</SelectItem>
                  <SelectItem value="pagado">Se paga</SelectItem>
                </SelectContent>
              </Select>
              <p className="w-full text-xs text-muted-foreground">
                En un domingo o festivo todo lo trabajado es extra. Si se anotan dos jornadas, «Se paga» cuenta también el
                rato entre la salida y el regreso. Una jornada de corrido cuenta completa. Cambiarlo no altera los días ya
                anotados.
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
