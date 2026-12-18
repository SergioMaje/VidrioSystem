import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PasarHorasExtraDialog } from './PasarHorasExtraDialog'
import { useAsistenciasQuincena, usePasarPendientes } from '@/hooks/useAsistencia'
import { useToast } from '@/hooks/useToast'
import {
  DIAS_SEMANA,
  ESTADO_ASISTENCIA,
  diaSemana,
  etiquetaTurno,
  extrasPasadas,
  formatHoras,
  formatMinutosTarde,
  horaCorta,
  totalesAsistencia,
  type AsistenciaConMovimiento,
} from '@/lib/asistencia'
import { cn, formatFecha, mensajeError } from '@/lib/utils'
import type { Empleado } from '@/types/database'

/**
 * La asistencia del trabajador en la quincena que se ve en la libreta: cada
 * día anotado, los totales y las horas extra por pasar.
 */
export function AsistenciaQuincenaCard({
  empleado,
  quincena,
  liquidada,
}: {
  empleado: Empleado
  quincena: string
  liquidada: boolean
}) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { data: dias, isLoading } = useAsistenciasQuincena(quincena, empleado.id)
  const pasarPendientes = usePasarPendientes()
  const [pasar, setPasar] = useState<AsistenciaConMovimiento | null>(null)

  const t = totalesAsistencia(dias ?? [])

  const onPasarPendientes = async () => {
    try {
      const n = await pasarPendientes.mutateAsync({ empleadoId: empleado.id, quincena })
      toast({ title: n === 1 ? 'Se pasó 1 día a la libreta' : `Se pasaron ${n} días a la libreta`, variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudieron pasar las horas'), variant: 'destructive' })
    }
  }

  const cifras = [
    { titulo: 'Asistió', valor: `${t.asistio} ${t.asistio === 1 ? 'día' : 'días'}` },
    { titulo: 'Faltas', valor: t.falto, rojo: t.falto > 0 },
    { titulo: 'Permisos e incapacidades', valor: t.permiso + t.incapacidad },
    { titulo: 'Llegadas tarde', valor: t.llegadasTarde ? `${t.llegadasTarde} · ${formatMinutosTarde(t.minutosTarde)}` : 0, naranja: t.llegadasTarde > 0 },
    { titulo: 'Extras en libreta', valor: formatHoras(t.extrasPasadas) },
    { titulo: 'Extras por pasar', valor: formatHoras(t.extrasPendientes), naranja: t.extrasPendientes > 0 },
  ]

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-muted-foreground" />
            Asistencia de la quincena
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Se anota en Trabajadores → Asistencia.{' '}
            <button type="button" className="text-apple-azul hover:underline" onClick={() => navigate('/trabajadores?tab=asistencia')}>
              Ir a la planilla
            </button>
          </p>
        </div>
        {t.extrasPendientes > 0 && !liquidada && (
          <Button size="sm" variant="outline" onClick={onPasarPendientes} disabled={pasarPendientes.isPending}>
            {pasarPendientes.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Pasar pendientes a la libreta
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4 p-0">
        {isLoading ? (
          <LoadingSpinner className="py-8" />
        ) : (dias ?? []).length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">Sin días anotados en esta quincena.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 px-6 text-sm sm:grid-cols-3">
              {cifras.map((c) => (
                <div key={c.titulo}>
                  <dt className="text-xs text-gris-500">{c.titulo}</dt>
                  <dd className={cn('tabular-nums', c.rojo && 'text-apple-rojo-texto', c.naranja && 'text-apple-naranja-texto')}>{c.valor}</dd>
                </div>
              ))}
            </dl>
            <ul className="divide-y divide-gris-900/[0.06] border-t">
              {(dias ?? []).map((a) => {
                const pasadas = extrasPasadas(a)
                const extra = Number(a.horas_extra)
                return (
                  <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-6 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', ESTADO_ASISTENCIA[a.estado].punto)} />
                        <span className="font-medium">
                          {DIAS_SEMANA[diaSemana(a.fecha) - 1].corto} {formatFecha(a.fecha)}
                        </span>
                        <span className="text-gris-500">{ESTADO_ASISTENCIA[a.estado].label}</span>
                      </p>
                      <p className="pl-4 text-xs text-gris-500">
                        {a.llegada ? `${horaCorta(a.llegada)} a ${a.salida ? horaCorta(a.salida) : '—'}` : 'Sin horas'}
                        {' · turno '}{etiquetaTurno(a.turno_entrada, a.turno_salida).toLowerCase()}
                        {a.minutos_tarde > 0 && <span className="text-apple-naranja-texto"> · {formatMinutosTarde(a.minutos_tarde)} tarde</span>}
                      </p>
                      {a.observaciones && <p className="pl-4 text-xs text-gris-600">{a.observaciones}</p>}
                    </div>
                    {extra > 0 && (
                      <div className="flex items-center gap-2 pl-4 sm:pl-0">
                        {pasadas ? (
                          <span className="inline-flex items-center gap-1.5 text-gris-600">
                            <span className="h-2 w-2 rounded-full bg-apple-verde" />
                            {formatHoras(extra)} en libreta
                          </span>
                        ) : (
                          <>
                            <span className="tabular-nums text-apple-naranja-texto">{formatHoras(extra)} por pasar</span>
                            {!liquidada && (
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setPasar(a)}>Pasar</Button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </CardContent>
      <PasarHorasExtraDialog asistencia={pasar} empleado={pasar ? empleado : null} onOpenChange={(o) => !o && setPasar(null)} />
    </Card>
  )
}
