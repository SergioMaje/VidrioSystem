import { useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { puedeVer, veDinero } from '@/lib/permisos'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Play, CheckSquare, Truck, Loader2, Printer, Scissors, Calculator, Wallet, AlertCircle, Handshake } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { supabase } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { useCotizacion } from '@/hooks/useCotizaciones'
import { useSaldoCotizacion } from '@/hooks/useVentasCaja'
import { useOrdenMateriales, useCerrarProduccion } from '@/hooks/useOrdenMateriales'
import { useConfiguracionEmpresa, useLogoEmpresaDataUri } from '@/hooks/useConfiguracionEmpresa'
import { avisoLegalHtml, escapar, membreteCss, membreteHtml, paginaCss, papelCss } from '@/lib/documentos'
import { RegistrarPagoDialog } from '@/pages/cotizaciones/RegistrarPagoDialog'
import { MaterialesOrdenPanel } from './MaterialesOrdenPanel'
import { anticipoMinimo, esVentaCredito, estaLiquidada, puedeIniciarProduccion } from '@/lib/pagos'
import { formatCantidad, formatCOP, formatFecha, hoyBogota, mensajeError, nombreCompleto } from '@/lib/utils'
import {
  calcularCortes,
  calcularMateriales,
  detalleMedidasPorLado,
  medidasDeItem,
  nombreColorPerfil,
  nombrePiezaConLado,
} from '@/lib/produccion'
import { lineasDeOpciones, type LineaMaterial } from '@/lib/opciones'
import { componentesEstructurales, materialesDeOrden } from '@/lib/materiales'
import { ESTADOS_ACTIVOS, ESTADOS_ORDEN_CONFIG as estadoConfig } from '@/lib/estadosOrden'
import { ladoCorredizoExterior, textoLadoCorredizo } from '@/lib/lados'
import { PreviewProducto } from '@/pages/productos/PreviewProducto'
import type { OrdenTrabajo, CotizacionItem } from '@/types/database'
import { SeccionItemMenu } from '@/pages/cotizaciones/SeccionItemMenu'
import { TextoConFormato } from '@/components/shared/TextoConFormato'
import { textoConFormatoHtml } from '@/lib/formatoTexto'

const SELECT_ITEMS_PRODUCCION = `
  *,
  referencia:referencias_producto(*, tipo_producto:tipos_producto(*), cortes:referencia_cortes(*)),
  plantilla:plantillas_producto(*, componentes:plantilla_componentes(*, item:items_inventario(*, categoria:categorias(*), unidad_medida:unidades_medida(*))))
`

function detalleProduccion(item: CotizacionItem) {
  const anchoCm = item.ancho_cm ?? 0
  const altoCm = item.alto_cm ?? 0
  const conMedidas = anchoCm > 0 && altoCm > 0
  const medidas = medidasDeItem(item)

  const cortes = conMedidas && item.referencia?.cortes?.length
    ? calcularCortes([...item.referencia.cortes].sort((a, b) => a.orden - b.orden), medidas)
    : []

  const materiales: LineaMaterial[] = conMedidas
    ? [
        ...calcularMateriales(componentesEstructurales(item), medidas, item.cantidad).map((m) => ({
          key: m.id,
          nombre: m.item?.nombre ?? '—',
          simbolo: m.item?.unidad_medida?.simbolo ?? '',
          cantidad: m.cantidad_calculada,
        })),
        ...lineasDeOpciones(item.opciones, medidas, item.cantidad),
      ]
    : []

  return { cortes, materiales }
}

export function OrdenDetalle() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()
  const qc = useQueryClient()

  const { data: orden, isLoading } = useQuery({
    queryKey: ['orden', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('*, cliente:clientes(*)')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data as OrdenTrabajo
    },
    enabled: !!id,
  })

  const { data: itemsCotizacion } = useQuery({
    queryKey: ['orden_items', orden?.cotizacion_id],
    queryFn: async () => {
      if (!orden?.cotizacion_id) return []
      const { data, error } = await supabase
        .from('cotizacion_items')
        .select(SELECT_ITEMS_PRODUCCION)
        .eq('cotizacion_id', orden.cotizacion_id)
        .order('posicion')
      if (error) throw error
      return data as unknown as CotizacionItem[]
    },
    enabled: !!orden?.cotizacion_id,
  })

  // El pago marca los dos extremos del ciclo: el anticipo habilita la producción
  // y el saldo en cero habilita la entrega. Entre medias el cliente abona libre.
  const { data: saldoInfo } = useSaldoCotizacion(orden?.cotizacion_id)
  // Bodega ve si puede producir o entregar, no cuánto pagó el cliente.
  const rol = useAuth().usuario?.rol
  const dinero = veDinero(rol)
  const verCotizacion = puedeVer(rol, 'cotizaciones')
  const { data: cotizacion } = useCotizacion(orden?.cotizacion_id ?? '')
  const [pagoOpen, setPagoOpen] = useState(false)
  const total = saldoInfo?.total ?? 0
  const abonado = saldoInfo?.total_abonado ?? 0
  const saldoPendiente = saldoInfo?.saldo ?? 0
  const pctAbonado = saldoInfo?.pct_abonado ?? 0
  const conCotizacion = !!orden?.cotizacion_id
  // Venta a crédito (pago en $0): produce sin anticipo y se entrega con saldo
  // porque tiene cuenta de cobro. Las reglas viven en validar_avance_orden.
  const credito = esVentaCredito(cotizacion)
  // Mientras el saldo (o la cotización) no haya cargado se asume bloqueado, para
  // no habilitar los botones por un instante antes de saber qué se ha cobrado.
  const sinAnticipo = conCotizacion && !credito && (!saldoInfo || !cotizacion || !puedeIniciarProduccion(abonado, total))
  const bloqueadaPorSaldo = conCotizacion && (!saldoInfo || !estaLiquidada(saldoInfo.saldo))
  const enCurso = orden ? ESTADOS_ACTIVOS.includes(orden.estado) : false

  const { data: materiales } = useOrdenMateriales(orden?.estado === 'en_produccion' ? id : undefined)
  const costosPendientes = (materiales ?? []).filter(
    (m) => m.origen === 'sobre_pedido' && m.costo_unitario_real == null && m.estado !== 'consumido'
  )
  const cerrarProduccion = useCerrarProduccion()
  // Igual que el saldo: se cargan en el render porque imprimir() es sincrono.
  const { data: empresa } = useConfiguracionEmpresa()
  const { data: logoEmpresa } = useLogoEmpresaDataUri()

  // Solo mueve el estado (y arranca el reloj de fechas); el consumo de
  // inventario pasa por cerrarProduccion al llegar a 'lista', nunca aquí.
  const cambiarEstado = useMutation({
    mutationFn: async (nuevoEstado: OrdenTrabajo['estado']) => {
      const updates: Partial<OrdenTrabajo> = { estado: nuevoEstado }
      if (nuevoEstado === 'en_produccion') updates.fecha_inicio = hoyBogota()
      if (nuevoEstado === 'entregada') updates.fecha_entrega_real = hoyBogota()

      const { error } = await supabase.from('ordenes_trabajo').update(updates).eq('id', id!)
      if (error) throw error

      // Al arrancar producción se congela la lista de materiales desde el BOM.
      // Sin esto no hay nada que elegir ni que cerrar más adelante.
      if (nuevoEstado === 'en_produccion') {
        const requeridos = materialesDeOrden(itemsCotizacion ?? [])
        if (requeridos.length > 0) {
          const { error: matError } = await supabase.rpc('registrar_materiales_orden', {
            p_orden_id: id,
            p_materiales: requeridos,
          })
          if (matError) throw matError
        }
      }
    },
    onSuccess: (_data, nuevoEstado) => {
      qc.invalidateQueries({ queryKey: ['orden', id] })
      qc.invalidateQueries({ queryKey: ['ordenes'] })
      qc.invalidateQueries({ queryKey: ['orden_de_cotizacion'] })
      qc.invalidateQueries({ queryKey: ['dashboard_pipeline'] })
      qc.invalidateQueries({ queryKey: ['dashboard_entregas'] })
      if (nuevoEstado === 'en_produccion') {
        qc.invalidateQueries({ queryKey: ['orden_materiales', id] })
      }
      toast({ title: 'Estado actualizado', variant: 'success' })
    },
    // Los triggers de avance explican por qué se rechazó el cambio (falta el
    // anticipo, queda saldo); ese motivo es más útil que un error genérico.
    onError: (err) => toast({ title: mensajeError(err, 'Error al actualizar'), variant: 'destructive' }),
  })

  const onCerrarProduccion = async () => {
    try {
      await cerrarProduccion.mutateAsync(id!)
      toast({ title: 'Producción cerrada: se descontó del inventario', variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al cerrar la producción'), variant: 'destructive' })
    }
  }

  const imprimirFichaProduccion = () => {
    if (!orden || !itemsCotizacion?.length) return
    const cli = orden.cliente as { nombre: string; apellido: string; telefono?: string } | undefined
    // Una sola nota arriba para los ítems sin plantilla, en vez de repetirla en cada uno.
    let hayManuales = false

    const itemsHtml = itemsCotizacion.map((item, idx) => {
      const { cortes, materiales } = detalleProduccion(item)
      const color = nombreColorPerfil(item.color_perfil)
      const ladoTexto = item.referencia?.es_corrediza
        ? textoLadoCorredizo(item.lado_corredizo, item.lado_medicion)
        : null

      const cortesHtml = cortes.length === 0 ? '' : `
        <h3>Medidas de corte</h3>
        <table>
          <thead><tr><th>Pieza</th><th>Cantidad</th><th class="right">Longitud (cm)</th></tr></thead>
          <tbody>
            ${cortes.map((c) => `
              <tr>
                <td>${nombrePiezaConLado(c)}</td>
                <td>${c.cantidad_piezas} ${c.cantidad_piezas === 1 ? 'pieza' : 'piezas'}${item.cantidad > 1 ? ` × ${item.cantidad} und = ${c.cantidad_piezas * item.cantidad}` : ''}</td>
                <td class="right"><strong>${formatCantidad(c.valor_cm, 1)} cm</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`

      const materialesHtml = materiales.length === 0 ? '' : `
        <h3>Materiales</h3>
        <table>
          <thead><tr><th>Material</th><th class="right">Cantidad total</th><th>Unidad</th></tr></thead>
          <tbody>
            ${materiales.map((m) => `
              <tr>
                <td>${m.nombre}</td>
                <td class="right">${formatCantidad(m.cantidad)}</td>
                <td>${m.simbolo || '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`

      if (cortes.length === 0 && materiales.length === 0) hayManuales = true

      // Se reaprovecha el SVG ya montado en la tarjeta del ítem en vez de renderizar
      // uno oculto aparte: así el papel y la pantalla no pueden divergir.
      const svg = document.querySelector(`[data-preview="${item.id}"] svg`)
      const despieceHtml = svg
        ? `<div class="preview">${new XMLSerializer().serializeToString(svg)}</div>`
        : ''

      return `
        <div class="item">
          <div class="item-head">
            <span class="num">${idx + 1}</span>
            <div>
              <p class="desc">${escapar(item.descripcion)}</p>
              <p class="meta">
                ${item.ancho_cm && item.alto_cm ? `${item.ancho_cm} × ${item.alto_cm} cm` : 'Sin medidas'}
                · Cantidad: ${item.cantidad}
                ${color ? ` · Perfil: ${color}` : ''}
                ${item.referencia ? ` · Ref: ${escapar(item.referencia.nombre)}` : ' · <strong>Manual</strong>'}
                ${item.referencia?.es_corrediza && !ladoTexto ? ' · <strong>Corrediza (lado sin registrar)</strong>' : ''}
              </p>
              ${detalleMedidasPorLado(medidasDeItem(item)) ? `<p><span class="lado">Fuera de escuadra — ${detalleMedidasPorLado(medidasDeItem(item))}</span></p>` : ''}
              ${ladoTexto ? `<p><span class="lado">${ladoTexto}</span></p>` : ''}
              ${item.notas ? `<p class="notas">${textoConFormatoHtml(item.notas)}</p>` : ''}
            </div>
          </div>
          ${despieceHtml}
          ${cortesHtml}
          ${materialesHtml}
        </div>`
    }).join('')

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>Ficha de producción ${orden.numero}</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    /* Sin esto el navegador descarta fondos al imprimir y el despiece saldría sin el
       color del perfil, sin los degradados del vidrio y sin el azul de la corredera. */
    body{font-size:11.5px;line-height:1.4;padding:1.3cm}
${membreteCss}
    .head-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 24px;margin-bottom:12px}
    .kv{display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid #e8e8ed}
    .kv span{color:#6e6e73}
    .kv strong{font-weight:600}
    .item{border:1px solid #e8e8ed;border-radius:6px;padding:8px 12px;margin-bottom:8px;page-break-inside:avoid}
    .item-head{display:flex;gap:10px;align-items:flex-start}
    .num{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:#1d1d1f;color:#fff;font-weight:700;font-size:11px;flex-shrink:0}
    .desc{font-weight:700;font-size:12.5px}
    .meta{color:#6e6e73;font-size:11px;margin-top:1px}
    .lado{display:inline-block;margin-top:5px;padding:3px 9px;border:1px solid #86868b;border-radius:4px;color:#1d1d1f;font-size:12px;font-weight:700}
    .notas{color:#424245;font-size:10.5px;margin-top:4px;background:#f5f5f7;border:1px solid #e8e8ed;border-radius:6px;padding:4px 8px}
    .preview{text-align:center;margin:12px 0}
    .preview svg{max-width:100%;height:auto;border:1px solid #e8e8ed;border-radius:6px}
    h3{font-size:10px;text-transform:uppercase;color:#86868b;letter-spacing:.05em;margin:10px 0 6px}
    table{width:100%;border-collapse:collapse}
    th{text-align:left;padding:4px;font-size:10px;text-transform:uppercase;color:#6e6e73;border-bottom:2px solid #e8e8ed}
    td{padding:4px;border-bottom:1px solid #f5f5f7}
    .right{text-align:right}
    .warn{color:#424245;background:#f5f5f7;border:1px solid #e8e8ed;border-radius:6px;padding:6px 10px;font-size:10.5px;margin-bottom:10px}
${papelCss}${paginaCss({ pie: `Ficha de producción ${orden.numero}` })}
  </style>
</head>
<body>
  ${membreteHtml(empresa, logoEmpresa, {
    titulo: 'Ficha de producción',
    numero: orden.numero,
    fecha: `Generada el ${formatFecha(hoyBogota())}`,
  })}
  <div class="head-grid">
    <div class="kv"><span>Cliente</span><strong>${cli ? escapar(nombreCompleto(cli)) : '—'}</strong></div>
    <div class="kv"><span>Teléfono</span><strong>${cli?.telefono ? escapar(cli.telefono) : '—'}</strong></div>
    <div class="kv"><span>Estado</span><strong>${estadoConfig[orden.estado].label}</strong></div>
    <div class="kv"><span>Entrega estimada</span><strong>${orden.fecha_entrega_estimada ? formatFecha(orden.fecha_entrega_estimada) : '—'}</strong></div>
  </div>
  ${hayManuales ? '<p class="warn">Los ítems marcados <strong>Manual</strong> no tienen despiece ni lista de materiales: tomar las medidas de corte y descontar los materiales a mano.</p>' : ''}
  ${itemsHtml}
  ${avisoLegalHtml('interno')}
</body>
</html>`

    const win = window.open('', '_blank')
    if (!win) return
    win.document.write(html)
    win.document.close()
    win.focus()
    setTimeout(() => win.print(), 400)
  }

  if (isLoading) return <LoadingSpinner className="py-20" />
  if (!orden) return <p className="text-center text-muted-foreground">Orden no encontrada</p>

  const cliente = orden.cliente as { nombre: string; apellido: string; telefono?: string; email?: string } | undefined
  const cfg = estadoConfig[orden.estado]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button data-volver variant="ghost" size="icon" className="shrink-0" onClick={() => navigate('/ordenes')} aria-label="Volver a las órdenes">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-xl font-bold">{orden.numero}</h2>
            <Badge variant={cfg.variant}>{cfg.label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Creada el {formatFecha(orden.created_at)}
            {cotizacion && (
              <>
                {' · Cotización '}
                {verCotizacion ? (
                  <Link to={`/cotizaciones/${cotizacion.id}`} className="whitespace-nowrap font-medium text-primary hover:underline">
                    {cotizacion.numero}
                  </Link>
                ) : (
                  <span className="whitespace-nowrap font-medium">{cotizacion.numero}</span>
                )}
              </>
            )}
          </p>
        </div>
        {itemsCotizacion && itemsCotizacion.length > 0 && (
          // En el celular solo el ícono, como «Imprimir» en la cotización.
          <Button variant="outline" size="sm" className="shrink-0" onClick={imprimirFichaProduccion} aria-label="Ficha de producción" title="Ficha de producción">
            <Printer className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Ficha de producción</span>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Cliente</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-medium">{cliente ? nombreCompleto(cliente) : '—'}</p>
            {cliente?.telefono && <p>{cliente.telefono}</p>}
            {cliente?.email && <p className="text-muted-foreground">{cliente.email}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Fechas</CardTitle></CardHeader>
          <CardContent className="divide-y divide-gris-900/[0.06] text-sm">
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Inicio</span><span className="tabular-nums text-gris-900">{orden.fecha_inicio ? formatFecha(orden.fecha_inicio) : 'Pendiente'}</span></div>
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Entrega estimada</span><span className="tabular-nums text-gris-900">{orden.fecha_entrega_estimada ? formatFecha(orden.fecha_entrega_estimada) : '—'}</span></div>
            <div className="flex justify-between py-1.5"><span className="text-gris-500">Entrega real</span><span className="tabular-nums text-gris-900">{orden.fecha_entrega_real ? formatFecha(orden.fecha_entrega_real) : '—'}</span></div>
          </CardContent>
        </Card>
      </div>

      {itemsCotizacion && itemsCotizacion.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-base font-semibold">Ítems a producir</h3>
          {/* El aviso de ítems manuales va una sola vez, no repetido en cada tarjeta. */}
          {(() => {
            const manuales = itemsCotizacion.filter((i) => {
              const d = detalleProduccion(i)
              return d.cortes.length === 0 && d.materiales.length === 0
            }).length
            return manuales > 0 ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-800">
                {manuales === itemsCotizacion.length
                  ? 'Todos los ítems son manuales'
                  : `${manuales} de ${itemsCotizacion.length} ítems son manuales`}
                : sin despiece ni lista de materiales. Tomar las medidas de corte y descontar los materiales a mano.
              </p>
            ) : null
          })()}
          {itemsCotizacion.map((item, idx) => {
            const { cortes, materiales } = detalleProduccion(item)
            const color = nombreColorPerfil(item.color_perfil)
            // El marco de referencia viaja siempre con el lado: un "Derecha" suelto
            // reintroduciría la ambigüedad que este dato existe para eliminar.
            const ladoTexto = item.referencia?.es_corrediza
              ? textoLadoCorredizo(item.lado_corredizo, item.lado_medicion)
              : null
            const ladoVista = ladoCorredizoExterior(item.lado_corredizo, item.lado_medicion)
            const dibujable = !!item.referencia && !!item.ancho_cm && !!item.alto_cm
            return (
              <Card key={item.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {idx + 1}
                    </span>
                    <div className="flex-1 space-y-1">
                      <CardTitle className="text-sm leading-snug">{item.descripcion}</CardTitle>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <SeccionItemMenu item={item} editable={false} />
                        <span>{item.ancho_cm && item.alto_cm ? `${item.ancho_cm} × ${item.alto_cm} cm` : 'Sin medidas'}</span>
                        <span>Cantidad: <span className="font-mono font-semibold text-foreground">{item.cantidad}</span></span>
                        {color && (
                          <span className="flex items-center gap-1.5">
                            {item.color_perfil && (
                              <span className="h-3 w-3 rounded-full border" style={{ backgroundColor: item.color_perfil }} />
                            )}
                            Perfil: {color}
                          </span>
                        )}
                        {item.referencia
                          ? <Badge variant="outline" className="text-xs">{item.referencia.nombre}</Badge>
                          : (
                            <Badge variant="warning" className="text-xs">Manual</Badge>
                          )}
                        {item.referencia?.es_corrediza && (
                          ladoTexto
                            ? <Badge className="text-xs">{ladoTexto}</Badge>
                            : (
                              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-xs text-amber-800">
                                Corrediza — lado sin registrar
                              </Badge>
                            )
                        )}
                      </div>
                      {detalleMedidasPorLado(medidasDeItem(item)) && (
                        <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                          Fuera de escuadra — {detalleMedidasPorLado(medidasDeItem(item))}
                        </p>
                      )}
                      {item.notas && (
                        <p className="rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground"><TextoConFormato texto={item.notas} /></p>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className={cortes.length === 0 && materiales.length === 0 ? 'hidden' : 'space-y-4'}>
                  {cortes.length === 0 && materiales.length === 0 ? null : (
                    <>
                      {dibujable && (
                        <div className="flex justify-center" data-preview={item.id}>
                          <PreviewProducto
                            tipo={item.referencia!.tipo_producto?.nombre ?? 'ventana'}
                            anchoCm={item.ancho_cm!}
                            altoCm={item.alto_cm!}
                            colorPerfil={item.color_perfil ?? undefined}
                            // Sin lado registrado, ladoCorredizoExterior devuelve null y el
                            // default del preview ('derecha') imprimiría una afirmación falsa
                            // en el papel del taller. Mejor no dibujar F/C: la advertencia la
                            // da el badge ámbar "Corrediza — lado sin registrar".
                            esCorrediza={!!item.referencia!.es_corrediza && !!ladoVista}
                            ladoCorredizoVista={ladoVista ?? undefined}
                            cortes={cortes}
                            medidas={medidasDeItem(item)}
                          />
                        </div>
                      )}
                      {cortes.length > 0 && (
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <Scissors className="h-3.5 w-3.5" />
                            Medidas de corte
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {cortes.map((c) => (
                              <div key={c.key} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                                <div>
                                  <p className="font-medium">{nombrePiezaConLado(c)}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {c.cantidad_piezas} {c.cantidad_piezas === 1 ? 'pieza' : 'piezas'}
                                    {item.cantidad > 1 && ` × ${item.cantidad} und = ${c.cantidad_piezas * item.cantidad}`}
                                  </p>
                                </div>
                                <span className="font-mono font-semibold">{formatCantidad(c.valor_cm, 1)} cm</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {materiales.length > 0 && (
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <Calculator className="h-3.5 w-3.5" />
                            Materiales (total × {item.cantidad} {item.cantidad === 1 ? 'unidad' : 'unidades'})
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {materiales.map((m) => (
                              <div key={m.key} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                                <p className="font-medium">{m.nombre}</p>
                                <span className="font-mono text-muted-foreground">
                                  {formatCantidad(m.cantidad)} {m.simbolo}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {orden.estado === 'en_produccion' && <MaterialesOrdenPanel ordenId={orden.id} estado={orden.estado} />}

      {orden.notas && (
        <Card>
          <CardHeader><CardTitle className="text-base">Notas</CardTitle></CardHeader>
          <CardContent><p className="text-sm text-muted-foreground"><TextoConFormato texto={orden.notas} /></p></CardContent>
        </Card>
      )}

      {/* El cobro acompaña toda la producción, no solo el momento de entregar:
          el cliente tiene plazo hasta la entrega para terminar de abonar. */}
      {dinero && conCotizacion && enCurso && saldoInfo && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">Pagos</CardTitle>
            {estaLiquidada(saldoPendiente) ? (
              <Badge variant="success">Pagada completa</Badge>
            ) : (
              <Button size="sm" onClick={() => setPagoOpen(true)} disabled={!cotizacion}>
                <Wallet className="mr-2 h-4 w-4" />
                {sinAnticipo ? 'Cobrar anticipo' : 'Registrar abono'}
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${estaLiquidada(saldoPendiente) ? 'bg-emerald-500' : 'bg-primary'}`}
                  style={{ width: `${Math.min(100, pctAbonado)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">{Math.round(pctAbonado)}% del total abonado</p>
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Abonado</span>
                <span className="font-mono">{formatCOP(abonado)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Saldo pendiente</span>
                <span className={`font-mono ${estaLiquidada(saldoPendiente) ? 'text-emerald-600' : 'text-destructive'}`}>
                  {formatCOP(saldoPendiente)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Separator />

      <div className="flex flex-wrap gap-3">
        {orden.estado === 'pendiente' && (
          <Button
            onClick={() => cambiarEstado.mutate('en_produccion')}
            disabled={cambiarEstado.isPending || sinAnticipo}
          >
            {cambiarEstado.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
            Iniciar producción
          </Button>
        )}
        {orden.estado === 'en_produccion' && (
          <Button onClick={onCerrarProduccion} disabled={cerrarProduccion.isPending || costosPendientes.length > 0}>
            {cerrarProduccion.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckSquare className="mr-2 h-4 w-4" />}
            Cerrar producción
          </Button>
        )}
        {orden.estado === 'lista' && (
          <Button
            onClick={() => cambiarEstado.mutate('entregada')}
            // A crédito se entrega con saldo; si su cuenta de cobro se anuló, la
            // base lo rechaza con el motivo.
            disabled={cambiarEstado.isPending || (bloqueadaPorSaldo && !credito)}
          >
            {cambiarEstado.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Truck className="mr-2 h-4 w-4" />}
            Marcar como entregada
          </Button>
        )}
      </div>

      {orden.estado === 'pendiente' && sinAnticipo && saldoInfo && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            No se puede iniciar producción: falta cobrar el anticipo
            {dinero && <> (mínimo <strong className="font-mono">{formatCOP(anticipoMinimo(total))}</strong>)</>}.
            Con el anticipo registrado el taller ya puede arrancar.
          </div>
        </div>
      )}

      {/* Espejo del bloqueo real: el trigger de la base es la garantía, esto solo
          evita el viaje al servidor para descubrir el mismo mensaje. */}
      {orden.estado === 'en_produccion' && costosPendientes.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            No se puede cerrar la producción: falta registrar el costo de{' '}
            <strong>{costosPendientes.map((m) => m.item?.nombre ?? '—').join(', ')}</strong>.
          </div>
        </div>
      )}

      {credito && enCurso && bloqueadaPorSaldo && saldoInfo && (
        <div className="flex items-start gap-2 rounded-md border px-4 py-3 text-sm text-muted-foreground">
          <Handshake className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            Venta a crédito: se produce sin anticipo y se entrega contra la cuenta de cobro
            {dinero && <> (<strong className="font-mono text-foreground">{formatCOP(saldoPendiente)}</strong> por cobrar)</>}.
            {dinero && ' Su plazo de pago empieza a contar el día de la entrega.'}
          </div>
        </div>
      )}

      {orden.estado === 'en_produccion' && bloqueadaPorSaldo && saldoInfo && !credito && (
        <div className="flex items-start gap-2 rounded-md border px-4 py-3 text-sm text-muted-foreground">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            {dinero ? <>Quedan <strong className="font-mono text-foreground">{formatCOP(saldoPendiente)}</strong> por cobrar.</> : 'Falta que el cliente termine de pagar.'}
            {' '}El cliente puede abonar hasta el día de la entrega, pero la orden no se entregará con saldo pendiente.
          </div>
        </div>
      )}

      {orden.estado === 'lista' && bloqueadaPorSaldo && saldoInfo && !credito && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            {dinero ? (
              <>
                No se puede entregar: quedan <strong className="font-mono">{formatCOP(saldoPendiente)}</strong> por cobrar.
                Registra el pago final para poder marcar la orden como entregada.
              </>
            ) : (
              'No se puede entregar todavía: falta que el cliente termine de pagar en caja.'
            )}
          </div>
        </div>
      )}

      {cotizacion && (
        <RegistrarPagoDialog
          cotizacion={cotizacion}
          open={pagoOpen}
          onOpenChange={setPagoOpen}
        />
      )}
    </div>
  )
}
