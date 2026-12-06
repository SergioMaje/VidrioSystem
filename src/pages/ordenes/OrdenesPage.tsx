import { ListaMovil, FilaMovil } from '@/components/shared/ListaMovil'
import { FiltroYBusqueda } from '@/components/shared/FiltroYBusqueda'
import { useState } from 'react'
import { traerTodo } from '@/lib/traerTodo'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { supabase } from '@/lib/supabase'
import { useSaldos } from '@/hooks/useVentasCaja'
import { esVentaCredito, estaLiquidada, puedeIniciarProduccion } from '@/lib/pagos'
import { formatCOP, formatFecha, nombreCompleto } from '@/lib/utils'
import { veDinero } from '@/lib/permisos'
import { useAuth } from '@/hooks/useAuth'
import { ESTADOS_ORDEN_CONFIG as estadoConfig } from '@/lib/estadosOrden'
import type { CondicionPago, OrdenTrabajo } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import { useBusquedaProductos, useSeccionesCotizaciones } from '@/hooks/useCotizaciones'
import { useCarpetaUrl } from '@/hooks/useCarpetaUrl'
import { useRetrasado } from '@/hooks/useRetrasado'
import { repartirEnCarpetas, seccionBuscada } from '@/lib/secciones'
import { CarpetasSecciones, EtiquetasSecciones } from '@/pages/cotizaciones/CarpetasSecciones'

export function OrdenesPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // Bodega ve si la orden tiene el anticipo (para no empezar sin él), no cuánto se debe.
  const dinero = veDinero(useAuth().usuario?.rol)
  const [busqueda, setBusqueda] = useState('')
  const [estadoFiltro, setEstadoFiltro] = useState(searchParams.get('estado') ?? 'todos')
  // Las mismas carpetas que las cotizaciones: la orden toma las de su cotización.
  const [carpeta, cambiarCarpeta] = useCarpetaUrl()

  const { data: ordenes, isLoading } = useQuery({
    queryKey: ['ordenes'],
    queryFn: async () => {
      const data = await traerTodo((d, h) => supabase
        .from('ordenes_trabajo')
        .select('*, cliente:clientes(nombre, apellido), cotizacion:cotizaciones(condicion_pago)')
        .order('created_at', { ascending: false })
        .order('id')
        .range(d, h))
      return data as unknown as (OrdenTrabajo & { cotizacion: { condicion_pago: CondicionPago } | null })[]
    },
  })

  // Los saldos vienen de una vista sin FK, así que se cruzan en memoria — igual
  // que en el listado de cotizaciones.
  const { data: saldos } = useSaldos()
  const { data: seccionesPorCotizacion } = useSeccionesCotizaciones()
  // Lo que se busca en los productos de la cotización de cada orden (3 letras o más).
  const busquedaProductos = useRetrasado(busqueda.trim())
  const { data: conProducto } = useBusquedaProductos(busquedaProductos)
  const seccionNombrada = seccionBuscada(busqueda)
  const seccionesDe = (o: OrdenTrabajo) => (o.cotizacion_id ? seccionesPorCotizacion?.get(o.cotizacion_id)?.secciones : undefined) ?? []

  // Primero la búsqueda y el estado; la carpeta después, para contar cuántas hay en cada una.
  const sinCarpeta = ordenes?.filter((o) => {
    const cliente = o.cliente as { nombre: string; apellido: string } | undefined
    const q = busqueda.toLowerCase()
    const coincide =
      o.numero.toLowerCase().includes(q) ||
      (cliente ? nombreCompleto(cliente).toLowerCase().includes(q) : false) ||
      (seccionNombrada != null && seccionesDe(o).includes(seccionNombrada)) ||
      (busquedaProductos.length >= 3 && !!o.cotizacion_id && (conProducto?.has(o.cotizacion_id) ?? false))
    const coincideEstado = estadoFiltro === 'todos' || o.estado === estadoFiltro
    return coincide && coincideEstado
  }) ?? []

  const { conteos, filtradas } = repartirEnCarpetas(sinCarpeta, (o) => o.cotizacion_id, seccionesPorCotizacion, carpeta)

  const pagina = useMostrarMas(filtradas, `${busqueda}|${estadoFiltro}|${carpeta}`)

  return (
    <div className="space-y-4">
      <FiltroYBusqueda
        busqueda={busqueda}
        onBusqueda={setBusqueda}
        placeholder="Buscar por número, cliente o producto"
        grupos={[{
          valor: estadoFiltro,
          todas: 'todos',
          onCambio: setEstadoFiltro,
          opciones: [
            { valor: 'todos', etiqueta: 'Todos los estados' },
            ...Object.entries(estadoConfig).map(([valor, { label }]) => ({ valor, etiqueta: label })),
          ],
        }]}
      />

      {!isLoading && <CarpetasSecciones activa={carpeta} onCambiar={cambiarCarpeta} conteos={conteos} />}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filtradas.length === 0 ? (
            ordenes && ordenes.length > 0
              ? <EmptyState title="Ninguna coincide" description="Prueba con otra búsqueda, otro estado u otra carpeta" />
              : <EmptyState title="No hay órdenes" description="Las órdenes se crean al aprobar cotizaciones" />
          ) : (
            <>
            <ListaMovil>
              {pagina.visibles.map((orden) => {
                const cliente = orden.cliente as { nombre: string; apellido: string } | undefined
                const cfg = estadoConfig[orden.estado]
                const saldo = orden.cotizacion_id ? saldos?.get(orden.cotizacion_id) : undefined
                return (
                  <FilaMovil
                    key={orden.id}
                    titulo={cliente ? nombreCompleto(cliente) : 'Sin cliente'}
                    subtitulo={
                      <>
                        {`${orden.numero}${orden.fecha_entrega_estimada ? ` · entrega ${formatFecha(orden.fecha_entrega_estimada)}` : ''}`}
                        <EtiquetasSecciones secciones={seccionesDe(orden)} className="mt-0.5" />
                      </>
                    }
                    valor={<Badge variant={cfg.variant}>{cfg.label}</Badge>}
                    detalle={
                      !saldo ? null
                      : !dinero ? (
                        orden.estado === 'pendiente' && !esVentaCredito(orden.cotizacion) && !puedeIniciarProduccion(saldo.total_abonado, saldo.total)
                          ? <span className="text-apple-naranja-texto">Sin anticipo</span> : null
                      )
                      : estaLiquidada(saldo.saldo) ? <span className="text-apple-verde-texto">Pagada</span>
                      : <span className="tabular-nums text-apple-naranja-texto">{formatCOP(saldo.saldo)}</span>
                    }
                    onClick={() => navigate(`/ordenes/${orden.id}`)}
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
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Inicio</th>
                    <th className="px-4 py-3">Entrega</th>
                    <th className="px-4 py-3 text-right">{dinero ? 'Saldo' : 'Anticipo'}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.visibles.map((orden) => {
                    const cliente = orden.cliente as { nombre: string; apellido: string } | undefined
                    const cfg = estadoConfig[orden.estado]
                    const saldo = orden.cotizacion_id ? saldos?.get(orden.cotizacion_id) : undefined
                    const credito = esVentaCredito(orden.cotizacion)
                    // Sin el anticipo cobrado el taller no debería tomar la orden
                    // (salvo una venta a crédito, que no lo pide).
                    const sinAnticipo = !!saldo && !credito && !puedeIniciarProduccion(saldo.total_abonado, saldo.total)
                    return (
                      <tr
                        key={orden.id}
                        {...FILA_NAVEGABLE}
                        className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                        onClick={() => navigate(`/ordenes/${orden.id}`)}
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-gris-900">{orden.numero}</td>
                        <td className="max-w-[16rem] px-4 py-3">
                          <span className="block truncate">{cliente ? nombreCompleto(cliente) : '—'}</span>
                          <EtiquetasSecciones secciones={seccionesDe(orden)} className="mt-0.5" />
                        </td>
                        <td className="px-4 py-3"><Badge variant={cfg.variant}>{cfg.label}</Badge></td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{orden.fecha_inicio ? formatFecha(orden.fecha_inicio) : '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{orden.fecha_entrega_estimada ? formatFecha(orden.fecha_entrega_estimada) : '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {!saldo ? (
                            <span className="text-muted-foreground">—</span>
                          ) : !dinero ? (
                            orden.estado !== 'pendiente' ? <span className="text-muted-foreground">—</span>
                            : sinAnticipo ? <Badge variant="destructive">Sin anticipo</Badge>
                            : <span className="text-[13px] text-apple-verde-texto">{credito ? 'Crédito' : 'Puede empezar'}</span>
                          ) : sinAnticipo ? (
                            <Badge variant="destructive">Sin anticipo</Badge>
                          ) : estaLiquidada(saldo.saldo) ? (
                            <span className="text-[13px] text-apple-verde-texto">Pagada</span>
                          ) : (
                            <span className="inline-flex items-center gap-2">
                              {credito && <Badge variant="outline">Crédito</Badge>}
                              <span className="tabular-nums text-apple-naranja-texto">{formatCOP(saldo.saldo)}</span>
                            </span>
                          )}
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
