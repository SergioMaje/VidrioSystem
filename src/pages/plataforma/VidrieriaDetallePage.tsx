import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import {
  useActividadMensual,
  useAgregarNota,
  useAuditoria,
  useEmpresa,
  useEstadoBorrado,
  useEventosEmpresa,
  usePagosEmpresa,
  useUsoModulos,
  useUsuariosDeEmpresa,
} from '@/hooks/usePlataforma'
import { nombreRol } from '@/lib/roles'
import { cn, formatCOP, mensajeError, nombreCompleto } from '@/lib/utils'
import type { EmpresaResumen, EventoEmpresa, UsoModulo } from '@/types/database'
import { PagoDialog, PlanDialog, ReactivarDialog, SuspenderDialog } from './AccionesEmpresa'
import { BorrarDialog, CancelarBorradoDialog } from './BorrarEmpresa'
import { Cifras, CobroEmpresa, Desplegable, Encabezado, Etiqueta, EstadoEmpresa, Iniciales, Seccion, Vacio, Cargando, Aviso } from './componentes'
import { boton, td, th } from './estilos'
import { haceCuanto, fechaHoraCorta, fechaCorta, etiquetaMesEje } from './fechas'
import { GraficoEstudio } from './GraficoEstudio'
import { ComprobantePagoDialog } from './ComprobantePagoDialog'
import { COLOR_TINTA, estadoCobro, nombreMotivo, nombrePlan, sinCodigo, textoCobro } from './negocio'
import { useSudo } from './useSudo'
import { FacturacionVidrieria } from './FacturacionVidrieria'

const ejes = { tick: { fontSize: 11, fill: '#737378' }, axisLine: false, tickLine: false } as const
const tooltip = { contentStyle: { borderRadius: 6, borderColor: '#e8e8ed', fontSize: 12 } }

export function VidrieriaDetallePage() {
  const { id } = useParams<{ id: string }>()
  const { data: empresa, isLoading } = useEmpresa(id)

  if (isLoading) return <Cargando filas={6} />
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
    <Link to="/plataforma/vidrierias" className="mb-3 inline-flex items-center gap-1.5 text-xs text-gris-500 hover:text-gris-900">
      <ArrowLeft className="h-3.5 w-3.5" />
      Vidrierías
    </Link>
  )
}

type SeccionFicha = 'actividad' | 'usuarios' | 'cobro' | 'facturacion' | 'historial' | 'accesos'
type Dialogo = 'suspender' | 'reactivar' | 'plan' | 'activar' | 'pago' | 'borrar' | 'cancelar-borrado' | null

function Detalle({ empresa }: { empresa: EmpresaResumen }) {
  const { verVidrieria } = useAuth()
  const [seccion, setSeccion] = useState<SeccionFicha>('actividad')
  const { conSudo } = useSudo()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { data: usuarios } = useUsuariosDeEmpresa(empresa.id)
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const [entrando, setEntrando] = useState(false)
  const cobro = estadoCobro(empresa)
  const { data: borrado } = useEstadoBorrado(empresa.id)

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
            <span className="text-gris-300">·</span>
            <span>Cliente desde {fechaCorta(empresa.created_at)}</span>
          </span>
        }
      >
        {empresa.activa ? (
          <button type="button" className={boton('peligro')} onClick={abrir('suspender')}>
            Suspender
          </button>
        ) : borrado ? null : (
          // Suspendida: se puede reactivar o, con más requisitos, programar el borrado.
          <>
            <button type="button" className={boton('peligro')} onClick={abrir('borrar')}>
              Borrar
            </button>
            <button type="button" className={boton('contorno')} onClick={abrir('reactivar')}>
              Reactivar
            </button>
          </>
        )}
        {/* Quitar el modo de prueba: pasa al plan de pago con su valor y fecha de cobro. */}
        {empresa.plan === 'prueba' && (
          <button type="button" className={boton('contorno')} onClick={abrir('activar')}>
            Activar plan de pago
          </button>
        )}
        <button type="button" className={boton('tinta')} onClick={verDatos} disabled={entrando}>
          {entrando && <Loader2 className="h-4 w-4 animate-spin" />}
          Ver sus datos
        </button>
      </Encabezado>

      {borrado && (
        <Aviso
          tono="rojo"
          titulo={`Se borrará el ${fechaCorta(borrado.borrar_el)}`}
          accion={
            <button type="button" className={boton('contorno', true)} onClick={abrir('cancelar-borrado')}>
              Cancelar borrado
            </button>
          }
        >
          <p>
            Lo programó {borrado.solicitado_email?.split('@')[0] ?? '—'}
            {borrado.nota && <>: «{borrado.nota}»</>}
          </p>
          <p className="mt-0.5">Ese día se borran todos sus datos y usuarios, sin vuelta atrás.</p>
        </Aviso>
      )}

      {!empresa.activa && (
        <Aviso
          tono="rojo"
          titulo={`Suspendida · ${nombreMotivo(empresa.suspension_motivo)}`}
        >
          {empresa.suspendida_at && <p>Desde el {fechaHoraCorta(empresa.suspendida_at)}</p>}
          {empresa.suspension_mensaje && <p className="mt-0.5">Sus usuarios ven: «{empresa.suspension_mensaje}»</p>}
        </Aviso>
      )}

      {cobro === 'vencido' && empresa.proximo_cobro && (
        <Aviso
          tono="naranja"
          titulo={`Cobro vencido · ${formatCOP(empresa.valor_plan)}`}
          accion={
            <button type="button" className={boton('contorno', true)} onClick={abrir('pago')}>
              Registrar pago
            </button>
          }
        >
          Debía pagar el {fechaCorta(empresa.proximo_cobro)} ({textoCobro(empresa.proximo_cobro).toLowerCase()}).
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

      {/* Secciones de la ficha en lista desplegable, como los filtros del panel. */}
      <Tabs value={seccion} onValueChange={(v) => setSeccion(v as SeccionFicha)}>
        <Desplegable
          etiqueta="Sección de la vidriería"
          valor={seccion}
          onCambio={setSeccion}
          className="w-full sm:w-56"
          opciones={[
            { valor: 'actividad', etiqueta: 'Actividad' },
            { valor: 'usuarios', etiqueta: 'Usuarios', cantidad: usuarios?.length },
            { valor: 'cobro', etiqueta: 'Plan y pagos' },
            { valor: 'facturacion', etiqueta: 'Facturación electrónica' },
            { valor: 'historial', etiqueta: 'Historial' },
            { valor: 'accesos', etiqueta: 'Accesos' },
          ]}
        />
        <TabsContent value="actividad" className="mt-6">
          <Actividad empresaId={empresa.id} />
        </TabsContent>
        <TabsContent value="usuarios" className="mt-6">
          <UsuariosTabla empresaId={empresa.id} />
        </TabsContent>
        <TabsContent value="cobro" className="mt-6">
          <PlanYPagos empresa={empresa} onPlan={abrir('plan')} onPago={abrir('pago')} />
        </TabsContent>
        <TabsContent value="facturacion" className="mt-6">
          <FacturacionVidrieria empresaId={empresa.id} />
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
      <PlanDialog empresa={empresa} open={dialogo === 'activar'} onOpenChange={cerrar} planInicial="mensual" />
      <BorrarDialog empresa={empresa} open={dialogo === 'borrar'} onOpenChange={cerrar} />
      <CancelarBorradoDialog empresa={empresa} open={dialogo === 'cancelar-borrado'} onOpenChange={cerrar} />
      <PagoDialog empresa={empresa} open={dialogo === 'pago'} onOpenChange={cerrar} />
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
      {/* Tres por fila en el celular (antes uno debajo de otro), cinco desde tablet. */}
      <div className="grid grid-cols-3 sm:grid-cols-5 [&>*]:border-gris-100 [&>*:nth-child(n+4)]:border-t [&>*:not(:nth-child(3n+1))]:border-l sm:[&>*:nth-child(n+4)]:border-t-0 sm:[&>*:nth-child(n+2)]:border-l">
        {(data ?? (Object.keys(MODULOS) as UsoModulo['modulo'][]).map((m) => ({ modulo: m, registros: 0, ultimo: null }))).map((m) => (
          <div key={m.modulo} className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
            <p className="line-clamp-2 text-xs leading-snug text-gris-500 sm:line-clamp-none">{MODULOS[m.modulo]}</p>
            <p className={cn('mt-1 text-xl font-semibold tabular-nums', m.registros === 0 && 'text-gris-300')}>{m.registros}</p>
            <p className="mt-0.5 text-[11px] text-gris-400">{m.ultimo ? `Último: ${haceCuanto(m.ultimo).toLowerCase()}` : 'Sin uso'}</p>
          </div>
        ))}
      </div>
    </Seccion>
  )
}

// ── Actividad ────────────────────────────────────────────────────────────────

function Actividad({ empresaId }: { empresaId: string }) {
  const { data: mensual } = useActividadMensual(12, empresaId)
  const datosMensuales = useMemo(() => (mensual ?? []).map((d, i) => ({ ...d, etiqueta: etiquetaMesEje(d.mes.slice(0, 10), i === 0) })), [mensual])

  return (
    <div className="space-y-6">
      <GraficoEstudio empresaId={empresaId} titulo="Cotizaciones y ventas" />
      <Seccion titulo="Últimos 12 meses" descripcion="Valor vendido a sus clientes por mes">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={datosMensuales}>
            <CartesianGrid stroke="#ececf0" vertical={false} />
            <XAxis dataKey="etiqueta" {...ejes} interval="preserveStartEnd" minTickGap={8} />
            <YAxis
              {...ejes}
              orientation="right"
              width={48}
              tickFormatter={(v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v))}
            />
            <Tooltip {...tooltip} cursor={false} formatter={(v: number) => formatCOP(v)} />
            <Bar dataKey="valor_vendido" name="Vendido" fill={COLOR_TINTA} radius={[6, 6, 6, 6]} maxBarSize={18} background={{ fill: 'rgba(0,0,0,0.035)', radius: 6 }} />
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
    <div className="overflow-hidden rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
      {isLoading ? (
        <Cargando />
      ) : (usuarios ?? []).length === 0 ? (
        <Vacio>Esta vidriería todavía no tiene usuarios.</Vacio>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-gris-200">
            <tr>
              <th className={th}>Usuario</th>
              <th className={th}>Rol</th>
              <th className={th}>Estado</th>
              <th className={th}>Último ingreso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gris-100">
            {(usuarios ?? []).map((u) => (
              <tr key={u.id}>
                <td className={td}>
                  <p className="font-medium">{nombreCompleto(u)}</p>
                  <p className="text-xs text-gris-500">{u.email}</p>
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
                <td className={cn(td, 'text-gris-500')} title={u.ultimo_ingreso ? fechaHoraCorta(u.ultimo_ingreso) : undefined}>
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
  const [pagoAbierto, setPagoAbierto] = useState<string | null>(null)

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Seccion
        titulo={`Plan ${nombrePlan(empresa.plan).toLowerCase()}`}
        accion={
          <button type="button" onClick={onPlan} className="text-xs text-gris-500 underline-offset-4 hover:text-gris-900 hover:underline">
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
          <Cargando />
        ) : (pagos ?? []).length === 0 ? (
          <Vacio>Los pagos que registres aparecen aquí.</Vacio>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-gris-100">
              <tr>
                <th className={th}>Fecha</th>
                <th className={cn(th, 'text-right')}>Valor</th>
                <th className={th}>Medio</th>
                <th className={th}>Cubre hasta</th>
                <th className={th}>Registró</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gris-100">
              {(pagos ?? []).map((p) => (
                <tr
                  key={p.id}
                  tabIndex={0}
                  aria-label={`Ver el pago de ${formatCOP(p.valor)} del ${fechaCorta(p.fecha)}`}
                  onClick={(e) => !(e.target as HTMLElement).closest('a') && setPagoAbierto(p.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPagoAbierto(p.id))}
                  className="cursor-pointer transition-colors hover:bg-gris-900/[0.03] focus-visible:bg-apple-azul/[0.06] focus-visible:outline-none"
                >
                  <td className={cn(td, 'tabular-nums')}>{fechaCorta(p.fecha)}</td>
                  <td className={cn(td, 'text-right font-medium tabular-nums')}>{formatCOP(p.valor)}</td>
                  <td className={td}>
                    {p.metodo}
                    {p.referencia && <span className="block text-xs text-gris-500">{p.referencia}</span>}
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{fechaCorta(p.cubre_hasta)}</td>
                  <td className={cn(td, 'text-xs text-gris-500')}>{p.registrado_por_email ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Seccion>
      <ComprobantePagoDialog pagoId={pagoAbierto} onCerrar={() => setPagoAbierto(null)} />
    </div>
  )
}

function Fila({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-gris-500">{etiqueta}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

// ── Historial ────────────────────────────────────────────────────────────────

const COLOR_EVENTO: Record<EventoEmpresa['tipo'], string> = {
  suspendida: 'bg-apple-rojo',
  reactivada: 'bg-apple-verde',
  nota: 'bg-gris-400',
  plan: 'bg-gris-800',
  pago: 'bg-apple-verde',
  borrado_programado: 'bg-apple-rojo',
  borrado_cancelado: 'bg-gris-400',
  facturacion: 'bg-apple-azul',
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
            className="w-full resize-y rounded-md border border-gris-200 px-3 py-2 text-sm outline-none placeholder:text-gris-400 focus:border-gris-400"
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
          <Cargando filas={2} />
        ) : (eventos ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-gris-400">Todavía no hay nada en el historial.</p>
        ) : (
          <ol className="space-y-5">
            {(eventos ?? []).map((ev) => (
              <li key={ev.id} className="grid grid-cols-[7.5rem_1fr] gap-4 text-sm">
                <time className="pt-0.5 text-xs tabular-nums text-gris-400">{fechaHoraCorta(ev.created_at)}</time>
                <div className="relative border-l border-gris-200 pl-4">
                  <span className={cn('absolute -left-[4px] top-1.5 h-[7px] w-[7px] rounded-full', COLOR_EVENTO[ev.tipo])} />
                  <p className="font-medium">{ev.titulo}</p>
                  {ev.detalle && <p className="mt-0.5 whitespace-pre-line text-gris-600">{ev.detalle}</p>}
                  {ev.autor_email && <p className="mt-1 text-xs text-gris-400">{ev.autor_email}</p>}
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
        <Cargando filas={2} />
      ) : accesos.length === 0 ? (
        <Vacio>Nadie ha entrado a ver sus datos.</Vacio>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-gris-100">
            <tr>
              <th className={th}>Fecha</th>
              <th className={th}>Quién</th>
              <th className={th}>IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gris-100">
            {accesos.map((f) => (
              <tr key={f.id}>
                <td className={cn(td, 'tabular-nums')}>{fechaHoraCorta(f.created_at)}</td>
                <td className={td}>{f.actor_email}</td>
                <td className={cn(td, 'font-mono text-xs text-gris-500')}>{f.ip ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Seccion>
  )
}
