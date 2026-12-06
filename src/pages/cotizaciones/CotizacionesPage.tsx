import { ListaMovil, FilaMovil } from '@/components/shared/ListaMovil'
import { useMemo, useState } from 'react'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { History, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { useBusquedaProductos, useCotizaciones, useSeccionesCotizaciones } from '@/hooks/useCotizaciones'
import { useRetrasado } from '@/hooks/useRetrasado'
import { useSaldos } from '@/hooks/useVentasCaja'
import { useCartera } from '@/hooks/useCartera'
import { estaLiquidada } from '@/lib/pagos'
import { formatCOP, formatFecha, nombreCompleto } from '@/lib/utils'
import { consecutivoBuscado, ESTADOS_COTIZACION_CONFIG } from '@/lib/cotizaciones'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePestanaUrl } from '@/hooks/usePestanaUrl'
import { OrdenesPage } from '@/pages/ordenes/OrdenesPage'
import { PredeterminadasTab } from './PredeterminadasTab'
import { CarpetasSecciones, EtiquetasSecciones } from './CarpetasSecciones'
import { esFiltroSeccion, seccionBuscada, SECCIONES, type FiltroSeccion } from '@/lib/secciones'
import { useAuth } from '@/hooks/useAuth'
import { claveBorrador, haceCuanto, ultimoGuardado } from '@/lib/borradorCotizacion'

const estadoConfig = ESTADOS_COTIZACION_CONFIG

// Agrupaciones que no son un estado suelto de la tabla, pero sí las que el
// usuario pide desde el dashboard.
const FILTROS_COMPUESTOS: Record<string, string> = {
  pendientes: 'Pendientes',
  por_cobrar: 'Por cobrar',
}

const PESTANAS = ['cotizaciones', 'ordenes', 'predeterminadas'] as const

/** Cotizaciones, las órdenes de trabajo que nacen al aprobarlas y las predeterminadas. */
export function CotizacionesPage() {
  const [pestana, cambiarPestana] = usePestanaUrl(PESTANAS)
  return (
    <Tabs value={pestana} onValueChange={cambiarPestana}>
      <TabsList data-pestanas-flechas>
        <TabsTrigger value="cotizaciones">Cotizaciones</TabsTrigger>
        {/* «de trabajo» sobra en el celular: con tres pestañas la fila no cabía en 375 px. */}
        <TabsTrigger value="ordenes">Órdenes<span className="hidden sm:inline">&nbsp;de trabajo</span></TabsTrigger>
        <TabsTrigger value="predeterminadas">Predeterminadas</TabsTrigger>
      </TabsList>
      <TabsContent value="cotizaciones" className="mt-4">
        <CotizacionesLista />
      </TabsContent>
      <TabsContent value="ordenes" className="mt-4">
        <OrdenesPage />
      </TabsContent>
      <TabsContent value="predeterminadas" className="mt-4">
        <PredeterminadasTab />
      </TabsContent>
    </Tabs>
  )
}

function CotizacionesLista() {
  const navigate = useNavigate()
  // El dashboard entra con ?estado=pendientes o ?estado=por_cobrar.
  const [searchParams, setSearchParams] = useSearchParams()
  const [busqueda, setBusqueda] = useState('')
  // La carpeta va en la URL (?seccion=ventana): al volver del detalle sigue elegida.
  const pedida = searchParams.get('seccion')
  const seccionFiltro: FiltroSeccion = esFiltroSeccion(pedida) ? pedida : 'todas'
  const cambiarSeccion = (filtro: FiltroSeccion) =>
    setSearchParams((actuales) => {
      const nuevos = new URLSearchParams(actuales)
      if (filtro === 'todas') nuevos.delete('seccion')
      else nuevos.set('seccion', filtro)
      return nuevos
    }, { replace: true })
  const [estadoFiltro, setEstadoFiltro] = useState(searchParams.get('estado') ?? 'todos')
  // Una cotización nueva que quedó a medias (respaldada en este navegador).
  const { usuario } = useAuth()
  const [sinTerminar] = useState(() =>
    usuario ? ultimoGuardado(claveBorrador(usuario.empresa_id, usuario.id, { modo: 'nueva' })) : null)

  const { data: cotizaciones, isLoading } = useCotizaciones()
  const { data: saldos } = useSaldos()
  const { data: seccionesPorCotizacion } = useSeccionesCotizaciones()
  // Lo que se busca en los productos de cada cotización (en la base, con 3 letras o más).
  const busquedaProductos = useRetrasado(busqueda.trim())
  const { data: conProducto } = useBusquedaProductos(busquedaProductos)
  // Las aprobadas con pago en $0 que aún se deben: llevan "Por cobrar · CC-…".
  const { data: cartera } = useCartera()
  const porCobrar = useMemo(
    () => new Map((cartera ?? []).filter((f) => f.estado !== 'pagada').map((f) => [f.cotizacion_id, f])),
    [cartera]
  )

  // "18" o "cot18" buscan la COT-00018: esa va primero, antes que los números
  // anteriores (COT-1794…) que por casualidad contienen "18".
  const buscado = consecutivoBuscado(busqueda)
  // «espejos» o «divisiones» también nombran una carpeta.
  const seccionNombrada = seccionBuscada(busqueda)
  const seccionesDe = (id: string) => seccionesPorCotizacion?.get(id)

  // Primero la búsqueda y el estado; la carpeta se aplica después para poder
  // contar cuántas hay en cada una.
  const sinCarpeta = cotizaciones?.filter((c) => {
    const cliente = c.cliente as { nombre: string; apellido: string } | undefined
    const q = busqueda.toLowerCase()
    const coincide =
      (buscado != null && c.consecutivo === buscado) ||
      c.numero.toLowerCase().includes(q) ||
      (c.opcion_nombre?.toLowerCase().includes(q) ?? false) ||
      (cliente ? nombreCompleto(cliente).toLowerCase().includes(q) : false) ||
      (seccionNombrada != null && (seccionesDe(c.id)?.secciones.includes(seccionNombrada) ?? false)) ||
      (busquedaProductos.length >= 3 && (conProducto?.has(c.id) ?? false))
    const saldo = saldos?.get(c.id)
    const coincideEstado =
      estadoFiltro === 'todos' ? true
        // 'Pendientes' es lo mismo que cuenta la métrica del dashboard.
        : estadoFiltro === 'pendientes' ? c.estado === 'borrador' || c.estado === 'enviada'
        // 'Por cobrar' replica el criterio de useCotizacionesMorosas: vendida
        // y con saldo aún abierto.
        : estadoFiltro === 'por_cobrar' ? c.estado === 'vendida' && !!saldo && !estaLiquidada(saldo.saldo)
        : c.estado === estadoFiltro
    return coincide && coincideEstado
  }).sort((a, b) =>
    buscado == null ? 0 : Number(b.consecutivo === buscado) - Number(a.consecutivo === buscado)
  ) ?? []

  // Sin ítems o con alguno que la base no reconoció: «Sin clasificar».
  const estaEnCarpeta = (id: string, filtro: FiltroSeccion) => {
    if (filtro === 'todas') return true
    const info = seccionesDe(id)
    if (filtro === 'sin_clasificar') return !info || info.sin_clasificar
    return info?.secciones.includes(filtro) ?? false
  }

  const filtrosCarpeta: FiltroSeccion[] = ['todas', 'sin_clasificar', ...SECCIONES]
  const conteos = Object.fromEntries(
    filtrosCarpeta.map((f) => [f, sinCarpeta.filter((c) => estaEnCarpeta(c.id, f)).length])
  ) as Record<FiltroSeccion, number>

  const filtradas = sinCarpeta.filter((c) => estaEnCarpeta(c.id, seccionFiltro))

  const pagina = useMostrarMas(filtradas, `${busqueda}|${estadoFiltro}|${seccionFiltro}`)

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 gap-2">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              data-busqueda
              placeholder="Buscar por número, cliente o producto"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={estadoFiltro} onValueChange={setEstadoFiltro}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {Object.entries(FILTROS_COMPUESTOS).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
              {Object.entries(estadoConfig).map(([key, { label }]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => navigate('/cotizaciones/nueva')}>
          <Plus className="mr-2 h-4 w-4" />
          Nueva cotización
        </Button>
      </div>

      {!isLoading && <CarpetasSecciones activa={seccionFiltro} onCambiar={cambiarSeccion} conteos={conteos} />}
      {seccionFiltro === 'sin_clasificar' && usuario?.rol === 'admin' && conteos.sin_clasificar > 0 && (
        <p className="text-sm text-muted-foreground">
          Abre cada una y toca «Sin clasificar» debajo del producto para elegir su carpeta.
        </p>
      )}

      {sinTerminar && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800"
        >
          <History className="h-4 w-4 shrink-0" />
          <span className="flex-1">Tienes una cotización nueva sin terminar ({haceCuanto(sinTerminar)}).</span>
          <Button type="button" variant="outline" size="sm" onClick={() => navigate('/cotizaciones/nueva')}>
            Continuarla
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filtradas.length === 0 ? (
            cotizaciones?.length ? (
              <EmptyState title="Ninguna coincide" description="Prueba con otra búsqueda, otro estado u otra carpeta" />
            ) : (
              <EmptyState title="No hay cotizaciones" description="Crea tu primera cotización" />
            )
          ) : (
            <>
            <ListaMovil>
              {pagina.visibles.map((cot) => {
                const cliente = cot.cliente as { nombre: string; apellido: string } | undefined
                const cfg = estadoConfig[cot.estado]
                return (
                  <FilaMovil
                    key={cot.id}
                    titulo={cliente ? nombreCompleto(cliente) : 'Sin cliente'}
                    subtitulo={
                      <>
                        {`${cot.numero} · ${formatFecha(cot.fecha_emision)}`}
                        <EtiquetasSecciones secciones={seccionesDe(cot.id)?.secciones ?? []} className="mt-0.5" />
                      </>
                    }
                    valor={formatCOP(cot.total)}
                    detalle={<Badge variant={cfg.variant}>{cfg.label}</Badge>}
                    onClick={() => navigate(`/cotizaciones/${cot.id}`)}
                  />
                )
              })}
            </ListaMovil>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Número</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Emitida</th>
                    <th className="px-4 py-3">Vence</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Saldo</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.visibles.map((cot) => {
                    const cliente = cot.cliente as { nombre: string; apellido: string } | undefined
                    const cfg = estadoConfig[cot.estado]
                    const saldo = saldos?.get(cot.id)
                    return (
                      <tr
                        key={cot.id}
                        {...FILA_NAVEGABLE}
                        className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                        onClick={() => navigate(`/cotizaciones/${cot.id}`)}
                      >
                        <td className="px-4 py-3">
                          <span className="font-medium tabular-nums text-gris-900">{cot.numero}</span>
                          {cot.opcion_etiqueta && (
                            <span className="mt-0.5 block text-[11px] text-muted-foreground">
                              Opción {cot.opcion_etiqueta}{cot.opcion_nombre ? ` · ${cot.opcion_nombre}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {cliente ? nombreCompleto(cliente) : '—'}
                          <EtiquetasSecciones secciones={seccionesDe(cot.id)?.secciones ?? []} className="mt-0.5" />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatFecha(cot.fecha_emision)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{cot.fecha_vencimiento ? formatFecha(cot.fecha_vencimiento) : <span className="text-gris-300">—</span>}</td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-gris-900">{formatCOP(cot.total)}</td>
                        <td className="px-4 py-3 text-right">
                          {cot.estado !== 'vendida' || !saldo ? (
                            <span className="text-gris-300">—</span>
                          ) : estaLiquidada(saldo.saldo) ? (
                            <span className="text-[13px] text-apple-verde-texto">Pagada</span>
                          ) : (
                            <span className="tabular-nums text-apple-rojo-texto" title={`${Math.round(saldo.pct_abonado)}% abonado`}>
                              {formatCOP(saldo.saldo)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge variant={cfg.variant}>{cfg.label}</Badge>
                            {porCobrar.has(cot.id) && (
                              <Badge
                                variant={porCobrar.get(cot.id)!.estado === 'vencida' ? 'destructive' : 'warning'}
                                title="Aprobada con pago en $0: se paga contra la cuenta de cobro"
                              >
                                Por cobrar{porCobrar.get(cot.id)!.cuenta_cobro_numero ? ` · ${porCobrar.get(cot.id)!.cuenta_cobro_numero}` : ''}
                              </Badge>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
              <MostrarMas {...pagina} onVerMas={pagina.verMas} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
