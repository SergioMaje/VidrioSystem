import { useState } from 'react'
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom'
import { ArrowLeft, ShoppingCart, XCircle, Printer, AlertCircle, Pencil, Wallet, CheckCircle2, Send, ClipboardList, Ban, Layers, Plus, ChevronDown, ImageDown, Loader2, Star, ListChecks, Handshake, BookmarkPlus } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { RegistrarPagoDialog } from './RegistrarPagoDialog'
import { AnularVentaDialog, BadgeAnulada } from '@/pages/caja/AnularVentaDialog'
import { AnularCotizacionDialog } from './AnularCotizacionDialog'
import { CuentaCobroPanel } from './CuentaCobroPanel'
import { FacturaElectronicaPanel } from './FacturaElectronicaPanel'
import { SolicitudAnticipoPanel } from './SolicitudAnticipoPanel'
import { useCuentaCobroVigente } from '@/hooks/useCartera'
import { ElegirOpcionesDialog } from './ElegirOpcionesDialog'
import { PredeterminadaDialog } from './PredeterminadaDialog'
import { SeccionItemMenu } from './SeccionItemMenu'
import { IconoTipoCategoria } from '@/components/shared/IconoTipoCategoria'
import { MOTIVO_OPCION_QUITADA, TIPO_ANULACION_LABEL } from '@/lib/anulacion'
import {
  useCotizacion, useCambiarEstadoCotizacion, useOrdenDeCotizacion, useOpcionesDelGrupo, useCategoriasDelEnvio,
  useEleccionDelPedido,
} from '@/hooks/useCotizaciones'
import { useSaldoCotizacion, usePagosCotizacion } from '@/hooks/useVentasCaja'
import { useCuentasPagoEmpresa } from '@/hooks/useCuentasPagoEmpresa'
import { useConfiguracionEmpresa, useLogoEmpresaDataUri } from '@/hooks/useConfiguracionEmpresa'
import { useToast } from '@/hooks/useToast'
import { useAuth } from '@/hooks/useAuth'
import { esVentaAnulada, esVentaCredito, estaLiquidada, textoAnticipoSolicitado, textoVenceTrasEntrega, METODO_PAGO_LABEL, TIPO_PAGO_LABEL } from '@/lib/pagos'
import { codigoOpcion, ESTADOS_COTIZACION_CONFIG, estiloCategoria, numeroBaseEnvio, pasoVencimiento, textoOpcion } from '@/lib/cotizaciones'
import { abrirYImprimir, descargarImagen, etiquetaDocumento, htmlCotizacion, htmlEnvio } from '@/lib/imprimirCotizacion'
import { AccionesRecibo } from '@/components/shared/AccionesRecibo'
import type { OrigenNavegacion } from '@/components/shared/EnlaceDocumento'
import { formatCantidad, formatCOP, formatFecha, formatFechaHora, mensajeError, nombreCompleto } from '@/lib/utils'
import { detalleMedidasPorLado, medidasDeItem } from '@/lib/produccion'
import { ESTADOS_ORDEN_CONFIG } from '@/lib/estadosOrden'
import { esItemConvertible, valoresDesdeItem } from '@/lib/predeterminadas'
import type { Cliente, Cotizacion, Venta } from '@/types/database'
import { esAdministrador } from '@/lib/roles'
import { TextoConFormato } from '@/components/shared/TextoConFormato'

const estadoConfig = ESTADOS_COTIZACION_CONFIG

export function CotizacionDetalle() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  // Si se llegó desde Caja o Reportes, la flecha vuelve allá y no a la lista.
  const origen = useLocation().state as OrigenNavegacion | null
  const { toast } = useToast()
  const { data: cotizacion, isLoading } = useCotizacion(id ?? '')
  const { data: saldoInfo } = useSaldoCotizacion(id)
  const { data: cuentaCobro } = useCuentaCobroVigente(esVentaCredito(cotizacion) ? id : null)
  const { data: pagos } = usePagosCotizacion(id)
  const { data: orden } = useOrdenDeCotizacion(id)
  const { data: opcionesGrupo } = useOpcionesDelGrupo(cotizacion?.grupo_id)
  const { data: categoriasEnvio } = useCategoriasDelEnvio(cotizacion?.grupo_id)
  // Si esta cotización es un pedido armado por elección, las opciones que lo forman.
  const { data: eleccion } = useEleccionDelPedido(id)
  // Si es una opción y el cliente ya eligió, el pedido de esa elección.
  const { data: pedido } = useCotizacion(cotizacion?.pedido_id ?? '')
  // Se cargan aqui y no dentro de imprimir(), que es sincrono y no puede esperar la query.
  const { data: cuentasPago } = useCuentasPagoEmpresa(true)
  const { data: empresa } = useConfiguracionEmpresa()
  const { data: logoEmpresa } = useLogoEmpresaDataUri()
  const cambiarEstado = useCambiarEstadoCotizacion()

  const [pagoOpen, setPagoOpen] = useState(false)
  const [aAnular, setAAnular] = useState<Venta | null>(null)
  const [anularCotizacionOpen, setAnularCotizacionOpen] = useState(false)
  const [descargando, setDescargando] = useState(false)
  const [elegirOpen, setElegirOpen] = useState(false)
  // Recién armado desde "Cliente eligió…": se cobra su anticipo aquí mismo.
  const [pedidoCreado, setPedidoCreado] = useState<Cotizacion | null>(null)
  // Un ítem libre de esta cotización que el admin guarda como predeterminada.
  // Se guardan los valores, no el ítem: el diálogo se reinicia si cambia el objeto.
  const [nuevaPredeterminada, setNuevaPredeterminada] = useState<ReturnType<typeof valoresDesdeItem> | null>(null)
  const { usuario } = useAuth()
  // Cosmético: la regla de que solo un admin anula vive en los RPC anular_venta
  // y anular_cotizacion.
  const esAdmin = esAdministrador(usuario?.rol)

  const handleMarcarEnviada = async () => {
    if (!id) return
    try {
      await cambiarEstado.mutateAsync({ id, estado: 'enviada', grupoId: cotizacion?.grupo_id })
      toast({ title: cotizacion?.grupo_id ? 'Envío marcado como enviado' : 'Cotización marcada como enviada', variant: 'success' })
    } catch {
      toast({ title: 'Error al actualizar estado', variant: 'destructive' })
    }
  }

  const handleRechazar = async () => {
    if (!id) return
    try {
      await cambiarEstado.mutateAsync({ id, estado: 'rechazada', grupoId: cotizacion?.grupo_id })
      toast({ title: cotizacion?.grupo_id ? 'Envío rechazado: todas sus opciones abiertas' : 'Cotización rechazada', variant: 'success' })
    } catch {
      toast({ title: 'Error al actualizar estado', variant: 'destructive' })
    }
  }

  const contextoImpresion = () => ({ empresa, logo: logoEmpresa, cuentas: cuentasPago ?? [] })

  // El mismo HTML sirve para imprimir (o guardar como PDF) y para la imagen.
  const htmlEstaCotizacion = () => cotizacion && htmlCotizacion(
    cotizacion,
    { abonado: saldoInfo?.total_abonado ?? 0, saldo: saldoInfo?.saldo ?? cotizacion.total },
    contextoImpresion(),
    (eleccion ?? []).map((o) => textoOpcion(o, o.categoria) ?? o.numero),
  )

  const imprimir = () => {
    const html = htmlEstaCotizacion()
    if (html) abrirYImprimir(html)
  }

  // Si el cliente ya eligió, las descartadas no se vuelven a ofrecer.
  const opcionesImprimibles = (opcionesGrupo ?? []).filter((o) =>
    o.estado !== 'anulada' &&
    !(o.estado === 'descartada' && opcionesGrupo!.some((x) => x.estado === 'vendida' || x.pedido_id))
  )

  const htmlDelEnvio = () =>
    cotizacion && opcionesImprimibles.length > 0
      ? htmlEnvio(opcionesImprimibles, cotizacion.cliente as Cliente | undefined, contextoImpresion(), categoriasEnvio ?? [])
      : null

  const imprimirEnvio = () => {
    const html = htmlDelEnvio()
    if (html) abrirYImprimir(html)
  }

  const descargar = async (html: string | null | undefined, nombreArchivo: string) => {
    if (!html) return
    setDescargando(true)
    try {
      await descargarImagen(html, nombreArchivo)
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo descargar la imagen'), variant: 'destructive' })
    } finally {
      setDescargando(false)
    }
  }

  if (isLoading) return <LoadingSpinner className="py-20" />
  if (!cotizacion) return <p className="text-center text-muted-foreground">Cotización no encontrada</p>

  const cliente = cotizacion.cliente as Cliente | undefined
  const cfg = estadoConfig[cotizacion.estado]
  const abonado = saldoInfo?.total_abonado ?? 0
  const saldo = saldoInfo?.saldo ?? cotizacion.total
  const pctAbonado = saldoInfo?.pct_abonado ?? 0
  const anulada = cotizacion.estado === 'anulada'
  // Anulada al quitarla de su envío (actualizar_envio): nunca tuvo cobros.
  const opcionQuitada = anulada && cotizacion.motivo_anulacion === MOTIVO_OPCION_QUITADA
  // Una anulada no tiene nada vigente: su saldo no es una deuda del cliente.
  const liquidada = !anulada && estaLiquidada(saldo)
  const credito = esVentaCredito(cotizacion)
  // Ni una anulada, ni una descartada, ni una venta a crédito le piden anticipo al cliente.
  const pctAnticipo = anulada || cotizacion.estado === 'descartada' || credito ? null : cotizacion.anticipo_solicitado_pct
  const categorias = categoriasEnvio ?? []
  const categoriaActual = categorias.find((c) => c.id === cotizacion.categoria_id) ?? null
  // Opción de un envío por categorías: no se cobra sola, se cobra el pedido.
  const porCategoria = !!cotizacion.categoria_id
  const opcion = textoOpcion(cotizacion, categoriaActual)
  /** "B", o "2B" en un envío por categorías. */
  const codigoDe = (o: Pick<Cotizacion, 'categoria_id' | 'opcion_etiqueta'>) => {
    const cat = categorias.find((c) => c.id === o.categoria_id)
    return cat ? codigoOpcion(cat.orden, o.opcion_etiqueta ?? '') : o.opcion_etiqueta ?? ''
  }
  const hermanas = (opcionesGrupo ?? []).filter((o) => o.id !== cotizacion.id)
  const elegida = (opcionesGrupo ?? []).find((o) => o.estado === 'vendida')
  // Las que el RPC descartará al cobrar el anticipo de esta.
  const aDescartar = hermanas
    .filter((o) => ['borrador', 'enviada', 'vencida', 'aprobada'].includes(o.estado))
    .map((o) => o.opcion_etiqueta ?? '')
  const abierta = cotizacion.estado === 'borrador' || cotizacion.estado === 'enviada'
  const envioCompleto = opcionesImprimibles.length > 1
  // El envío se nombra por su número base: COT-123-B → COT-123.
  const numeroEnvio = numeroBaseEnvio(cotizacion.numero)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button
          data-volver
          variant="ghost"
          size="icon"
          onClick={() => navigate(origen?.desde ?? '/cotizaciones')}
          title={origen ? `Volver a ${origen.desdeEtiqueta}` : 'Volver a cotizaciones'}
          aria-label={origen ? `Volver a ${origen.desdeEtiqueta}` : 'Volver a cotizaciones'}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="whitespace-nowrap text-[22px] font-bold leading-tight tracking-[-0.02em] sm:text-[26px]">{cotizacion.numero}</h2>
            <Badge variant={cfg.variant} className={anulada ? 'px-3 py-1 text-sm' : undefined}>{cfg.label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {opcion && (
              <span className="font-medium text-foreground">
                {opcion}
                {opcionesGrupo && ` (de ${opcionesGrupo.filter((o) => o.estado !== 'anulada').length})`} ·{' '}
              </span>
            )}
            Creada el {formatFechaHora(cotizacion.created_at)}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {/* En el celular solo el ícono: el texto le quitaba el ancho al número y a la fecha. */}
            <Button variant="outline" size="sm" disabled={descargando} className="shrink-0" aria-label="Imprimir o descargar">
              {descargando ? <Loader2 className="h-4 w-4 animate-spin sm:mr-2" /> : <Printer className="h-4 w-4 sm:mr-2" />}
              <span className="hidden sm:inline">{descargando ? 'Generando imagen…' : 'Imprimir / Descargar'}</span>
              <ChevronDown className="ml-1 h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {envioCompleto ? (
              <>
                <DropdownMenuLabel>Todo el envío ({opcionesImprimibles.length} opciones)</DropdownMenuLabel>
                <DropdownMenuItem onClick={imprimirEnvio}>
                  <Printer className="mr-2 h-4 w-4" />
                  Imprimir / PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => descargar(htmlDelEnvio(), `Cotizacion-${numeroEnvio}`)}>
                  <ImageDown className="mr-2 h-4 w-4" />
                  Descargar imagen
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Solo la opción {codigoDe(cotizacion)}</DropdownMenuLabel>
              </>
            ) : null}
            <DropdownMenuItem onClick={imprimir}>
              <Printer className="mr-2 h-4 w-4" />
              Imprimir / PDF
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => descargar(htmlEstaCotizacion(), `Cotizacion-${cotizacion.numero}`)}>
              <ImageDown className="mr-2 h-4 w-4" />
              Descargar imagen
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {credito && !anulada && (
          liquidada ? (
            <Badge variant="outline" className="gap-1" title="Aprobada con pago en $0 y pagada contra su cuenta de cobro">
              <Handshake className="h-3 w-3" />
              Cuenta de cobro{cuentaCobro ? ` ${cuentaCobro.numero}` : ''} pagada
            </Badge>
          ) : (
            <Badge
              variant="warning"
              className="gap-1 px-3 py-1 text-sm"
              title={`Aprobada con pago en $0: el cliente paga contra la cuenta de cobro${
                cuentaCobro ? ` (vence ${textoVenceTrasEntrega(cuentaCobro.dias_plazo).toLowerCase()})` : ''
              }`}
            >
              <Handshake className="h-3.5 w-3.5" />
              Por cobrar{cuentaCobro ? ` · ${cuentaCobro.numero}` : ''} · {formatCOP(saldo)}
              {cotizacion.orden_compra && ` · OC ${cotizacion.orden_compra}`}
            </Badge>
          )
        )}
      </div>

      {cotizacion.pedido_id && (
        <div className="flex items-start gap-2 rounded-md border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          <ListChecks className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {cotizacion.estado === 'aprobada' ? 'El cliente eligió esta opción. ' : 'El cliente no tomó esta opción. '}
            Su elección quedó en el pedido{' '}
            <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => navigate(`/cotizaciones/${cotizacion.pedido_id}`, { state: origen })}>
              {pedido?.numero ?? 'ver pedido'}
            </button>
            , donde se cobra el anticipo.
          </p>
        </div>
      )}

      {cotizacion.estado === 'descartada' && !cotizacion.pedido_id && (
        <div className="flex items-start gap-2 rounded-md border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          <Layers className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {elegida ? (
              <>
                El cliente eligió la{' '}
                <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => navigate(`/cotizaciones/${elegida.id}`, { state: origen })}>
                  {textoOpcion(elegida)} ({elegida.numero})
                </button>
                . Esta opción quedó descartada.
              </>
            ) : (
              'El cliente eligió otra opción de este envío y esta quedó descartada.'
            )}
          </p>
        </div>
      )}

      {eleccion && eleccion.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="h-4 w-4" />
              Elección del cliente
            </CardTitle>
            <p className="text-xs text-muted-foreground">Este pedido reúne las opciones que el cliente eligió de su cotización.</p>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {eleccion.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/cotizaciones/${o.id}`, { state: origen })}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/40"
                  >
                    {o.categoria && <IconoTipoCategoria categoria={o.categoria} className="h-4 w-4 shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{o.categoria?.nombre}</span>
                      <span className="text-muted-foreground"> · {textoOpcion(o)}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{o.numero}</span>
                    </span>
                    <span className="font-mono">{formatCOP(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {opcionesGrupo && (opcionesGrupo.length > 1 || porCategoria) && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4" />
              Opciones de este envío
            </CardTitle>
            {abierta && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/cotizaciones/nueva?agregarA=${cotizacion.id}`)}
                title={categoriaActual ? `La opción nueva entra en "${categoriaActual.nombre}"` : undefined}
              >
                <Plus className="mr-2 h-4 w-4" />
                {categoriaActual ? `Agregar opción a ${categoriaActual.nombre}` : 'Agregar opción'}
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {(categorias.length > 0
              ? categorias.map((cat) => ({ cat, opciones: opcionesGrupo.filter((o) => o.categoria_id === cat.id) }))
              : [{ cat: null, opciones: opcionesGrupo }]
            ).map(({ cat, opciones }) => (
              <div key={cat?.id ?? 'todas'}>
                {cat && (
                  <p
                    className="flex items-center gap-2 border-l-4 border-t bg-muted/30 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide"
                    style={{ borderLeftColor: estiloCategoria(cat).color }}
                  >
                    <IconoTipoCategoria categoria={cat} className="h-3.5 w-3.5" />
                    {cat.nombre}
                  </p>
                )}
                <ul className="divide-y">
                  {opciones.map((o) => {
                    const actual = o.id === cotizacion.id
                    const cfgOpcion = estadoConfig[o.estado]
                    return (
                      <li key={o.id} className={o.estado === 'anulada' && !actual ? 'opacity-60' : undefined}>
                        <button
                          type="button"
                          disabled={actual}
                          onClick={() => navigate(`/cotizaciones/${o.id}`, { state: origen })}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                            actual ? 'bg-primary/5' : 'hover:bg-muted/40'
                          }`}
                        >
                          <span className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-xs font-bold ${
                            actual ? 'bg-primary text-primary-foreground' : 'bg-muted'
                          }`}>
                            {codigoDe(o)}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className={`flex items-center gap-1 ${actual ? 'font-medium' : ''}`}>
                              {o.opcion_nombre || `Opción ${o.opcion_etiqueta}`}
                              {o.recomendada && <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-label="Recomendada" />}
                            </span>
                            <span className="block font-mono text-xs text-muted-foreground">{o.numero}</span>
                          </span>
                          <span className="font-mono">{formatCOP(o.total)}</span>
                          <Badge variant={cfgOpcion.variant}>{cfgOpcion.label}</Badge>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {anulada && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              {opcionQuitada ? 'Opción quitada del envío' : 'Cotización anulada'}
              {cotizacion.anulado_at && ` el ${formatFechaHora(cotizacion.anulado_at)}`}
              {cotizacion.anulado_por_usuario &&
                ` por ${cotizacion.anulado_por_usuario.nombre} ${cotizacion.anulado_por_usuario.apellido}`}
            </p>
            {cotizacion.tipo_anulacion && !opcionQuitada && (
              <p>
                <span className="font-medium">Motivo:</span> {TIPO_ANULACION_LABEL[cotizacion.tipo_anulacion]}
                {cotizacion.motivo_anulacion && ` · ${cotizacion.motivo_anulacion}`}
              </p>
            )}
            <p className="text-xs opacity-80">
              {opcionQuitada
                ? 'Se quitó al editar el envío. Conserva su número, pero ya no se le ofrece al cliente ni se le pueden registrar cobros.'
                : 'Sus cobros quedaron anulados con su reverso en caja. Ya no se le pueden registrar cobros ni editarla.'}
            </p>
          </div>
        </div>
      )}

      {esAdmin && <SolicitudAnticipoPanel cotizacion={cotizacion} />}

      <FacturaElectronicaPanel cotizacion={cotizacion} cliente={cliente ?? null} />


      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Cliente</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {cliente ? (
              <Link
                to={`/clientes/${cliente.id}`}
                title="Ver historial del cliente"
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                {nombreCompleto(cliente)}
              </Link>
            ) : (
              <p className="font-medium">—</p>
            )}
            {cliente?.empresa && <p className="text-muted-foreground">{cliente.empresa}</p>}
            {cliente?.documento && <p className="text-muted-foreground">{etiquetaDocumento(cliente.tipo)} {cliente.documento}</p>}
            {cliente?.telefono && <p>{cliente.telefono}</p>}
            {cliente?.email && <p className="text-muted-foreground">{cliente.email}</p>}
            {cliente?.direccion && <p className="text-muted-foreground">{cliente.direccion}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Detalles</CardTitle></CardHeader>
          <CardContent className="divide-y divide-gris-900/[0.06] text-sm">
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Creación</span><span className="tabular-nums text-gris-900">{formatFechaHora(cotizacion.created_at)}</span></div>
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Emisión</span><span className="tabular-nums text-gris-900">{formatFecha(cotizacion.fecha_emision)}</span></div>
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Vencimiento</span><span className="tabular-nums text-gris-900">{cotizacion.fecha_vencimiento ? formatFecha(cotizacion.fecha_vencimiento) : '—'}</span></div>
            {cotizacion.fecha_aprobacion && (
              <div className="flex justify-between py-1.5"><span className="text-gris-500">Aprobación</span><span className="tabular-nums text-gris-900">{formatFechaHora(cotizacion.fecha_aprobacion)}</span></div>
            )}
            {cotizacion.iva_pct > 0 && <div className="flex justify-between py-1.5"><span className="text-gris-500">IVA</span><span className="tabular-nums text-gris-900">{cotizacion.iva_pct}%</span></div>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Ítems</CardTitle></CardHeader>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Descripción</th>
                <th className="hidden px-4 py-3 text-right sm:table-cell">Cant.</th>
                <th className="hidden px-4 py-3 text-right sm:table-cell">Precio unit.</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {!cotizacion.items?.length && (
                <tr className="border-b">
                  <td colSpan={4} className="px-4 py-6 text-center text-[13px] text-gris-400">Esta cotización no tiene ítems.</td>
                </tr>
              )}
              {cotizacion.items?.map((item) => (
                <tr key={item.id} className="border-b">
                  <td className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <p>{item.descripcion}</p>
                      {esAdmin && esItemConvertible(item) && !!item.descripcion.trim() && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-my-1 h-7 w-7 shrink-0 text-muted-foreground hover:text-primary"
                          title="Guardar como predeterminada"
                          aria-label="Guardar como predeterminada"
                          onClick={() => setNuevaPredeterminada(valoresDesdeItem(item))}
                        >
                          <BookmarkPlus className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <SeccionItemMenu item={item} editable={esAdmin} />
                    {/* En el celular la cantidad y el precio van aquí; sus columnas se esconden. */}
                    <p className="text-xs tabular-nums text-muted-foreground sm:hidden">
                      {formatCantidad(item.cantidad)} × {formatCOP(item.precio_unitario)}
                    </p>
                    {item.ancho_cm && item.alto_cm && <p className="text-xs text-muted-foreground">{item.ancho_cm} × {item.alto_cm} cm</p>}
                    {detalleMedidasPorLado(medidasDeItem(item)) && (
                      <p className="text-xs text-amber-700">{detalleMedidasPorLado(medidasDeItem(item))}</p>
                    )}
                    {item.notas_cotizacion?.trim() && (
                      <p className="mt-1 whitespace-pre-line border-l-2 pl-2 text-xs text-muted-foreground"><TextoConFormato texto={item.notas_cotizacion.trim()} /></p>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 text-right tabular-nums sm:table-cell">{formatCantidad(item.cantidad)}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-right tabular-nums sm:table-cell">{formatCOP(item.precio_unitario)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right align-top font-medium tabular-nums sm:align-middle">{formatCOP(item.precio_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-2 p-4">
            <div className="flex justify-between text-sm"><span>Subtotal</span><span className="font-mono">{formatCOP(cotizacion.subtotal)}</span></div>
            {cotizacion.descuento_pct > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>Descuento ({cotizacion.descuento_pct}%)</span><span className="font-mono">-{formatCOP(cotizacion.subtotal * cotizacion.descuento_pct / 100)}</span></div>}
            {cotizacion.iva_pct > 0 && <div className="flex justify-between text-sm"><span>IVA ({cotizacion.iva_pct}%)</span><span className="font-mono">{formatCOP(cotizacion.total - cotizacion.subtotal * (1 - cotizacion.descuento_pct / 100))}</span></div>}
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span className="text-lg font-bold">Total</span>
              {/* El anticipo va pegado al total: en pantallas angostas baja de línea sin separarse de él. */}
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                {pctAnticipo && (
                  <p className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-1 text-sm font-medium text-primary">
                    <Wallet className="h-4 w-4 shrink-0" />
                    {textoAnticipoSolicitado(pctAnticipo, cotizacion.total)}
                  </p>
                )}
                <span className="font-mono text-lg font-bold text-primary">{formatCOP(cotizacion.total)}</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {orden && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">Orden de trabajo</CardTitle>
            <Button variant="outline" size="sm" onClick={() => navigate(`/ordenes/${orden.id}`)}>
              <ClipboardList className="mr-2 h-4 w-4" />
              Ver orden
            </Button>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="font-mono font-medium">{orden.numero}</span>
            <Badge variant={ESTADOS_ORDEN_CONFIG[orden.estado].variant}>{ESTADOS_ORDEN_CONFIG[orden.estado].label}</Badge>
            {orden.fecha_entrega_estimada && (
              <span className="text-muted-foreground">Entrega estimada: {formatFecha(orden.fecha_entrega_estimada)}</span>
            )}
          </CardContent>
        </Card>
      )}

      {/* 'aprobada' viene de un flujo anterior que creaba la orden sin cobrar:
          esas cotizaciones también necesitan poder cobrar su anticipo aquí. */}
      {(cotizacion.estado === 'vendida' || cotizacion.estado === 'aprobada' || anulada) && !porCategoria && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">Pagos</CardTitle>
            {anulada ? (
              <Badge variant="destructive">Anulada</Badge>
            ) : liquidada ? (
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="h-3 w-3" />
                Pagada completa
              </Badge>
            ) : (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setPagoOpen(true)}>
                  <Wallet className="mr-2 h-4 w-4" />
                  {abonado > 0 || credito ? 'Registrar abono' : 'Registrar anticipo'}
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${liquidada ? 'bg-emerald-500' : 'bg-primary'}`}
                  style={{ width: `${Math.min(100, pctAbonado)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">{Math.round(pctAbonado)}% del total abonado</p>
            </div>

            {credito && !anulada && <CuentaCobroPanel cotizacion={cotizacion} saldo={saldo} esAdmin={esAdmin} />}

            {pagos && pagos.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs font-medium text-muted-foreground">
                    <th className="py-2">Recibo</th>
                    <th className="hidden py-2 sm:table-cell">Fecha</th>
                    <th className="hidden py-2 sm:table-cell">Tipo</th>
                    <th className="hidden py-2 sm:table-cell">Método</th>
                    <th className="hidden py-2 sm:table-cell">Recibió</th>
                    <th className="py-2 text-right">Monto</th>
                    {esAdmin && <th className="py-2" />}
                  </tr>
                </thead>
                <tbody>
                  {pagos.map((pago) => {
                    const anulada = esVentaAnulada(pago)
                    return (
                    <tr
                      key={pago.id}
                      className={`border-b last:border-0 ${anulada ? 'text-muted-foreground' : ''}`}
                    >
                      <td className="py-2">
                        {pago.numero_recibo ? (
                          <AccionesRecibo ventaId={pago.id} numero={pago.numero_recibo} anulado={anulada} />
                        ) : (
                          // Cobro anterior a los recibos: no tiene número.
                          <span className="text-muted-foreground" title="Cobro registrado antes de los recibos de pago">—</span>
                        )}
                        {/* En el celular la fecha, el tipo y el método van aquí; sus columnas se esconden. */}
                        <p className={`text-xs text-muted-foreground sm:hidden ${anulada ? 'line-through' : ''}`}>
                          {formatFechaHora(pago.created_at)} · {TIPO_PAGO_LABEL[pago.tipo]} · {METODO_PAGO_LABEL[pago.metodo_pago]}
                        </p>
                      </td>
                      <td className={`hidden py-2 sm:table-cell ${anulada ? 'line-through' : ''}`}>{formatFechaHora(pago.created_at)}</td>
                      <td className="hidden py-2 sm:table-cell">
                        <span className={anulada ? 'line-through' : ''}>{TIPO_PAGO_LABEL[pago.tipo]}</span>
                        {pago.autorizado_por && (
                          <span className="ml-1 text-xs text-amber-700" title={pago.motivo_autorizacion ?? ''}>
                            (autorizado)
                          </span>
                        )}
                      </td>
                      <td className="hidden py-2 sm:table-cell">{METODO_PAGO_LABEL[pago.metodo_pago]}</td>
                      <td className="hidden py-2 text-muted-foreground sm:table-cell">
                        {pago.usuario ? nombreCompleto(pago.usuario) : '—'}
                      </td>
                      <td className={`whitespace-nowrap py-2 text-right align-top tabular-nums sm:align-middle ${anulada ? 'line-through' : ''}`}>
                        {formatCOP(pago.monto)}
                      </td>
                      {esAdmin && (
                        <td className="py-2 text-right">
                          {!anulada && (
                            <Button size="sm" variant="ghost" onClick={() => setAAnular(pago)}>
                              Anular
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {pagos
              ?.filter(esVentaAnulada)
              .map((pago) => (
                <p key={pago.id} className="text-xs text-muted-foreground">
                  <BadgeAnulada motivo={pago.motivo_anulacion} /> {formatCOP(pago.monto)} del{' '}
                  {formatFechaHora(pago.created_at)}: {pago.motivo_anulacion}
                  {pago.anulado_por_usuario &&
                    ` — ${pago.anulado_por_usuario.nombre} ${pago.anulado_por_usuario.apellido}`}
                  {pago.anulado_at && `, ${formatFechaHora(pago.anulado_at)}`}
                </p>
              ))}

            <div className="space-y-1 border-t pt-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Abonado</span>
                <span className="font-mono">{formatCOP(abonado)}</span>
              </div>
              {anulada ? (
                <div className="flex justify-between font-bold text-muted-foreground">
                  <span>Saldo pendiente</span>
                  <span>Anulada · {formatCOP(0)} vigente</span>
                </div>
              ) : (
                <div className="flex justify-between font-bold">
                  <span>Saldo pendiente</span>
                  <span className={`font-mono ${liquidada ? 'text-emerald-600' : 'text-destructive'}`}>
                    {formatCOP(saldo)}
                  </span>
                </div>
              )}
            </div>

            {!liquidada && !anulada && (
              <p className="text-xs text-muted-foreground">
                {credito
                  ? 'Aprobada con pago en $0: la producción puede avanzar y la orden se entrega con saldo. El cliente paga contra la cuenta de cobro, cuyo plazo empieza a contar el día de la entrega.'
                  : abonado > 0
                  ? 'La producción ya puede avanzar. El cliente tiene plazo hasta el día de la entrega para abonar el saldo: la orden no se entregará mientras quede pendiente.'
                  : 'La producción no puede iniciar hasta cobrar el anticipo.'}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {cotizacion.notas && (
        <Card>
          <CardHeader><CardTitle className="text-base">Notas</CardTitle></CardHeader>
          <CardContent><p className="text-sm text-muted-foreground"><TextoConFormato texto={cotizacion.notas} /></p></CardContent>
        </Card>
      )}

      {/* La fecha de vencimiento es solo para el cliente: la cotización sigue abierta,
          solo se avisa que los precios pudieron cambiar. */}
      {pasoVencimiento(cotizacion) && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            La fecha de vencimiento ({formatFecha(cotizacion.fecha_vencimiento!)}) ya pasó. La cotización sigue abierta:
            puedes editarla y cobrarla, pero revisa los precios antes.
          </div>
        </div>
      )}

      {/* El anticipo solo se cobra sobre una cotización que ya se le pasó al cliente:
          desde 'borrador' el paso obligado es marcarla como enviada. */}
      {(cotizacion.estado === 'borrador' || cotizacion.estado === 'enviada') && (
        <div className="space-y-2">
          {/* En el celular: el botón principal a todo el ancho arriba y los demás debajo,
              repartidos; en escritorio, todos en una fila. */}
          <div className="flex flex-wrap gap-3 [&>button]:flex-1 sm:flex-nowrap sm:[&>button]:flex-none">
            <Button
              variant="outline"
              onClick={() => navigate(`/cotizaciones/${id}/editar`)}
            >
              <Pencil className="mr-2 h-4 w-4" />
              {cotizacion.grupo_id ? 'Editar envío' : 'Editar'}
            </Button>
            {!cotizacion.grupo_id && (
              <Button
                variant="outline"
                onClick={() => navigate(`/cotizaciones/nueva?agregarA=${cotizacion.id}`)}
                title="Crea otra opción para que el cliente compare; esta pasa a ser la opción A"
              >
                <Plus className="mr-2 h-4 w-4" />
                Agregar opción
              </Button>
            )}
            {cotizacion.estado === 'borrador' ? (
              <Button
                className="order-first h-auto min-h-10 !basis-full whitespace-normal py-2 sm:order-none sm:!basis-0 sm:!flex-1"
                onClick={handleMarcarEnviada}
                disabled={cambiarEstado.isPending}
              >
                <Send className="mr-2 h-4 w-4" />
                {cotizacion.grupo_id ? 'Marcar envío como enviado' : 'Marcar como enviada'}
              </Button>
            ) : (
              <Button
                className="order-first h-auto min-h-10 !basis-full whitespace-normal py-2 sm:order-none sm:!basis-0 sm:!flex-1"
                onClick={() => (porCategoria ? setElegirOpen(true) : setPagoOpen(true))}
                disabled={cambiarEstado.isPending}
              >
                <ShoppingCart className="mr-2 h-4 w-4" />
                {porCategoria
                  ? 'Cliente eligió… — Armar pedido'
                  : cotizacion.grupo_id ? 'Cliente eligió esta opción — Registrar anticipo' : 'Cliente aprobó — Registrar anticipo'}
              </Button>
            )}
            <Button
              variant="destructive"
              onClick={handleRechazar}
              disabled={cambiarEstado.isPending}
            >
              <XCircle className="mr-2 h-4 w-4" />
              {cotizacion.grupo_id ? 'Rechazar envío' : 'Rechazar'}
            </Button>
          </div>
          {cotizacion.estado === 'borrador' && (
            <p className="text-xs text-muted-foreground">
              {porCategoria
                ? 'Marca el envío como enviado al cliente para registrar lo que elija de cada categoría.'
                : cotizacion.grupo_id
                ? 'Marca el envío como enviado al cliente para poder registrar el anticipo de la opción que elija.'
                : 'Marca la cotización como enviada al cliente para poder registrar el anticipo.'}
            </p>
          )}
        </div>
      )}

      <RegistrarPagoDialog
        cotizacion={cotizacion}
        open={pagoOpen}
        onOpenChange={setPagoOpen}
        opcionesADescartar={aDescartar}
      />
      {porCategoria && cotizacion.grupo_id && opcionesGrupo && (
        <ElegirOpcionesDialog
          open={elegirOpen}
          onOpenChange={setElegirOpen}
          grupoId={cotizacion.grupo_id}
          categorias={categorias}
          opciones={opcionesGrupo}
          preseleccion={cotizacion.id}
          onPedidoCreado={(p) => {
            setElegirOpen(false)
            setPedidoCreado(p)
          }}
        />
      )}
      {/* Al cerrar el cobro (o cancelarlo) se va al pedido: ahí queda su saldo. */}
      {pedidoCreado && (
        <RegistrarPagoDialog
          cotizacion={pedidoCreado}
          open
          onOpenChange={(abierto) => {
            if (abierto) return
            const destino = pedidoCreado.id
            setPedidoCreado(null)
            navigate(`/cotizaciones/${destino}`, { state: origen })
          }}
        />
      )}
      {/* Acción destructiva al final de la página, como «Eliminar contacto» en Contactos. */}
      {esAdmin && cotizacion.estado === 'vendida' && (
        <div className="flex justify-center border-t border-gris-900/[0.06] pt-4">
          <Button variant="ghost" className="text-apple-rojo hover:bg-apple-rojo/[0.07] hover:text-apple-rojo" onClick={() => setAnularCotizacionOpen(true)}>
            <Ban className="h-4 w-4" />
            Anular cotización
          </Button>
        </div>
      )}
      <AnularVentaDialog venta={aAnular} documento={cotizacion.numero} onClose={() => setAAnular(null)} />
      <PredeterminadaDialog
        open={nuevaPredeterminada !== null}
        onOpenChange={(abierto) => !abierto && setNuevaPredeterminada(null)}
        valoresIniciales={nuevaPredeterminada}
        origen={{ numero: cotizacion.numero, fecha: cotizacion.fecha_emision }}
      />
      <AnularCotizacionDialog
        cotizacion={cotizacion}
        open={anularCotizacionOpen}
        onClose={() => setAnularCotizacionOpen(false)}
      />
    </div>
  )
}
