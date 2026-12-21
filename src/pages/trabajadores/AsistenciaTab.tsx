import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CampoFecha } from '@/components/shared/CampoFecha'
import { CampoHora } from '@/components/shared/CampoHora'
import { EmptyState } from '@/components/shared/EmptyState'
import { FranjaCifras } from '@/components/shared/FranjaCifras'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { PasarHorasExtraDialog } from './PasarHorasExtraDialog'
import { useEmpleados } from '@/hooks/useTrabajadores'
import { useAsistenciasDia, useFestivo, useGuardarAsistencia, useHorarios, useMarcarFestivo } from '@/hooks/useAsistencia'
import { useToast } from '@/hooks/useToast'
import { useConfiguracionEmpresa } from '@/hooks/useConfiguracionEmpresa'
import {
  DIAS_SEMANA,
  ESTADO_ASISTENCIA,
  ESTADOS_ASISTENCIA,
  aHHMM,
  calcularAsistencia,
  diaSemana,
  estadoConHoras,
  etiquetaTurno,
  extrasPasadas,
  formatHoras,
  formatMinutosTarde,
  turnoDe,
  turnoDeAsistencia,
  type AsistenciaConMovimiento,
  type Turno,
} from '@/lib/asistencia'
import { cn, formatFecha, hoyBogota, mensajeError, sumarDias } from '@/lib/utils'
import type { Empleado, EstadoAsistencia } from '@/types/database'

/** El Select no acepta value="": este valor es «sin anotar». */
const SIN_ANOTAR = 'sin-anotar'

const consultaMovil = '(max-width: 767px)'
function useEsMovil() {
  return useSyncExternalStore(
    (avisar) => {
      const mq = window.matchMedia(consultaMovil)
      mq.addEventListener('change', avisar)
      return () => mq.removeEventListener('change', avisar)
    },
    () => window.matchMedia(consultaMovil).matches,
  )
}

/**
 * Planilla de asistencia de un día: una fila por trabajador activo con su
 * estado, la llegada y la salida de cada jornada (mañana y tarde) y observaciones. Se guarda al salir de cada campo.
 * La llegada tarde y las horas extra se calculan contra el horario; las extras
 * se pasan a la libreta cuando el admin las confirma.
 */
export function AsistenciaTab() {
  const [params, setParams] = useSearchParams()
  const hoy = hoyBogota()
  const fecha = params.get('dia') ?? hoy
  const irA = (dia: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (dia === hoy) n.delete('dia')
      else n.set('dia', dia)
      return n
    }, { replace: true })

  const { toast } = useToast()
  const esMovil = useEsMovil()
  const { data: empleados, isLoading } = useEmpleados()
  const { data: horarios } = useHorarios()
  const { data: asistencias } = useAsistenciasDia(fecha)
  const { data: festivo } = useFestivo(fecha)
  const { data: config } = useConfiguracionEmpresa()
  const almuerzoPagado = !!config?.almuerzo_pagado_no_laboral
  const marcarFestivo = useMarcarFestivo()
  const [pasar, setPasar] = useState<{ asistencia: AsistenciaConMovimiento; empleado: Empleado } | null>(null)

  const filas = useMemo(() => {
    const porEmpleado = new Map((asistencias ?? []).map((a) => [a.empleado_id, a]))
    return (empleados ?? [])
      // Un retirado sigue apareciendo en los días que ya tiene anotados.
      .filter((e) => e.activo || porEmpleado.has(e.id))
      .map((e) => {
        const registro = porEmpleado.get(e.id) ?? null
        // Lo anotado conserva el turno y la opción del almuerzo con que se calculó.
        const turno = registro ? turnoDeAsistencia(registro) : turnoDe(horarios ?? [], e, fecha, !!festivo)
        return { empleado: e, registro, turno, almuerzoPagado: registro ? registro.almuerzo_pagado : almuerzoPagado }
      })
  }, [empleados, asistencias, horarios, festivo, fecha, almuerzoPagado])

  const resumen = useMemo(() => {
    const anotadas = asistencias ?? []
    return {
      asistieron: anotadas.filter((a) => a.estado === 'asistio').length,
      tarde: anotadas.filter((a) => a.minutos_tarde > 0).length,
      porPasar: anotadas.filter((a) => Number(a.horas_extra) > 0 && !extrasPasadas(a)).reduce((s, a) => s + Number(a.horas_extra), 0),
    }
  }, [asistencias])

  const sinHorario = !!horarios && !horarios.some((h) => h.empleado_id === null)
  const nombreDia = DIAS_SEMANA[diaSemana(fecha) - 1].nombre
  const diaLaboralEmpresa = !festivo && !!horarios?.some((h) => h.empleado_id === null && h.dia_semana === diaSemana(fecha))

  const onFestivo = async (valor: boolean) => {
    try {
      await marcarFestivo.mutateAsync({ fecha, festivo: valor })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo marcar el festivo'), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => irA(sumarDias(fecha, -1))} title="Día anterior" aria-label="Día anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <CampoFecha valor={fecha} onCambio={irA} max={hoy} etiqueta="Día de la planilla" className="w-40" />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => irA(sumarDias(fecha, 1))}
              disabled={fecha >= hoy}
              title="Día siguiente"
              aria-label="Día siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {fecha !== hoy && <Button variant="link" size="sm" onClick={() => irA(hoy)}>Hoy</Button>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-gris-500">
              {nombreDia} {formatFecha(fecha)}
              {!diaLaboralEmpresa && <span className="text-apple-naranja-texto"> · no laboral: todo cuenta como extra</span>}
            </span>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!!festivo}
                disabled={marcarFestivo.isPending}
                onChange={(e) => onFestivo(e.target.checked)}
              />
              Festivo
            </label>
          </div>
        </CardContent>
      </Card>

      {sinHorario && (
        <p className="rounded-[10px] bg-apple-naranja/10 px-4 py-3 text-sm text-apple-naranja-texto">
          La vidriería aún no tiene horario: sin él no se calculan las llegadas tarde y todo cuenta como extra. Guárdalo
          en Configuración → Horario de trabajo.
        </p>
      )}

      <FranjaCifras
        cifras={[
          { titulo: 'Asistieron', valor: `${resumen.asistieron} de ${filas.length}` },
          { titulo: 'Llegadas tarde', valor: resumen.tarde, tono: resumen.tarde > 0 ? 'naranja' : undefined },
          { titulo: 'Horas extra por pasar', valor: formatHoras(resumen.porPasar) },
        ]}
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filas.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="No hay trabajadores"
              description="Agrega a tus trabajadores en la pestaña Libreta para llevar su asistencia"
            />
          ) : esMovil ? (
            <ul className="divide-y divide-gris-900/[0.06]">
              {filas.map((f) => (
                <FilaAsistencia key={f.empleado.id} {...f} fecha={fecha} movil onPasar={(a) => setPasar({ asistencia: a, empleado: f.empleado })} />
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-campos-flechas>
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-3">Trabajador</th>
                    <th className="px-2 py-3">Estado</th>
                    <th className="px-2 py-3 text-center">Mañana</th>
                    <th className="px-2 py-3 text-center">Tarde</th>
                    <th className="px-2 py-3 text-right">Retraso</th>
                    <th className="px-2 py-3 text-right">Extra</th>
                    <th className="px-4 py-3">Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <FilaAsistencia key={f.empleado.id} {...f} fecha={fecha} onPasar={(a) => setPasar({ asistencia: a, empleado: f.empleado })} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PasarHorasExtraDialog
        asistencia={pasar?.asistencia ?? null}
        empleado={pasar?.empleado ?? null}
        onOpenChange={(o) => !o && setPasar(null)}
      />
    </div>
  )
}

interface FilaProps {
  empleado: Empleado
  registro: AsistenciaConMovimiento | null
  turno: Turno | null
  almuerzoPagado: boolean
  fecha: string
  movil?: boolean
  onPasar: (a: AsistenciaConMovimiento) => void
}

interface Valores {
  estado: EstadoAsistencia | null
  llegada: string
  salida: string
  llegada_2: string
  salida_2: string
  observaciones: string
}

const valoresDe = (r: AsistenciaConMovimiento | null): Valores => ({
  estado: r?.estado ?? null,
  llegada: aHHMM(r?.llegada),
  salida: aHHMM(r?.salida),
  llegada_2: aHHMM(r?.llegada_2),
  salida_2: aHHMM(r?.salida_2),
  observaciones: r?.observaciones ?? '',
})

/** Un trabajador en la planilla: fila de tabla en escritorio, tarjeta en el celular. */
function FilaAsistencia({ empleado, registro, turno, almuerzoPagado, fecha, movil, onPasar }: FilaProps) {
  const navigate = useNavigate()
  const guardar = useGuardarAsistencia()
  const { toast } = useToast()
  const [v, setV] = useState<Valores>(() => valoresDe(registro))
  // Lo último guardado, para volver a ello si un guardado falla (el registro
  // del cierre puede ser de antes del guardado anterior).
  const ultimo = useRef(registro)
  ultimo.current = registro

  // Lo guardado manda: al cambiar de día o al volver la respuesta.
  // Solo cuando cambia este registro: si se recarga la planilla por otra fila,
  // lo que se está escribiendo aquí no se pierde.
  useEffect(() => {
    setV(valoresDe(registro))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registro?.id, registro?.updated_at, fecha])

  const pasadas = !!registro && extrasPasadas(registro)
  const calc = calcularAsistencia(
    { estado: v.estado, llegada: v.llegada || null, salida: v.salida || null, llegada_2: v.llegada_2 || null, salida_2: v.salida_2 || null },
    turno,
    almuerzoPagado,
  )

  const guardarValores = async (nuevo: Valores) => {
    setV(nuevo)
    try {
      await guardar.mutateAsync({
        empleadoId: empleado.id,
        fecha,
        estado: nuevo.estado,
        llegada: estadoConHoras(nuevo.estado) ? nuevo.llegada || null : null,
        salida: estadoConHoras(nuevo.estado) ? nuevo.salida || null : null,
        llegada2: estadoConHoras(nuevo.estado) ? nuevo.llegada_2 || null : null,
        salida2: estadoConHoras(nuevo.estado) ? nuevo.salida_2 || null : null,
        observaciones: nuevo.observaciones.trim() || null,
      })
    } catch (err) {
      setV(valoresDe(ultimo.current))
      toast({ title: mensajeError(err, 'No se pudo guardar la asistencia'), variant: 'destructive' })
    }
  }

  const onEstado = (valor: string) => {
    const estado = valor === SIN_ANOTAR ? null : (valor as EstadoAsistencia)
    if (estado === v.estado) return
    const conHoras = estadoConHoras(estado)
    guardarValores({
      ...v,
      estado,
      // «Asistió» sin hora: se asume que llegó a la hora del turno (se puede corregir).
      llegada: conHoras ? (v.llegada || (estado === 'asistio' && turno ? aHHMM(turno.entrada) : '')) : '',
      salida: conHoras ? v.salida : '',
      llegada_2: conHoras ? v.llegada_2 : '',
      salida_2: conHoras ? v.salida_2 : '',
      observaciones: estado ? v.observaciones : '',
    })
  }

  const onHora = (campo: 'llegada' | 'salida' | 'llegada_2' | 'salida_2') => (hora: string) => {
    const nuevo = { ...v, [campo]: hora }
    // Escribir la llegada marca «Asistió».
    if (!nuevo.estado && hora) nuevo.estado = 'asistio'
    // Lo que falta antes: se espera sin guardar a que se complete.
    const falta =
      nuevo.salida && !nuevo.llegada ? 'Anota primero la hora de llegada'
        : nuevo.llegada_2 && !nuevo.salida ? 'Anota primero la salida de la primera jornada'
          : nuevo.salida_2 && !nuevo.llegada_2 ? 'Anota primero la llegada de la segunda jornada'
            : null
    if (hora && falta) {
      setV(nuevo)
      toast({ title: falta, variant: 'destructive' })
      return
    }
    guardarValores(nuevo)
  }

  const onObservaciones = () => {
    if ((registro?.observaciones ?? '') === v.observaciones.trim()) return
    guardarValores(v)
  }

  const conHoras = estadoConHoras(v.estado)
  const bloqueo = pasadas ? 'Sus horas extra ya están en la libreta: anula ese movimiento para cambiar las horas' : undefined

  const estado = (
    <Select value={v.estado ?? SIN_ANOTAR} onValueChange={onEstado} disabled={pasadas}>
      <SelectTrigger aria-label={`Estado de ${empleado.nombre}`} title={bloqueo} className={cn('h-9 w-40 rounded-[10px] border-transparent bg-gris-900/[0.045]', !v.estado && 'text-gris-400')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SIN_ANOTAR}><span className="text-gris-400">Sin anotar</span></SelectItem>
        {ESTADOS_ASISTENCIA.map((e) => (
          <SelectItem key={e} value={e}>
            <span className="flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', ESTADO_ASISTENCIA[e].punto)} />
              {ESTADO_ASISTENCIA[e].label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  const sinHoras = pasadas || (!!v.estado && !conHoras)
  const jornada = (n: 1 | 2) => {
    const [cLlegada, cSalida] = n === 1 ? (['llegada', 'salida'] as const) : (['llegada_2', 'salida_2'] as const)
    const de = n === 1 ? `de ${empleado.nombre}` : `de la segunda jornada de ${empleado.nombre}`
    return (
      <div className="flex items-center justify-center gap-1.5">
        <CampoHora valor={v[cLlegada]} onCambio={onHora(cLlegada)} etiqueta={`Llegada ${de}`} disabled={sinHoras} tarde={n === 2} />
        <span className="text-gris-400">a</span>
        <CampoHora valor={v[cSalida]} onCambio={onHora(cSalida)} etiqueta={`Salida ${de}`} disabled={sinHoras} tarde={n === 2} />
      </div>
    )
  }

  const tarde = calc.minutosTarde > 0
    ? <span className="whitespace-nowrap text-apple-naranja-texto">{formatMinutosTarde(calc.minutosTarde)}</span>
    : <span className="text-gris-300">0</span>

  const extra = pasadas ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-gris-600" title="Ya está en la libreta">
      <span className="h-2 w-2 rounded-full bg-apple-verde" />
      {formatHoras(Number(registro!.horas_extra))} en libreta
    </span>
  ) : calc.horasExtra > 0 ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="tabular-nums">{formatHoras(calc.horasExtra)}</span>
      {registro && Number(registro.horas_extra) > 0 && (
        <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => onPasar(registro)} disabled={guardar.isPending}>
          Pasar
        </Button>
      )}
    </span>
  ) : <span className="text-gris-300">0</span>

  const observaciones = (
    <Input
      aria-label={`Observaciones de ${empleado.nombre}`}
      value={v.observaciones}
      maxLength={300}
      disabled={!v.estado}
      placeholder={v.estado ? 'Observaciones' : 'Anota primero el estado'}
      onChange={(e) => setV({ ...v, observaciones: e.target.value })}
      onBlur={onObservaciones}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      className="h-9 min-w-40"
    />
  )

  const nombre = (
    <button
      type="button"
      tabIndex={-1}
      className="text-left font-medium hover:underline"
      onClick={() => navigate(`/trabajadores/${empleado.id}`)}
      title="Ver la ficha del trabajador"
    >
      {empleado.nombre}
    </button>
  )
  const turnoTexto = <span className={cn('text-xs', turno ? 'text-gris-400' : 'text-apple-naranja-texto')}>{etiquetaTurno(turno)}</span>

  if (movil) {
    return (
      <li className={cn('space-y-2 px-4 py-3', !v.estado && 'bg-gris-900/[0.02]')} data-campos-flechas>
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate">{nombre}</div>
            {turnoTexto}
          </div>
          <div className="text-right text-[13px]">{conHoras && v.estado === 'asistio' && <>{tarde}</>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {estado}
        </div>
        {conHoras && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-16 text-xs text-gris-500">Mañana</span>
              {jornada(1)}
            </div>
            <div className="flex items-center gap-2">
              <span className="w-16 text-xs text-gris-500">Tarde</span>
              {jornada(2)}
            </div>
          </div>
        )}
        {v.estado === 'asistio' && (calc.horasExtra > 0 || pasadas) && <div className="text-sm">Extra: {extra}</div>}
        {v.estado && observaciones}
      </li>
    )
  }

  return (
    <tr className={cn('border-b align-middle', !v.estado && 'bg-gris-900/[0.02]')}>
      <td className="px-4 py-2">
        <div className={cn(!v.estado && 'text-gris-500')}>{nombre}</div>
        {turnoTexto}
      </td>
      <td className="px-2 py-2">{estado}</td>
      <td className="px-2 py-2 text-center">{jornada(1)}</td>
      <td className="px-2 py-2 text-center">{jornada(2)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{tarde}</td>
      <td className="px-2 py-2 text-right">{extra}</td>
      <td className="px-4 py-2">{observaciones}</td>
    </tr>
  )
}
