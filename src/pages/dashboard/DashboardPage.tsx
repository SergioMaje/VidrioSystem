import { useMemo } from 'react'
import { traerTodo } from '@/lib/traerTodo'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, TrendingUp, Users, Factory, Truck, Wallet, ChevronRight, Check } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { expirarCotizacionesVencidas } from '@/hooks/useCotizaciones'
import { useCotizacionesMorosas } from '@/hooks/useVentasCaja'
import { useCartera } from '@/hooks/useCartera'
import { useVentasPorDesembolsar } from '@/hooks/useFinancieras'
import { supabase } from '@/lib/supabase'
import { getSaludo, formatFecha, formatCantidad, formatCOP, diasHasta, nombreCompleto } from '@/lib/utils'
import { ESTADOS_ORDEN_CONFIG, ESTADOS_ACTIVOS } from '@/lib/estadosOrden'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import type { OrdenTrabajo } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'

const MESES_ESP = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

type StockBajoItem = { id: string; nombre: string; stock_actual: number; stock_minimo: number; unidad_medida: { simbolo: string } | null }
type PipelineConteo = Record<OrdenTrabajo['estado'], number> & { entregadasMes: number }

export function DashboardPage() {
  const navigate = useNavigate()
  const { usuario } = useAuth()

  const { data: totalItems } = useQuery({
    queryKey: ['dashboard_total_items'],
    queryFn: async () => {
      const { count } = await supabase.from('items_inventario').select('*', { count: 'exact', head: true }).eq('activo', true)
      return count ?? 0
    },
  })

  const { data: stockBajo } = useQuery({
    queryKey: ['dashboard_stock_bajo'],
    queryFn: async () => {
      // PostgREST no soporta comparar dos columnas entre sí en el query string,
      // así que se filtra en el cliente sobre los items activos.
      const data = (await traerTodo((d, h) => supabase
        .from('items_inventario')
        .select('id, nombre, stock_actual, stock_minimo, unidad_medida:unidades_medida(simbolo)')
        .eq('activo', true)
        .order('id')
        .range(d, h))) as unknown as StockBajoItem[]
      const bajos = (data ?? [] as StockBajoItem[])
        .filter((item) => item.stock_actual <= item.stock_minimo)
        .sort((a, b) => a.stock_actual - b.stock_actual)
      // `total` alimenta la métrica y `top` la lista de alertas: recortar antes
      // dejaba la tarjeta clavada en 5 aunque faltaran muchos más items.
      return { total: bajos.length, agotados: bajos.filter((i) => i.stock_actual <= 0).length, top: bajos.slice(0, 5) }
    },
  })

  const { data: cotizacionesPendientes } = useQuery({
    queryKey: ['dashboard_cotizaciones'],
    queryFn: async () => {
      await expirarCotizacionesVencidas()
      // Se cuentan envíos, no filas: un envío con tres opciones es una sola
      // cotización pendiente para el cliente.
      const data = await traerTodo((d, h) => supabase
        .from('cotizaciones')
        .select('id, grupo_id')
        .in('estado', ['borrador', 'enviada'])
        .order('id')
        .range(d, h))
      return new Set((data as { id: string; grupo_id: string | null }[]).map((c) => c.grupo_id ?? c.id)).size
    },
  })

  const { data: pipeline } = useQuery({
    queryKey: ['dashboard_pipeline'],
    queryFn: async (): Promise<PipelineConteo> => {
      const inicioMes = new Date()
      inicioMes.setDate(1)
      const inicioMesStr = inicioMes.toISOString().split('T')[0]

      const [pendiente, enProduccion, lista, entregadasMes] = await Promise.all([
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'pendiente'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'en_produccion'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'lista'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'entregada').gte('fecha_entrega_real', inicioMesStr),
      ])

      return {
        pendiente: pendiente.count ?? 0,
        en_produccion: enProduccion.count ?? 0,
        lista: lista.count ?? 0,
        entregada: 0,
        cancelada: 0,
        entregadasMes: entregadasMes.count ?? 0,
      }
    },
  })

  const { data: entregas } = useQuery({
    queryKey: ['dashboard_entregas'],
    queryFn: async () => {
      const { data } = await supabase
        .from('ordenes_trabajo')
        .select('*, cliente:clientes(nombre, apellido)')
        .in('estado', ESTADOS_ACTIVOS)
        .order('fecha_entrega_estimada', { ascending: true, nullsFirst: false })
        .limit(6)
      return data as OrdenTrabajo[]
    },
  })

  const { data: datosGrafico } = useQuery({
    queryKey: ['dashboard_grafico'],
    queryFn: async () => {
      const hace5Meses = new Date()
      hace5Meses.setMonth(hace5Meses.getMonth() - 5)
      hace5Meses.setDate(1)
      const desde = hace5Meses.toISOString().split('T')[0]

      const [cots, ords] = await Promise.all([
        traerTodo((d, h) => supabase.from('cotizaciones').select('created_at').gte('created_at', desde).order('id').range(d, h)),
        traerTodo((d, h) => supabase.from('ordenes_trabajo').select('created_at').gte('created_at', desde).order('id').range(d, h)),
      ])

      const meses: { mes: string; key: string; cotizaciones: number; ordenes: number }[] = []
      for (let i = 5; i >= 0; i--) {
        const d = new Date()
        d.setMonth(d.getMonth() - i)
        meses.push({
          mes: MESES_ESP[d.getMonth()],
          key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
          cotizaciones: 0,
          ordenes: 0,
        })
      }

      for (const cot of cots ?? []) {
        const key = (cot.created_at as string).slice(0, 7)
        const mes = meses.find((m) => m.key === key)
        if (mes) mes.cotizaciones++
      }
      for (const ord of ords ?? []) {
        const key = (ord.created_at as string).slice(0, 7)
        const mes = meses.find((m) => m.key === key)
        if (mes) mes.ordenes++
      }

      return meses
    },
  })

  const { data: topClientes } = useQuery({
    queryKey: ['dashboard_top_clientes'],
    queryFn: async () => {
      const data = await traerTodo((d, h) => supabase
        .from('cotizaciones')
        .select('cliente_id, total, cliente:clientes(nombre, apellido)')
        .eq('estado', 'vendida')
        .order('id')
        .range(d, h))

      if (!data) return []

      const map = new Map<string, { nombre: string; total: number; cotizaciones: number }>()
      for (const cot of data) {
        const cliente = cot.cliente as unknown as { nombre: string; apellido: string } | null
        if (!cot.cliente_id || !cliente) continue
        const existing = map.get(cot.cliente_id)
        if (existing) {
          existing.total += cot.total ?? 0
          existing.cotizaciones++
        } else {
          map.set(cot.cliente_id, {
            nombre: nombreCompleto(cliente),
            total: cot.total ?? 0,
            cotizaciones: 1,
          })
        }
      }

      return Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 5)
    },
  })

  const { data: morosas } = useCotizacionesMorosas()

  const carteraTotal = useMemo(
    () => (morosas ?? []).reduce((suma, m) => suma + m.saldo, 0),
    [morosas]
  )

  // Separado de la cartera de clientes: estas ventas ya están pagadas por el
  // cliente, lo que falta es que la financiera desembolse.
  const { data: porDesembolsar } = useVentasPorDesembolsar()
  const totalPorDesembolsar = useMemo(
    () => (porDesembolsar ?? []).reduce((suma, v) => suma + v.monto, 0),
    [porDesembolsar]
  )

  // Ventas a crédito (empresas que pagan contra cuenta de cobro).
  const { data: cartera } = useCartera()
  const creditoPorCobrar = useMemo(
    () => (cartera ?? []).filter((f) => f.estado !== 'pagada').reduce((suma, f) => suma + f.saldo, 0),
    [cartera]
  )
  const creditoVencidas = (cartera ?? []).filter((f) => f.estado === 'vencida').length

  // Se elige una vez al entrar (cuando llega el nombre): no cambia con cada recarga de datos.
  const nombre = usuario?.nombre
  const saludo = useMemo(() => (nombre ? getSaludo(nombre) : 'Hola'), [nombre])

  // `to` deja cada métrica en su listado con el filtro ya aplicado, para que el
  // número de la tarjeta y el de la página coincidan.
  const metricas: { label: string; value: string | number; to: string; alerta?: boolean }[] = [
    { label: 'Materiales en inventario', value: totalItems ?? 0, to: '/inventario' },
    { label: 'Materiales por agotarse', value: stockBajo?.total ?? 0, to: '/inventario?stock=bajo', alerta: (stockBajo?.total ?? 0) > 0 },
    { label: 'Cotizaciones pendientes', value: cotizacionesPendientes ?? 0, to: '/cotizaciones?estado=pendientes' },
    { label: 'Cotizaciones por cobrar', value: morosas?.length ?? 0, to: '/cotizaciones?estado=por_cobrar' },
    { label: 'Por desembolsar (financieras)', value: formatCOP(totalPorDesembolsar), to: '/reportes?tab=financieras' },
    {
      label: creditoVencidas > 0
        ? `Cartera a crédito · ${creditoVencidas} vencida${creditoVencidas === 1 ? '' : 's'}`
        : 'Cartera a crédito',
      value: formatCOP(creditoPorCobrar),
      to: '/caja?tab=cartera',
      alerta: creditoVencidas > 0,
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[32px] font-bold leading-tight tracking-[-0.02em]">{saludo}</h2>
        <p className="mt-1 text-[15px] text-gris-500">Aquí tienes el resumen de hoy</p>
      </div>

      {/* Cifras en una sola franja de vidrio con líneas finas, como en el panel. */}
      <div className="grid gap-px overflow-hidden rounded-2xl bg-gris-900/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-14px_rgba(0,0,0,0.12)] sm:grid-cols-2 lg:grid-cols-3">
        {metricas.map(({ label, value, to, alerta }) => (
          <button
            key={label}
            type="button"
            onClick={() => navigate(to)}
            aria-label={`${label}: ${value}. Ver listado`}
            className="group flex items-center gap-3 bg-white/90 px-6 py-5 text-left transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-apple-azul/25"
          >
            <div className="min-w-0 flex-1">
              <p className={alerta ? 'text-[13px] font-medium text-apple-naranja-texto' : 'text-[13px] text-gris-500'}>{label}</p>
              <p className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-gris-900 tabular-nums">{value}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-gris-400 opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Factory className="h-[18px] w-[18px] text-gris-500" />
            Producción en el taller
          </CardTitle>
          <CardDescription>
            {pipeline
              ? `${ESTADOS_ACTIVOS.reduce((t, e) => t + pipeline[e], 0)} órdenes en el taller · ${pipeline.entregadasMes} entregada${pipeline.entregadasMes === 1 ? '' : 's'} este mes`
              : 'Órdenes en el taller por etapa'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!pipeline ? (
            <LoadingSpinner className="py-8" />
          ) : (
            (() => {
              const total = ESTADOS_ACTIVOS.reduce((t, e) => t + pipeline[e], 0)
              const COLOR: Record<string, string> = { pendiente: 'bg-gris-400', en_produccion: 'bg-apple-azul', lista: 'bg-apple-verde' }
              return (
                <>
                  {/* Barra única con la proporción de cada etapa, como el almacenamiento del iPhone. */}
                  <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-gris-900/[0.06]">
                    {total > 0 &&
                      ESTADOS_ACTIVOS.map((estado) =>
                        pipeline[estado] > 0 ? (
                          <div key={estado} className={COLOR[estado]} style={{ width: `${(pipeline[estado] / total) * 100}%` }} />
                        ) : null
                      )}
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-gris-900/[0.06]">
                    {ESTADOS_ACTIVOS.map((estado) => (
                      <button
                        key={estado}
                        type="button"
                        onClick={() => navigate(`/cotizaciones?tab=ordenes&estado=${estado}`)}
                        className="group flex items-center gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-gris-50"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-[13px] text-gris-500">
                            <span className={`h-2 w-2 rounded-full ${COLOR[estado]}`} aria-hidden />
                            {ESTADOS_ORDEN_CONFIG[estado].label}
                          </p>
                          <p className="mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-gris-900">
                            {pipeline[estado]}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-gris-300 opacity-0 transition-opacity group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                </>
              )
            })()
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-[18px] w-[18px] text-gris-500" />
              Actividad mensual
            </CardTitle>
            {/* La leyenda es el resumen: qué color es qué y cuánto va este mes. */}
            <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-[13px] text-gris-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-apple-azul" aria-hidden />
                Cotizaciones
                {datosGrafico && <span className="font-medium tabular-nums text-gris-900">{datosGrafico[datosGrafico.length - 1]?.cotizaciones ?? 0}</span>}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-apple-azul/35" aria-hidden />
                Órdenes
                {datosGrafico && <span className="font-medium tabular-nums text-gris-900">{datosGrafico[datosGrafico.length - 1]?.ordenes ?? 0}</span>}
              </span>
              <span className="text-gris-400">este mes</span>
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            {!datosGrafico ? (
              <LoadingSpinner className="py-8" />
            ) : (
              <ResponsiveContainer width="100%" height="100%" minHeight={240}>
                <BarChart data={datosGrafico} barGap={3}>
                  <CartesianGrid stroke="#f0f0f2" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#737378' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#737378' }} axisLine={false} tickLine={false} allowDecimals={false} width={36} tickFormatter={(v: number) => v.toLocaleString('es-CO')} />
                  <Tooltip
                    cursor={{ fill: 'rgba(0,0,0,0.035)', radius: 8 }}
                    contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 0 0 0.5px rgba(0,0,0,0.08), 0 10px 30px -10px rgba(0,0,0,0.25)', fontSize: 12 }}
                    formatter={(v: number) => v.toLocaleString('es-CO')}
                  />
                  <Bar dataKey="cotizaciones" name="Cotizaciones" fill="#0071e3" radius={[5, 5, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="ordenes" name="Órdenes" fill="#0071e3" fillOpacity={0.35} radius={[5, 5, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-[18px] w-[18px] text-apple-naranja" />
              Por reponer
            </CardTitle>
            <CardDescription>
              {!stockBajo || stockBajo.total === 0
                ? 'Materiales en el mínimo o por debajo'
                : `${stockBajo.total} material${stockBajo.total === 1 ? '' : 'es'}${stockBajo.agotados ? ` · ${stockBajo.agotados} agotado${stockBajo.agotados === 1 ? '' : 's'}` : ''}`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!stockBajo ? (
              <LoadingSpinner />
            ) : stockBajo.total === 0 ? (
              <p className="flex items-center justify-center gap-1.5 py-4 text-sm text-apple-verde-texto">
                <Check className="h-4 w-4" />
                Todo el inventario está en orden
              </p>
            ) : (
              <>
                {/* Lista agrupada al estilo de Ajustes: líneas finas, color solo en el estado. */}
                <div className="divide-y divide-gris-900/[0.06] overflow-hidden rounded-xl bg-gris-900/[0.025]">
                  {stockBajo.top.map((item) => {
                    const agotado = item.stock_actual <= 0
                    const unidad = item.unidad_medida?.simbolo ? ` ${item.unidad_medida.simbolo}` : ''
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(`/inventario?stock=bajo&q=${encodeURIComponent(item.nombre)}`)}
                        className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-gris-900/[0.035]"
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${agotado ? 'bg-apple-rojo' : 'bg-apple-naranja'}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-gris-900">{item.nombre}</p>
                          <p className="text-xs text-gris-500 tabular-nums">
                            {agotado
                              ? item.stock_actual < 0
                                ? `Faltan ${formatCantidad(-item.stock_actual)}${unidad}`
                                : 'No queda nada'
                              : `Quedan ${formatCantidad(item.stock_actual)}${unidad}`}
                            {item.stock_minimo > 0 && ` · mínimo ${formatCantidad(item.stock_minimo)}${unidad}`}
                          </p>
                        </div>
                        <span className={`shrink-0 text-xs font-medium ${agotado ? 'text-apple-rojo-texto' : 'text-apple-naranja-texto'}`}>
                          {agotado ? 'Agotado' : 'Por agotarse'}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-gris-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gris-500" />
                      </button>
                    )
                  })}
                </div>
                {stockBajo.total > stockBajo.top.length && (
                  <Button variant="link" size="sm" className="mt-2 h-auto px-0" onClick={() => navigate('/inventario?stock=bajo')}>
                    Ver los {stockBajo.total}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-[18px] w-[18px] text-apple-rojo" />
            Cuentas por cobrar
          </CardTitle>
          <CardDescription>Vendidas con saldo pendiente</CardDescription>
        </CardHeader>
        <CardContent>
          {!morosas ? (
            <LoadingSpinner />
          ) : morosas.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay saldos pendientes</p>
          ) : (
            <>
              <div className="divide-y">
                {morosas.slice(0, 6).map((m) => (
                  <div
                    key={m.cotizacion_id}
                    {...FILA_NAVEGABLE}
                    className={`flex cursor-pointer items-center justify-between py-3 transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                    onClick={() => navigate(`/cotizaciones/${m.cotizacion_id}`)}
                  >
                    <div>
                      <p className="text-sm font-medium">{m.numero}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.cliente} · Abonado {formatCOP(m.total_abonado)} de {formatCOP(m.total)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-red-600">{formatCOP(m.saldo)}</p>
                      <Badge variant="destructive">{m.pct_abonado}%</Badge>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs">
                {morosas.length > 6 ? (
                  <button
                    type="button"
                    onClick={() => navigate('/cotizaciones')}
                    className="text-muted-foreground underline-offset-2 hover:underline"
                  >
                    +{morosas.length - 6} más
                  </button>
                ) : (
                  <span />
                )}
                <span className="text-muted-foreground">
                  Cartera pendiente: <span className="font-semibold text-foreground">{formatCOP(carteraTotal)}</span>
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-[18px] w-[18px] text-gris-500" />
            Top clientes
          </CardTitle>
          <CardDescription>Clientes con mayor valor en cotizaciones vendidas</CardDescription>
        </CardHeader>
        <CardContent>
          {!topClientes ? (
            <LoadingSpinner />
          ) : topClientes.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay cotizaciones vendidas aún</p>
          ) : (
            <div className="divide-y">
              {topClientes.map((cliente, i) => (
                <div key={cliente.nombre} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-sm font-medium">{cliente.nombre}</p>
                      <p className="text-xs text-muted-foreground">{cliente.cotizaciones} cotización{cliente.cotizaciones !== 1 ? 'es' : ''}</p>
                    </div>
                  </div>
                  <p className="text-sm font-semibold">{formatCOP(cliente.total)}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Truck className="h-[18px] w-[18px] text-gris-500" />
            Entregas próximas y atrasadas
          </CardTitle>
          <CardDescription>Órdenes activas ordenadas por fecha de entrega</CardDescription>
        </CardHeader>
        <CardContent>
          {!entregas ? (
            <LoadingSpinner />
          ) : entregas.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay órdenes activas</p>
          ) : (
            <div className="divide-y">
              {entregas.map((orden) => {
                const cliente = orden.cliente as { nombre: string; apellido: string } | undefined
                const cfg = ESTADOS_ORDEN_CONFIG[orden.estado]
                const dias = orden.fecha_entrega_estimada ? diasHasta(orden.fecha_entrega_estimada) : null
                return (
                  <div
                    key={orden.id}
                    {...FILA_NAVEGABLE}
                    className={`flex cursor-pointer items-center justify-between py-3 transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                    onClick={() => navigate(`/ordenes/${orden.id}`)}
                  >
                    <div>
                      <p className="text-sm font-medium">{orden.numero}</p>
                      <p className="text-xs text-muted-foreground">
                        {cliente ? nombreCompleto(cliente) : '—'}
                        {orden.fecha_entrega_estimada && ` · Entrega: ${formatFecha(orden.fecha_entrega_estimada)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={cfg.variant}>{cfg.label}</Badge>
                      {dias === null ? (
                        <span className="text-xs text-muted-foreground">Sin fecha</span>
                      ) : (
                        <Badge variant={dias < 0 ? 'destructive' : dias <= 3 ? 'warning' : 'outline'}>
                          {dias < 0 ? `Vencida ${Math.abs(dias)}d` : dias === 0 ? 'Hoy' : `En ${dias}d`}
                        </Badge>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
