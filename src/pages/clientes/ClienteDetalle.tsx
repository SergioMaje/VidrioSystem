import { formatearTelefono, formatearDocumento } from '@/lib/contacto'
import { forwardRef, useState, type ButtonHTMLAttributes } from 'react'
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, User, Pencil, FileText, ClipboardList, ShoppingBag, Receipt, Phone, Mail, MessageCircle, Check, type LucideIcon } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import type { OrigenNavegacion } from '@/components/shared/EnlaceDocumento'
import { BadgeAnulada } from '@/pages/caja/AnularVentaDialog'
import { AccionesCuentaCobro } from '@/components/shared/AccionesCuentaCobro'
import { ClienteFormDialog } from './ClienteFormDialog'
import { MenuCorreo } from '@/components/shared/MenuCorreo'
import { AvatarCliente, SelectorColorCliente } from '@/components/shared/AvatarCliente'
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useToast } from '@/hooks/useToast'
import { useCartera } from '@/hooks/useCartera'
import { useCliente, useEditarCliente } from '@/hooks/useClientes'
import {
  useCotizacionesDeCliente,
  useOrdenesDeCliente,
  useSaldosDeCotizaciones,
  useVentasMostradorDeCliente,
  type OrdenDeCliente,
} from '@/hooks/useHistorialCliente'
import { ESTADOS_COTIZACION_CONFIG, textoOpcion } from '@/lib/cotizaciones'
import { ESTADOS_ORDEN_CONFIG, ESTADOS_ACTIVOS } from '@/lib/estadosOrden'
import { etiquetaDocumento } from '@/lib/imprimirCotizacion'
import { ESTADO_CARTERA_CONFIG, estaLiquidada, textoCondicionCredito, textoVenceTrasEntrega } from '@/lib/pagos'
import { formatCOP, formatFecha, mensajeError, nombreCompleto } from '@/lib/utils'
import type { Cotizacion, CotizacionSaldo, VentaMostrador } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'

const TABS = ['cotizaciones', 'trabajos', 'mostrador']

const TH = 'px-4 py-3'
const THEAD_ROW = 'border-b border-gris-900/[0.06] text-left text-[12px] font-medium text-gris-500'

export function ClienteDetalle() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  // La pestaña va en la URL: al volver de una cotización u orden se abre la misma.
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = TABS.includes(searchParams.get('tab') ?? '') ? (searchParams.get('tab') as string) : 'cotizaciones'
  const cambiarTab = (t: string) => setSearchParams(t === 'cotizaciones' ? {} : { tab: t }, { replace: true })
  const [editarOpen, setEditarOpen] = useState(false)
  const editarCliente = useEditarCliente()
  const { toast } = useToast()

  const { data: cliente, isLoading } = useCliente(id!)
  const { data: cotizaciones, isLoading: cargandoCot } = useCotizacionesDeCliente(id!)
  const { data: ordenes, isLoading: cargandoOrdenes } = useOrdenesDeCliente(id!)
  const { data: ventasMostrador } = useVentasMostradorDeCliente(id!)
  const { data: cartera } = useCartera(id)

  const vendidas = cotizaciones?.filter((c) => c.estado === 'vendida') ?? []
  const { data: saldos } = useSaldosDeCotizaciones((cotizaciones ?? []).map((c) => c.id))

  if (isLoading) return <LoadingSpinner className="py-12" />
  if (!cliente) {
    return <EmptyState icon={User} title="Cliente no encontrado" description="Vuelve a la lista de clientes" />
  }

  // Lo que el cliente ha comprado de verdad: cotizaciones vendidas (una anulada
  // ya no cuenta) y ventas de mostrador no anuladas.
  const mostradorVigente = ventasMostrador?.filter((v) => !v.anulado_at) ?? []
  const totalComprado =
    vendidas.reduce((s, c) => s + c.total, 0) + mostradorVigente.reduce((s, v) => s + v.total, 0)
  const saldoPendiente = vendidas.reduce((s, c) => {
    const saldo = saldos?.get(c.id)?.saldo ?? 0
    return estaLiquidada(saldo) ? s : s + saldo
  }, 0)
  const entregados = ordenes?.filter((o) => o.estado === 'entregada').length ?? 0
  const enCurso = ordenes?.filter((o) => ESTADOS_ACTIVOS.includes(o.estado)).length ?? 0

  const origen: OrigenNavegacion = { desde: location.pathname + location.search, desdeEtiqueta: 'Cliente' }
  const tieneMostrador = (ventasMostrador?.length ?? 0) > 0

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button data-volver variant="ghost" size="sm" onClick={() => navigate('/clientes')} title="Volver a clientes">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver
        </Button>
      </div>

      {/* Ficha al estilo de Contactos: avatar, nombre, acciones rápidas y datos en lista. */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* Tocar la esfera deja cambiarle el color (también se puede desde Editar). */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Cambiar color"
                  aria-label="Cambiar el color del cliente"
                  className="w-fit rounded-full transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <AvatarCliente
                    nombre={nombreCompleto(cliente)}
                    color={cliente.color}
                    className="h-16 w-16 text-[22px]"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-[15rem] p-3">
                <DropdownMenuLabel className="px-0 pt-0">Color</DropdownMenuLabel>
                <SelectorColorCliente
                  value={cliente.color}
                  disabled={editarCliente.isPending}
                  onChange={(color) =>
                    editarCliente.mutate(
                      { id: cliente.id, data: { color } },
                      { onError: (err) => toast({ title: mensajeError(err, 'No se pudo cambiar el color'), variant: 'destructive' }) }
                    )
                  }
                />
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[26px] font-bold leading-tight tracking-[-0.02em]">{nombreCompleto(cliente)}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gris-500">
                <span>{cliente.tipo === 'juridico' ? 'Empresa' : 'Persona natural'}</span>
                {cliente.empresa && <><span aria-hidden>·</span><span>{cliente.empresa}</span></>}
                {!cliente.activo && <Badge variant="destructive">Inactivo</Badge>}
                {(cliente.cupo_credito != null || cliente.dias_credito !== 30) && (
                  <Badge variant="outline" title="Condiciones de su cuenta de cobro cuando se aprueba con pago en $0">
                    {textoCondicionCredito(cliente.dias_credito)}
                    {cliente.cupo_credito != null && ` · cupo ${formatCOP(cliente.cupo_credito)}`}
                  </Badge>
                )}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <AccionRapida icono={Phone} texto="Llamar" href={cliente.telefono ? `tel:${soloDigitos(cliente.telefono)}` : null} />
              <AccionRapida icono={MessageCircle} texto="WhatsApp" href={enlaceWhatsApp(cliente.telefono)} />
              {/* Menú: no todos tienen app de correo; en el PC se ofrece Gmail/Outlook web. */}
              {cliente.email ? (
                <MenuCorreo email={cliente.email}>
                  <AccionRapida icono={Mail} texto="Correo" />
                </MenuCorreo>
              ) : (
                <AccionRapida icono={Mail} texto="Correo" href={null} />
              )}
              <AccionRapida icono={Pencil} texto="Editar" onClick={() => setEditarOpen(true)} />
            </div>
          </div>

          <dl className="mt-6 grid gap-px overflow-hidden rounded-xl bg-gris-900/[0.06] sm:grid-cols-2">
            <Dato titulo={etiquetaDocumento(cliente.tipo)} valor={formatearDocumento(cliente.documento)} onAgregar={() => setEditarOpen(true)} />
            <Dato titulo="Teléfono" valor={formatearTelefono(cliente.telefono)} onAgregar={() => setEditarOpen(true)} />
            <Dato titulo="Correo" valor={cliente.email} onAgregar={() => setEditarOpen(true)} />
            <Dato titulo="Ciudad" valor={cliente.ciudad} onAgregar={() => setEditarOpen(true)} />
            <div className="sm:col-span-2">
              <Dato titulo="Dirección" valor={cliente.direccion} onAgregar={() => setEditarOpen(true)} />
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-px overflow-hidden rounded-2xl bg-gris-900/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-14px_rgba(0,0,0,0.12)] grid-cols-2 lg:grid-cols-4">
        <Resumen
          titulo="Cotizaciones"
          valor={String(cotizaciones?.length ?? 0)}
          detalle={vendidas.length === 0 ? 'Ninguna vendida' : `${vendidas.length} vendida${vendidas.length === 1 ? '' : 's'}`}
        />
        <Resumen titulo="Trabajos entregados" valor={String(entregados)} detalle={enCurso === 0 ? 'Ninguno en curso' : `${enCurso} en curso`} />
        <Resumen titulo="Total comprado" valor={formatCOP(totalComprado)} detalle={totalComprado === 0 ? 'Aún no ha comprado' : undefined} />
        <Resumen
          titulo="Saldo pendiente"
          valor={formatCOP(saldoPendiente)}
          destacado={saldoPendiente > 0}
          alDia={saldoPendiente <= 0}
        />
      </div>

      {cartera && cartera.some((f) => f.estado !== 'pagada') && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4" />
              Ventas a crédito por cobrar
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {cartera.filter((f) => f.estado !== 'pagada').map((f) => (
              <div key={f.cotizacion_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2 first:border-0 first:pt-0">
                <button
                  type="button"
                  className="font-mono text-xs font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => navigate(`/cotizaciones/${f.cotizacion_id}`, { state: origen })}
                >
                  {f.cotizacion_numero}
                </button>
                {f.cuenta_cobro_id && f.cuenta_cobro_numero && (
                  <AccionesCuentaCobro cuentaId={f.cuenta_cobro_id} numero={f.cuenta_cobro_numero} />
                )}
                <Badge variant={ESTADO_CARTERA_CONFIG[f.estado].variant}>{ESTADO_CARTERA_CONFIG[f.estado].label}</Badge>
                {f.fecha_vencimiento ? (
                  <span className="text-muted-foreground">
                    Vence {formatFecha(f.fecha_vencimiento)}
                    {f.dias_mora > 0 && <span className="text-destructive"> · {f.dias_mora} días de mora</span>}
                  </span>
                ) : f.dias_plazo != null && (
                  <span className="text-muted-foreground">Vence {textoVenceTrasEntrega(f.dias_plazo).toLowerCase()}</span>
                )}
                <span className="ml-auto font-mono font-medium">{formatCOP(f.saldo)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Tabs value={tab} onValueChange={cambiarTab}>
        <TabsList data-pestanas-flechas>
          <TabsTrigger value="cotizaciones">Cotizaciones</TabsTrigger>
          <TabsTrigger value="trabajos">Trabajos</TabsTrigger>
          {tieneMostrador && <TabsTrigger value="mostrador">Mostrador</TabsTrigger>}
        </TabsList>

        <TabsContent value="cotizaciones">
          <TablaCotizaciones
            cotizaciones={cotizaciones}
            cargando={cargandoCot}
            saldos={saldos}
            onAbrir={(cotId) => navigate(`/cotizaciones/${cotId}`, { state: origen })}
          />
        </TabsContent>
        <TabsContent value="trabajos">
          <TablaTrabajos
            ordenes={ordenes}
            cargando={cargandoOrdenes}
            onAbrir={(ordenId) => navigate(`/ordenes/${ordenId}`, { state: origen })}
          />
        </TabsContent>
        <TabsContent value="mostrador">
          <TablaMostrador ventas={ventasMostrador} />
        </TabsContent>
      </Tabs>

      <ClienteFormDialog open={editarOpen} onOpenChange={setEditarOpen} cliente={cliente} />
    </div>
  )
}

const soloDigitos = (t: string) => t.replace(/\D/g, '')

function enlaceWhatsApp(t: string | null) {
  if (!t) return null
  const d = soloDigitos(t)
  if (d.length < 10) return null
  return `https://wa.me/${d.length === 10 ? '57' + d : d}`
}

type AccionRapidaProps = {
  icono: LucideIcon
  texto: string
  href?: string | null
  onClick?: () => void
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>

/** Con `forwardRef` y el resto de props al botón: así sirve de disparador de un menú (Correo). */
const AccionRapida = forwardRef<HTMLButtonElement, AccionRapidaProps>(function AccionRapida(
  { icono: Icono, texto, href, onClick, ...resto },
  ref
) {
  const conMenu = 'aria-haspopup' in resto
  const desactivada = !onClick && !href && !conMenu
  const circulo = (
    <span className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${desactivada ? 'bg-gris-900/[0.04] text-gris-300' : 'bg-apple-azul/10 text-apple-azul group-hover:bg-apple-azul/[0.16]'}`}>
      <Icono className="h-[18px] w-[18px]" />
    </span>
  )
  const clase = `group flex w-16 flex-col items-center gap-1 text-[11px] ${desactivada ? 'cursor-default text-gris-300' : 'text-apple-azul'}`
  if (onClick || conMenu) return <button ref={ref} type="button" {...resto} onClick={onClick} className={clase}>{circulo}{texto}</button>
  if (!href) return <span className={clase} aria-disabled title={`Sin ${texto === 'Correo' ? 'correo' : 'teléfono'} registrado`}>{circulo}{texto}</span>
  return (
    <a href={href} className={clase} {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {circulo}{texto}
    </a>
  )
})

function Dato({ titulo, valor, onAgregar }: { titulo: string; valor: string | null; onAgregar: () => void }) {
  return (
    <div className="bg-superficie/90 px-4 py-3">
      <dt className="text-[12px] text-gris-500">{titulo}</dt>
      <dd className="mt-0.5 break-words text-[15px] text-gris-900">
        {valor || (
          <button type="button" onClick={onAgregar} className="text-apple-azul hover:underline">
            Agregar
          </button>
        )}
      </dd>
    </div>
  )
}

function Resumen({ titulo, valor, detalle, destacado, alDia }: { titulo: string; valor: string; detalle?: string; destacado?: boolean; alDia?: boolean }) {
  return (
    <div className="bg-superficie/90 px-5 py-4">
      <p className="text-[13px] text-gris-500">{titulo}</p>
      <p className={`mt-1 text-[24px] font-semibold leading-tight tracking-[-0.02em] tabular-nums ${destacado ? 'text-apple-naranja-texto' : 'text-gris-900'}`}>{valor}</p>
      {alDia ? (
        <p className="mt-0.5 flex items-center gap-1 text-[12px] text-apple-verde-texto"><Check className="h-3.5 w-3.5" />Al día</p>
      ) : (
        detalle && <p className="mt-0.5 text-[12px] text-gris-500">{detalle}</p>
      )}
    </div>
  )
}

function TablaCotizaciones({
  cotizaciones,
  cargando,
  saldos,
  onAbrir,
}: {
  cotizaciones: Cotizacion[] | undefined
  cargando: boolean
  saldos: Map<string, CotizacionSaldo> | undefined
  onAbrir: (id: string) => void
}) {
  return (
    <Card>
      <CardContent className="p-0">
        {cargando ? (
          <LoadingSpinner className="py-12" />
        ) : !cotizaciones?.length ? (
          <EmptyState icon={FileText} title="Sin cotizaciones" description="Este cliente aún no tiene cotizaciones" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className={TH}>Número</th>
                  <th className={TH}>Fecha</th>
                  <th className={TH}>Estado</th>
                  <th className={`${TH} text-right`}>Total</th>
                  <th className={`${TH} text-right`}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {cotizaciones.map((c) => {
                  const estado = ESTADOS_COTIZACION_CONFIG[c.estado]
                  const opcion = textoOpcion(c)
                  // Solo una vendida tiene un saldo que el cliente deba.
                  const saldo = c.estado === 'vendida' ? saldos?.get(c.id)?.saldo : undefined
                  return (
                    <tr key={c.id} {...FILA_NAVEGABLE} className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`} onClick={() => onAbrir(c.id)}>
                      <td className={TH}>
                        <p className="font-medium text-primary">{c.numero}</p>
                        {opcion && <p className="text-xs text-muted-foreground">{opcion}</p>}
                      </td>
                      <td className={`${TH} text-muted-foreground`}>{formatFecha(c.fecha_emision)}</td>
                      <td className={TH}><Badge variant={estado.variant}>{estado.label}</Badge></td>
                      <td className={`${TH} text-right tabular-nums`}>{formatCOP(c.total)}</td>
                      <td className={`${TH} text-right tabular-nums`}>
                        {saldo === undefined
                          ? <span className="text-muted-foreground">—</span>
                          : estaLiquidada(saldo)
                            ? <span className="text-green-700">Pagada</span>
                            : <span className="text-amber-700">{formatCOP(saldo)}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

type FiltroTrabajos = 'todos' | 'en_curso' | 'entregados'

function TablaTrabajos({
  ordenes,
  cargando,
  onAbrir,
}: {
  ordenes: OrdenDeCliente[] | undefined
  cargando: boolean
  onAbrir: (id: string) => void
}) {
  const [filtro, setFiltro] = useState<FiltroTrabajos>('todos')
  const filtradas = (ordenes ?? []).filter((o) =>
    filtro === 'todos' ? true : filtro === 'entregados' ? o.estado === 'entregada' : ESTADOS_ACTIVOS.includes(o.estado)
  )

  return (
    <Card>
      <CardContent className="p-0">
        {cargando ? (
          <LoadingSpinner className="py-12" />
        ) : !ordenes?.length ? (
          <EmptyState icon={ClipboardList} title="Sin trabajos" description="Los trabajos aparecen cuando se cobra el anticipo de una cotización" />
        ) : (
          <>
            <div className="flex gap-2 border-b p-3">
              {([['todos', 'Todos'], ['en_curso', 'En curso'], ['entregados', 'Entregados']] as const).map(([valor, label]) => (
                <Button key={valor} size="sm" variant={filtro === valor ? 'default' : 'outline'} onClick={() => setFiltro(valor)}>
                  {label}
                </Button>
              ))}
            </div>
            {filtradas.length === 0 ? (
              <EmptyState icon={ClipboardList} title="Nada en este filtro" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={THEAD_ROW}>
                      <th className={TH}>Orden</th>
                      <th className={TH}>Cotización</th>
                      <th className={TH}>Estado</th>
                      <th className={TH}>Inicio</th>
                      <th className={TH}>Entrega</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.map((o) => {
                      const estado = ESTADOS_ORDEN_CONFIG[o.estado]
                      const entrega = o.fecha_entrega_real ?? o.fecha_entrega_estimada
                      return (
                        <tr key={o.id} {...FILA_NAVEGABLE} className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`} onClick={() => onAbrir(o.id)}>
                          <td className={`${TH} font-medium text-primary`}>{o.numero}</td>
                          <td className={`${TH} text-muted-foreground`}>{o.cotizacion?.numero ?? '—'}</td>
                          <td className={TH}><Badge variant={estado.variant}>{estado.label}</Badge></td>
                          <td className={`${TH} text-muted-foreground`}>{o.fecha_inicio ? formatFecha(o.fecha_inicio) : '—'}</td>
                          <td className={TH}>
                            {entrega ? formatFecha(entrega) : '—'}
                            {entrega && !o.fecha_entrega_real && <span className="ml-1 text-xs text-muted-foreground">(estimada)</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function TablaMostrador({ ventas }: { ventas: VentaMostrador[] | undefined }) {
  if (!ventas?.length) {
    return (
      <Card>
        <CardContent className="p-0">
          <EmptyState icon={ShoppingBag} title="Sin compras de mostrador" />
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_ROW}>
                <th className={TH}>Número</th>
                <th className={TH}>Fecha</th>
                <th className={`${TH} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr key={v.id} className="border-b">
                  <td className={`${TH} font-medium`}>
                    <span className={v.anulado_at ? 'line-through text-muted-foreground' : ''}>{v.numero}</span>
                    {v.anulado_at && <BadgeAnulada motivo={v.motivo_anulacion} />}
                  </td>
                  <td className={`${TH} text-muted-foreground`}>{formatFecha(v.created_at)}</td>
                  <td className={`${TH} text-right tabular-nums`}>{formatCOP(v.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
