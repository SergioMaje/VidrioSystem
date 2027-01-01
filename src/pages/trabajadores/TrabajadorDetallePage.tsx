import { useState } from 'react'
import { BotonVolver } from '@/components/layout/BotonVolver'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, HandCoins, Lock, Pencil, Plus, Printer, RotateCcw, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { TrabajadorFormDialog } from './TrabajadorFormDialog'
import { DatosPersonalesCard } from './DatosPersonalesCard'
import { MovimientoEmpleadoDialog } from './MovimientoEmpleadoDialog'
import { LiquidarQuincenaDialog } from './LiquidarQuincenaDialog'
import { MotivoDialog } from './MotivoDialog'
import { PrestamoDialog } from './PrestamoDialog'
import { ReprogramarPrestamoDialog } from './ReprogramarPrestamoDialog'
import { AsistenciaQuincenaCard } from './AsistenciaQuincenaCard'
import { useConfiguracionEmpresa, useLogoEmpresaDataUri } from '@/hooks/useConfiguracionEmpresa'
import { imprimirLiquidacion } from '@/lib/imprimirLiquidacion'
import {
  useAnularMovimientoEmpleado,
  useEmpleado,
  useLiquidaciones,
  useMovimientosQuincena,
  useReabrirQuincena,
} from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import {
  TIPO_MOVIMIENTO_EMPLEADO,
  etiquetaQuincena,
  quincenaActual,
  quincenaAnterior,
  quincenaDe,
  quincenaSiguiente,
  totalesQuincena,
} from '@/lib/quincenas'
import { cn, formatCOP, formatFecha, mensajeError } from '@/lib/utils'
import type { EmpleadoMovimiento, FormaPagoLiquidacion } from '@/types/database'

const FORMA_PAGO_CORTA: Record<FormaPagoLiquidacion, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  por_fuera: 'Por fuera',
}

/**
 * La libreta de un trabajador, quincena por quincena: lo que se le debe, lo
 * que debe, el neto y la liquidación.
 */
export function TrabajadorDetallePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const actual = quincenaActual()
  const quincena = params.get('q') ? quincenaDe(params.get('q')!) : actual
  const irA = (q: string) => setParams(q === actual ? {} : { q }, { replace: true })

  const { data: empleado, isLoading } = useEmpleado(id)
  const { data: movimientos, isLoading: cargandoMovs } = useMovimientosQuincena(quincena, id)
  const { data: liquidaciones } = useLiquidaciones({ empleadoId: id })

  const [editar, setEditar] = useState(false)
  const [movimiento, setMovimiento] = useState<'hora_extra' | 'otro' | null>(null)
  const [liquidarOpen, setLiquidarOpen] = useState(false)
  const [anular, setAnular] = useState<EmpleadoMovimiento | null>(null)
  const [reabrirOpen, setReabrirOpen] = useState(false)
  const [reprogramar, setReprogramar] = useState<EmpleadoMovimiento | null>(null)
  const [prestamoOpen, setPrestamoOpen] = useState(false)
  const { data: empresaConfig } = useConfiguracionEmpresa()
  const { data: logo } = useLogoEmpresaDataUri()

  const anularMov = useAnularMovimientoEmpleado()
  const reabrir = useReabrirQuincena()

  if (isLoading) return <LoadingSpinner className="py-12" />
  if (!empleado) return <EmptyState title="Trabajador no encontrado" />

  const liquidacion = (liquidaciones ?? []).find((l) => l.quincena === quincena)
  const totales = totalesQuincena(movimientos ?? [])
  const esFutura = quincena > actual
  // Donde cae la primera cuota de un préstamo nuevo: la primera quincena sin liquidar desde hoy.
  let primeraAbierta = actual
  while ((liquidaciones ?? []).some((l) => l.quincena === primeraAbierta)) primeraAbierta = quincenaSiguiente(primeraAbierta)

  const onAnular = async (motivo: string) => {
    if (!anular) return
    try {
      await anularMov.mutateAsync({ id: anular.id, motivo })
      toast({ title: 'Movimiento anulado', variant: 'success' })
      setAnular(null)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al anular'), variant: 'destructive' })
    }
  }

  const onReabrir = async (motivo: string) => {
    if (!liquidacion) return
    try {
      await reabrir.mutateAsync({ liquidacionId: liquidacion.id, motivo })
      toast({ title: 'Quincena reabierta', variant: 'success' })
      setReabrirOpen(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al reabrir'), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4">
      <BotonVolver onClick={() => navigate('/trabajadores')} titulo="Volver a trabajadores" />

      <Card>
        <CardContent className="flex flex-wrap items-start justify-between gap-3 pt-6">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold">{empleado.nombre}</h2>
              {!empleado.activo && <Badge variant="secondary">Retirado</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">
              {[empleado.cargo, empleado.documento && `CC ${empleado.documento}`, empleado.telefono].filter(Boolean).join(' · ') || 'Sin datos'}
            </p>
            <p className="mt-1 text-sm">
              Salario quincenal: <span className="font-mono">{empleado.salario_quincenal != null ? formatCOP(empleado.salario_quincenal) : '—'}</span>
              {' · '}Hora extra: <span className="font-mono">{empleado.tarifa_hora_extra != null ? formatCOP(empleado.tarifa_hora_extra) : '—'}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {empleado.horario_propio ? 'Horario propio' : 'Horario de la empresa'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditar(true)}>
            <Pencil className="mr-2 h-4 w-4" />
            Editar
          </Button>
        </CardContent>
      </Card>

      <DatosPersonalesCard empleado={empleado} onEditar={() => setEditar(true)} />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => irA(quincenaAnterior(quincena))} title="Quincena anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <CardTitle className="min-w-44 text-center text-base">
              {etiquetaQuincena(quincena)}
            </CardTitle>
            <Button variant="ghost" size="icon" onClick={() => irA(quincenaSiguiente(quincena))} title="Quincena siguiente">
              <ChevronRight className="h-4 w-4" />
            </Button>
            {quincena !== actual && (
              <Button variant="link" size="sm" onClick={() => irA(actual)}>Ir a la actual</Button>
            )}
            {liquidacion
              ? <Badge variant="secondary" className="ml-2"><Lock className="mr-1 h-3 w-3" />Liquidada</Badge>
              : esFutura && <Badge variant="outline" className="ml-2">Próxima</Badge>}
          </div>
          {liquidacion ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => imprimirLiquidacion(empleado, liquidacion, movimientos ?? [], { empresa: empresaConfig, logo })}
              >
                <Printer className="mr-2 h-4 w-4" />
                Imprimir comprobante
              </Button>
              <Button variant="outline" size="sm" onClick={() => setReabrirOpen(true)}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Reabrir quincena
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setPrestamoOpen(true)} title="La plata sale de la caja abierta">
                <HandCoins className="mr-2 h-4 w-4" />
                Préstamo o adelanto
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMovimiento('hora_extra')}>
                <Clock className="mr-2 h-4 w-4" />
                Horas extra
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMovimiento('otro')}>
                <Plus className="mr-2 h-4 w-4" />
                Otro movimiento
              </Button>
              <Button
                size="sm"
                onClick={() => setLiquidarOpen(true)}
                disabled={esFutura}
                title={esFutura ? 'Esta quincena aún no empieza' : undefined}
              >
                <Wallet className="mr-2 h-4 w-4" />
                Liquidar quincena
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4 p-0">
          {cargandoMovs ? (
            <LoadingSpinner className="py-8" />
          ) : (movimientos ?? []).length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Sin movimientos en esta quincena.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium text-muted-foreground">
                    <th className="hidden px-4 py-3 sm:table-cell">Fecha</th>
                    <th className="hidden px-4 py-3 sm:table-cell">Tipo</th>
                    <th className="px-4 py-3">Concepto</th>
                    <th className="px-4 py-3 text-right sm:hidden">Monto</th>
                    <th className="hidden px-4 py-3 text-right sm:table-cell">A favor</th>
                    <th className="hidden px-4 py-3 text-right sm:table-cell">En contra</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {(movimientos ?? []).map((m) => {
                    const tipo = TIPO_MOVIMIENTO_EMPLEADO[m.tipo]
                    const anulado = !!m.anulado_at
                    return (
                      <tr key={m.id} className={cn('border-b', anulado && 'text-muted-foreground line-through')}>
                        <td className="hidden whitespace-nowrap px-4 py-2 sm:table-cell">{formatFecha(m.created_at)}</td>
                        <td className="hidden px-4 py-2 sm:table-cell">
                          <Badge variant={tipo.aFavor ? 'secondary' : 'outline'}>{tipo.label}</Badge>
                        </td>
                        <td className="px-4 py-2">
                          {m.concepto}
                          {m.horas != null && m.tarifa != null && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({m.horas} h × {formatCOP(m.tarifa)})
                            </span>
                          )}
                          {/* En el celular la fecha y el tipo van aquí; sus columnas se esconden. */}
                          <p className="text-xs text-muted-foreground sm:hidden">{formatFecha(m.created_at)} · {tipo.label}</p>
                          {anulado && m.motivo_anulacion && (
                            <p className="text-xs no-underline">Anulado: {m.motivo_anulacion}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right align-top tabular-nums sm:hidden">
                          {tipo.aFavor ? '+' : '−'} {formatCOP(m.monto)}
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-2 text-right tabular-nums sm:table-cell">{tipo.aFavor ? formatCOP(m.monto) : ''}</td>
                        <td className="hidden whitespace-nowrap px-4 py-2 text-right tabular-nums sm:table-cell">{tipo.aFavor ? '' : formatCOP(m.monto)}</td>
                        <td className="px-1 py-2 text-right sm:px-4">
                          <div className="flex flex-col items-end sm:flex-row sm:justify-end">
                            {!anulado && !m.liquidacion_id && m.tipo === 'prestamo' && m.caja_movimiento_id && (
                              <Button variant="ghost" size="sm" onClick={() => setReprogramar(m)}>Reprogramar</Button>
                            )}
                            {!anulado && !m.liquidacion_id && m.tipo !== 'saldo_pendiente' && (
                              <Button variant="ghost" size="sm" onClick={() => setAnular(m)}>Anular</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <dl className="ml-auto grid max-w-xs gap-1 px-6 pb-6 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">A favor</dt>
              <dd className="font-mono">{formatCOP(totales.aFavor)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">En contra</dt>
              <dd className={totales.enContra === 0 ? 'font-mono text-gris-400' : 'font-mono'}>{totales.enContra > 0 && '− '}{formatCOP(totales.enContra)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1 font-semibold">
              <dt>{liquidacion ? (liquidacion.neto >= 0 ? 'Neto pagado' : 'Pasó a la siguiente') : 'Neto'}</dt>
              <dd className={cn('font-mono', totales.neto < 0 && 'text-destructive')}>{formatCOP(totales.neto)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <AsistenciaQuincenaCard empleado={empleado} quincena={quincena} liquidada={!!liquidacion} />

      {(liquidaciones ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Liquidaciones</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Quincena</th>
                  <th className="hidden px-4 py-3 text-right sm:table-cell">A favor</th>
                  <th className="hidden px-4 py-3 text-right sm:table-cell">En contra</th>
                  <th className="px-4 py-3 text-right">Neto</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Pago</th>
                </tr>
              </thead>
              <tbody>
                {(liquidaciones ?? []).map((l) => (
                  <tr
                    key={l.id}
                    className={cn('cursor-pointer border-b hover:bg-muted/30', l.quincena === quincena && 'bg-muted/40')}
                    onClick={() => irA(l.quincena)}
                  >
                    <td className="px-4 py-2">
                      {etiquetaQuincena(l.quincena)}
                      {l.neto > 0 && <p className="text-xs text-muted-foreground sm:hidden">{FORMA_PAGO_CORTA[l.forma_pago]}</p>}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2 text-right tabular-nums sm:table-cell">{formatCOP(l.total_a_favor)}</td>
                    <td className="hidden whitespace-nowrap px-4 py-2 text-right tabular-nums sm:table-cell">{formatCOP(l.total_en_contra)}</td>
                    <td className={cn('whitespace-nowrap px-4 py-2 text-right align-top font-semibold tabular-nums sm:align-middle', l.neto < 0 && 'text-destructive')}>
                      {formatCOP(l.neto)}
                    </td>
                    <td className="hidden px-4 py-2 text-muted-foreground sm:table-cell">{l.neto > 0 ? FORMA_PAGO_CORTA[l.forma_pago] : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <TrabajadorFormDialog open={editar} onOpenChange={setEditar} empleado={empleado} />
      {movimiento && (
        <MovimientoEmpleadoDialog
          open
          onOpenChange={(o) => !o && setMovimiento(null)}
          empleado={empleado}
          quincena={quincena}
          modo={movimiento}
        />
      )}
      <LiquidarQuincenaDialog
        open={liquidarOpen}
        onOpenChange={setLiquidarOpen}
        empleado={empleado}
        quincena={quincena}
        totales={totales}
      />
      <PrestamoDialog
        open={prestamoOpen}
        onOpenChange={setPrestamoOpen}
        empleado={empleado}
        primeraQuincena={primeraAbierta}
      />
      {reprogramar && (
        <ReprogramarPrestamoDialog
          onClose={() => setReprogramar(null)}
          empleado={empleado}
          movimiento={reprogramar}
          primeraQuincena={primeraAbierta}
        />
      )}
      <MotivoDialog
        open={!!anular}
        onOpenChange={(o) => !o && setAnular(null)}
        title="Anular movimiento"
        description={
          !anular ? ''
            : anular.caja_movimiento_id
              ? 'Se anula el préstamo completo: todas sus cuotas y el gasto en caja (el dinero vuelve al cajón). Solo se puede si el turno en que se prestó sigue abierto.'
              : `${TIPO_MOVIMIENTO_EMPLEADO[anular.tipo].label} por ${formatCOP(anular.monto)}. Queda tachado con su motivo.`
        }
        confirmLabel="Anular"
        loading={anularMov.isPending}
        onConfirm={onAnular}
      />
      <MotivoDialog
        open={reabrirOpen}
        onOpenChange={setReabrirOpen}
        title="Reabrir quincena"
        description={
          liquidacion?.caja_movimiento_id
            ? 'Los movimientos vuelven a quedar abiertos, se anulan el salario y el saldo trasladado, y el pago de nómina en caja se anula (requiere que su turno siga abierto).'
            : 'Los movimientos vuelven a quedar abiertos. El salario de la liquidación y el saldo que pasó a la quincena siguiente se anulan.'
        }
        confirmLabel="Reabrir"
        loading={reabrir.isPending}
        onConfirm={onReabrir}
      />
    </div>
  )
}
