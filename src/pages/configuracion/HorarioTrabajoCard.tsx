import { useEffect, useState } from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EditorHorario } from '@/components/shared/EditorHorario'
import { useGuardarHorario, useHorarios } from '@/hooks/useAsistencia'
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
  const { toast } = useToast()
  const [semana, setSemana] = useState<SemanaEditable | null>(null)
  const [cambiado, setCambiado] = useState(false)

  useEffect(() => {
    if (horarios && !cambiado) setSemana(semanaDe(horarios.filter((h) => h.empleado_id === null)))
  }, [horarios, cambiado])

  const sinGuardar = !!horarios && !horarios.some((h) => h.empleado_id === null)
  const error = semana ? errorSemana(semana) : null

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
          Los días y el turno de los trabajadores. Llegar después de la entrada cuenta como tarde y lo que pase de la
          salida, como horas extra. Lo trabajado en un día sin marcar, o en un festivo, es todo extra.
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
          </>
        )}
      </CardContent>
    </Card>
  )
}
