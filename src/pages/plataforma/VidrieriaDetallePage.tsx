import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import {
  useActividadMensual,
  useAgregarNota,
  useAuditoria,
  useEmpresa,
  useEventosEmpresa,
  usePagosEmpresa,
  useUsoModulos,
  useUsuariosDeEmpresa,
} from '@/hooks/usePlataforma'
import { nombreRol } from '@/lib/roles'
import { cn, formatCOP, formatFecha, formatFechaHora, mensajeError, nombreCompleto } from '@/lib/utils'
import type { EmpresaResumen, EventoEmpresa, UsoModulo } from '@/types/database'
import { PagoDialog, PlanDialog, ReactivarDialog, SuspenderDialog } from './AccionesEmpresa'
import { Cifras, CobroEmpresa, Encabezado, Etiqueta, EstadoEmpresa, Iniciales, Seccion, Vacio } from './componentes'
import { boton, td, th } from './estilos'
import { haceCuanto } from './fechas'
import { GraficoEstudio } from './GraficoEstudio'
import { COLOR_TINTA, estadoCobro, nombreMotivo, nombrePlan, sinCodigo, textoCobro } from './negocio'
import { useSudo } from './useSudo'

const mesCorto = new Intl.DateTimeFormat('es-CO', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const ejes = { tick: { fontSize: 11, fill: '#a8a29e' }, axisLine: false, tickLine: false } as const
const tooltip = { contentStyle: { borderRadius: 6, borderColor: '#e7e5e4', fontSize: 12 } }

export function VidrieriaDetallePage() {
  const { id } = useParams<{ id: string }>()
  const { data: empresa, isLoading } = useEmpresa(id)

  if (isLoading) return <LoadingSpinner className="py-24" />
  if (!empresa) {
    return (
      <div className="space-y-6">
        <Volver />
        <Vacio>No existe esa vidriería. Puede que el enlace esté mal escrito.</Vacio>
      </div>
    )
  }
  return <Detalle empresa={empresa} />
}

function Volver() {
  return (
    <Link to="/plataforma/vidrierias" className="mb-3 inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-900">
      <ArrowLeft className="h-3.5 w-3.5" />
      Vidrierías
    </Link>
  )
}

type Dialogo = 'suspender' | 'reactivar' | 'plan' | 'pago' | null

function Detalle({ empresa }: { empresa: EmpresaResumen }) {
  const { verVidrieria } = useAuth()
  const { conSudo } = useSudo()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { data: usuarios } = useUsuariosDeEmpresa(empresa.id)
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const [entrando, setEntrando] = useState(false)
  const cobro = estadoCobro(empresa)

  const verDatos = async () => {
    setEntrando(true)
    try {
      const hecho = await conSudo(async () => {
        await verVidrieria(empresa.id)
        return true
      })
      if (hecho) navigate('/dashboard')
      else setEntrando(false)
    } catch (err) {
      toast({ title: 'No se pudo abrir la vidriería', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
      setEntrando(false)
    }
  }

  const abrir = (d: Dialogo) => () => setDialogo(d)
  const cerrar = (open: boolean) => !open && setDialogo(null)

  return (
    <div className="space-y-8">
      <Encabezado
        antes={<Volver />}
        titulo={
          <span className="flex items-center gap-3">
            <Iniciales nombre={empresa.nombre} className="h-10 w-10 text-sm" />
            {empresa.nombre}
          </span>
        }
        descripcion={
          <span className="flex flex-wrap items-center gap-2">
            <EstadoEmpresa empresa={empresa} />
            <span>Plan {nombrePlan(empresa.plan).toLowerCase()}</span>
            <span className="text-stone-300">·</span>
            <span>Cliente desde {formatFecha(empresa.created_at)}</span>
          </span>
        }
      >
        {empresa.activa ? (
          <button type="button" className={boton('peligro')} onClick={abrir('suspender')}>
            Suspender
          </button>
        ) : (
          <button type="button" className={boton('contorno')} onClick={abrir('reactivar')}>
            Reactivar
          </button>
        )}
        <button type="button" className={boton('tinta')} onClick={verDatos} disabled={entrando}>
          {entrando && <Loader2 className="h-4 w-4 animate-spin" />}
          Ver sus datos
        </button>
      </Encabezado>

      {!empresa.activa && (
        <Aviso tono="rojo">
          <p className="font-medium">
            Suspendida{empresa.suspendida_at ? ` el ${formatFechaHora(empresa.suspendida_at)}` : ''} · {nombreMotivo(empresa.suspension_motivo)}
          </p>
          {empresa.suspension_mensaje && <p className="mt-1 opacity-90">Sus usuarios ven: «{empresa.suspension_mensaje}»</p>}
        </Aviso>
      )}

      {cobro === 'vencido' && empresa.proximo_cobro && (
        <Aviso
          tono="ambar"
          accion={
            <button type="button" className={boton('contorno', true)} onClick={abrir('pago')}>
              Registrar pago
            </button>
          }
        >
          <span className="font-medium">Cobro vencido:</span> {textoCobro(empresa.proximo_cobro).toLowerCase()} (
          {formatFecha(empresa.proximo_cobro)}, {formatCOP(empresa.valor_plan)}).
        </Aviso>
      )}

      <Cifras
        items={[
          {
            etiqueta: 'Usuarios activos',
            valor: empresa.usuarios_activos,
            nota: `Último ingreso: ${haceCuanto(empresa.ultimo_ingreso).toLowerCase()}`,
          },
          { etiqueta: 'Clientes', valor: empresa.clientes },
          { etiqueta: 'Cotizaciones en total', valor: empresa.cotizaciones_total, nota: 'Desde que empezó' },
          {
            etiqueta: 'Te paga',
            valor: empresa.plan === 'prueba' || empresa.plan === 'gratis' ? '—' : formatCOP(empresa.valor_plan),
            nota:
              empresa.plan === 'prueba'
                ? 'En prueba'
                : empresa.plan === 'gratis'
                  ? 'Plan gratis'
                  : `${empresa.plan === 'anual' ? 'Al año' : 'Al mes'}${empresa.proximo_cobro ? ` · ${textoCobro(empresa.proximo_cobro).toLowerCase()}` : ''}`,
          },
        ]}
      />

      <UsoModulos empresaId={empresa.id} />

      <Tabs defaultValue="actividad">
        <TabsList className="h-auto w-full justify-start gap-5 rounded-none border-b border-stone-200 bg-transparent p-0">
          {[
            ['actividad', 'Actividad'],
            ['usuarios', `Usuarios (${usuarios?.length ?? '…'})`],
            ['cobro', 'Plan y pagos'],
            ['historial', 'Historial'],
            ['accesos', 'Accesos'],
          ].map(([valor, nombre]) => (
            <TabsTrigger
              key={valor}
              value={valor}
              className="-mb-px rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-0 text-stone-500 shadow-none data-[state=active]:border-stone-900 data-[state=active]:bg-transparent data-[state=active]:text-stone-900 data-[state=active]:shadow-none"
            >
              {nombre}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="actividad" className="mt-6">
          <Actividad empresaId={empresa.id} />
        </TabsContent>
        <TabsContent value="usuarios" className="mt-6">
          <UsuariosTabla empresaId={empresa.id} />
        </TabsContent>
        <TabsContent value="cobro" className="mt-6">
          <PlanYPagos empresa={empresa} onPlan={abrir('plan')} onPago={abrir('pago')} />
        </TabsContent>
        <TabsContent value="historial" className="mt-6">
          <Historial empresaId={empresa.id} />
        </TabsContent>
        <TabsContent value="accesos" className="mt-6">
          <Accesos empresaId={empresa.id} />
        </TabsContent>
      </Tabs>

      <SuspenderDialog empresa={empresa} open={dialogo === 'suspender'} onOpenChange={cerrar} />
      <ReactivarDialog empresa={empresa} open={dialogo === 'reactivar'} onOpenChange={cerrar} />
      <PlanDialog empresa={empresa} open={dialogo === 'plan'} onOpenChange={cerrar} />
      <PagoDialog empresa={empresa} open={dialogo === 'pago'} onOpenChange={cerrar} />
    </div>
  )
}

function Aviso({ tono, accion, children }: { tono: 'rojo' | 'ambar'; accion?: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 border-l-2 py-1 pl-4 text-sm sm:flex-row sm:items-center sm:justify-between',
        tono === 'rojo' ? 'border-red-600 text-red-900' : 'border-amber-500 text-amber-900'
      )}
    >
      <div>{children}</div>
      {accion}
    </div>
  )
}

// ── Uso por módulo ───────────────────────────────────────────────────────────

const MODULOS: Record<UsoModulo['modulo'], string> = {
  cotizaciones: 'Cotizaciones',
  ordenes: 'Órdenes de trabajo',
  caja: 'Movimientos de caja',
  inventario: 'Movimientos de inventario',
  clientes: 'Clientes nuevos',
}

function UsoModulos({ empresaId }: { empresaId: string }) {
  const { data } = useUsoModulos(empresaId)
  return (
    <Seccion titulo="Qué usan" descripcion="Registros creados en cada módulo en los últimos 30 días" sinRelleno>
      <div className="grid divide-y divide-stone-100 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {(data ?? (Object.keys(MODULOS) as UsoModulo['modulo'][]).map((m) => ({ modulo: m, registros: 0, ultimo: null }))).map((m) => (
          <div key={m.modulo} className="px-5 py-4">
            <p className="text-xs text-stone-500">{MODULOS[m.modulo]}</p>
            <p className={cn('mt-1 text-xl font-semibold tabular-nums', m.registros === 0 && 'text-stone-300')}>{m.registros}</p>
            <p className="mt-0.5 text-[11px] text-stone-400">{m.ultimo ? `Último: ${haceCuanto(m.ultimo).toLowerCase()}` : 'Sin uso'}</p>
          </div>
        ))}
      </div>
    </Seccion>
  )
}

// ── Actividad ────────────────────────────────────────────────────────────────

function Actividad({ empresaId }: { empresaId: string }) {
  const { data: mensual } = useActividadMensual(12, empresaId)
  const datosMensuales = useMemo(() => (mensual ?? []).map((d) => ({ ...d, etiqueta: mesCorto.format(new Date(d.mes)) })), [mensual])

  return (
    <div className="space-y-6">
      <GraficoEstudio empresaId={empresaId} />
      <Seccion titulo="Últimos 12 meses" descripcion="Valor vendido a sus clientes por mes">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={datosMensuales}>
            <CartesianGrid stroke="#f0efed" vertical={false} />
            <XAxis dataKey="etiqueta" {...ejes} interval="preserveStartEnd" minTickGap={8} />
            <YAxis
              {...ejes}
              orientation="right"
              width={48}
              tickFormatter={(v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v))}
            />
            <Tooltip {...tooltip} cursor={{ fill: '#f5f5f4' }} formatter={(v: number) => formatCOP(v)} />
            <Bar dataKey="valor_vendido" name="Vendido" fill={COLOR_TINTA} radius={[2, 2, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </Seccion>
    </div>
  )
}

// ── Usuarios ─────────────────────────────────────────────────────────────────

function UsuariosTabla({ empresaId }: { empresaId: string }) {
  const { data: usuarios, isLoading } = useUsuariosDeEmpresa(empresaId)
  return (
    <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      {isLoading ? (
        <LoadingSpinner className="py-12" />
      ) : (usuarios ?? []).length === 0 ? (
        <Vacio>Esta vidriería todavía no tiene usuarios.</Vacio>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-stone-200">
            <tr>
              <th className={th}>Usuario</th>
              <th className={th}>Rol</th>
              <th className={th}>Estado</th>
              <th className={th}>Último ingreso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {(usuarios ?? []).map((u) => (
              <tr key={u.id}>
                <td className={td}>
                  <p className="font-medium">{nombreCompleto(u)}</p>
                  <p className="text-xs text-stone-500">{u.email}</p>
                </td>
                <td className={td}>{nombreRol(u.rol)}</td>
                <td className={td}>
                  {!u.activo ? (
                    <Etiqueta>Desactivado</Etiqueta>
                  ) : u.debe_cambiar_password ? (
                    <Etiqueta tono="amber">Sin primer ingreso</Etiqueta>
                  ) : (
                    <Etiqueta tono="emerald">Activo</Etiqueta>
                  )}
                </td>
                <td className={cn(td, 'text-stone-500')} title={u.ultimo_ingreso ? formatFechaHora(u.ultimo_ingreso) : undefined}>
                  {haceCuanto(u.ultimo_ingreso)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ── Plan y pagos ─────────────────────────────────────────────────────────────

function PlanYPagos({ empresa, onPlan, onPago }: { empresa: EmpresaResumen; onPlan: () => void; onPago: () => void }) {
  const { data: pagos, isLoading } = usePagosEmpresa(empresa.id)
  const dePago = empresa.plan === 'mensual' || empresa.plan === 'anual'
  const total = (pagos ?? []).reduce((s, p) => s + p.valor, 0)

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Seccion
        titulo={`Plan ${nombrePlan(empresa.plan).toLowerCase()}`}
        accion={
          <button type="button" onClick={onPlan} className="text-xs text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline">
            Cambiar
          </button>
        }
      >
        <dl className="space-y-3 text-sm">
          {dePago && (
            <Fila etiqueta={empresa.plan === 'anual' ? 'Valor por año' : 'Valor por mes'}>
              <span className="font-medium tabular-nums">{formatCOP(empresa.valor_plan)}</span>
            </Fila>
          )}
          <Fila etiqueta={empresa.plan === 'prueba' ? 'Fin de la prueba' : 'Próximo cobro'}>
            <CobroEmpresa empresa={empresa} />
          </Fila>
          <Fila etiqueta="Pagado en total">
            <span className="font-medium tabular-nums">{formatCOP(total)}</span>
          </Fila>
        </dl>
        {dePago && (
          <button type="button" className={cn(boton('tinta'), 'mt-5 w-full')} onClick={onPago}>
            Registrar pago
          </button>
        )}
      </Seccion>

      <Seccion titulo="Pagos" className="lg:col-span-2" sinRelleno>
        {isLoading ? (
          <LoadingSpinner className="py-12" />
        ) : (pagos ?? []).length === 0 ? (
          <Vacio>Los pagos que registres aparecen aquí.</Vacio>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-stone-100">
              <tr>
                <th className={th}>Fecha</th>
                <th className={cn(th, 'text-right')}>Valor</th>
                <th className={th}>Medio</th>
                <th className={th}>Cubre hasta</th>
                <th className={th}>Registró</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(pagos ?? []).map((p) => (
                <tr key={p.id}>
                  <td className={cn(td, 'tabular-nums')}>{formatFecha(p.fecha)}</td>
                  <td className={cn(td, 'text-right font-medium tabular-nums')}>{formatCOP(p.valor)}</td>
                  <td className={td}>
                    {p.metodo}
                    {p.referencia && <span className="block text-xs text-stone-500">{p.referencia}</span>}
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{formatFecha(p.cubre_hasta)}</td>
                  <td className={cn(td, 'text-xs text-stone-500')}>{p.registrado_por_email ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Seccion>
    </div>
  )
}

function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-stone-500">{etiqueta}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

// ── Historial ────────────────────────────────────────────────────────────────

const COLOR_EVENTO: Record<EventoEmpresa['tipo'], string> = {
  suspendida: 'bg-red-600',
  reactivada: 'bg-emerald-600',
  nota: 'bg-stone-400',
  plan: 'bg-stone-800',
  pago: 'bg-emerald-600',
}

function Historial({ empresaId }: { empresaId: string }) {
  const { data: eventos, isLoading } = useEventosEmpresa(empresaId)
  const agregar = useAgregarNota()
  const { toast } = useToast()
  const [texto, setTexto] = useState('')

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await agregar.mutateAsync({ id: empresaId, texto })
      setTexto('')
    } catch (err) {
      toast({ title: 'No se pudo guardar la nota', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Seccion titulo="Nueva nota" descripcion="Una llamada, un acuerdo, un pendiente. Solo la ven ustedes.">
        <form onSubmit={enviar} className="space-y-3">
          <textarea
            aria-label="Nueva nota"
            rows={4}
            className="w-full resize-y rounded-md border border-stone-200 px-3 py-2 text-sm outline-none placeholder:text-stone-400 focus:border-stone-400"
            placeholder="Ej: llamé el 3/12, paga el viernes"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button type="submit" className={cn(boton('tinta'), 'w-full')} disabled={!texto.trim() || agregar.isPending}>
            {agregar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Agregar nota
          </button>
        </form>
      </Seccion>

      <Seccion titulo="Historial" className="lg:col-span-2">
        {isLoading ? (
          <LoadingSpinner className="py-8" />
        ) : (eventos ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-stone-400">Todavía no hay nada en el historial.</p>
        ) : (
          <ol className="space-y-5">
            {(eventos ?? []).map((ev) => (
              <li key={ev.id} className="grid grid-cols-[7.5rem_1fr] gap-4 text-sm">
                <time className="pt-0.5 text-xs tabular-nums text-stone-400">{formatFechaHora(ev.created_at)}</time>
                <div className="relative border-l border-stone-200 pl-4">
                  <span className={cn('absolute -left-[4px] top-1.5 h-[7px] w-[7px] rounded-full', COLOR_EVENTO[ev.tipo])} />
                  <p className="font-medium">{ev.titulo}</p>
                  {ev.detalle && <p className="mt-0.5 whitespace-pre-line text-stone-600">{ev.detalle}</p>}
                  {ev.autor_email && <p className="mt-1 text-xs text-stone-400">{ev.autor_email}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Seccion>
    </div>
  )
}

// ── Accesos ──────────────────────────────────────────────────────────────────

function Accesos({ empresaId }: { empresaId: string }) {
  const { data: filas, isLoading } = useAuditoria(empresaId, 200)
  const accesos = (filas ?? []).filter((f) => f.accion === 'ver_datos')
  return (
    <Seccion
      titulo="Quién vio sus datos"
      descripcion="Cada vez que un superadmin entra a ver esta vidriería queda registrado, con fecha e IP."
      sinRelleno
    >
      {isLoading ? (
        <LoadingSpinner className="py-8" />
      ) : accesos.length === 0 ? (
        <Vacio>Nadie ha entrado a ver sus datos.</Vacio>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-stone-100">
            <tr>
              <th className={th}>Fecha</th>
              <th className={th}>Quién</th>
              <th className={th}>IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {accesos.map((f) => (
              <tr key={f.id}>
                <td className={cn(td, 'tabular-nums')}>{formatFechaHora(f.created_at)}</td>
                <td className={td}>{f.actor_email}</td>
                <td className={cn(td, 'font-mono text-xs text-stone-500')}>{f.ip ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Seccion>
  )
}
