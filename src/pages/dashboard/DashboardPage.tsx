import { useMemo } from 'react'
import { traerTodo } from '@/lib/traerTodo'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, TrendingUp, Users, Factory, Truck, Wallet, ChevronRight, Check } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { puedeAbrir, puedeVer, veDinero } from '@/lib/permisos'
import { useAuth } from '@/hooks/useAuth'
import { expirarCotizacionesVencidas } from '@/hooks/useCotizaciones'
import { useCotizacionesMorosas } from '@/hooks/useVentasCaja'
import { useCartera } from '@/hooks/useCartera'
import { useVentasPorDesembolsar } from '@/hooks/useFinancieras'
import { supabase } from '@/lib/supabase'
import { getSaludo, getSubtituloSaludo, formatFecha, formatCantidad, formatCOP, diasHasta, nombreCompleto } from '@/lib/utils'
import { ESTADOS_ORDEN_CONFIG, ESTADOS_ACTIVOS } from '@/lib/estadosOrden'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import type { OrdenTrabajo } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'

const MESES_ESP = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

type StockBajoItem = { id: string; nombre: string; stock_actual: number; stock_minimo: number; unidad_medida: { simbolo: string } | null }
type PipelineConteo = Record<OrdenTrabajo['estado'], number> & {
  entregadasMes: number
  /** Órdenes de cada etapa cuya entrega estimada ya pasó. */
  atrasadas: Partial<Record<OrdenTrabajo['estado'], number>>
}

/** Fecha local AAAA-MM-DD; toISOString usa UTC y en la noche de Colombia ya es el día siguiente. */
function fechaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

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
      const hoy = new Date()
      const hoyStr = fechaLocal(hoy)
      const inicioMesStr = fechaLocal(new Date(hoy.getFullYear(), hoy.getMonth(), 1))
      const contarAtrasadas = (estado: OrdenTrabajo['estado']) =>
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', estado).lt('fecha_entrega_estimada', hoyStr)

      const [pendiente, enProduccion, lista, entregadasMes, ...atrasadas] = await Promise.all([
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'pendiente'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'en_produccion'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'lista'),
        supabase.from('ordenes_trabajo').select('*', { count: 'exact', head: true }).eq('estado', 'entregada').gte('fecha_entrega_real', inicioMesStr),
        ...ESTADOS_ACTIVOS.map(contarAtrasadas),
      ])

      return {
        pendiente: pendiente.count ?? 0,
        en_produccion: enProduccion.count ?? 0,
        lista: lista.count ?? 0,
        entregada: 0,
        cancelada: 0,
        entregadasMes: entregadasMes.count ?? 0,
        atrasadas: Object.fromEntries(ESTADOS_ACTIVOS.map((e, i) => [e, atrasadas[i].count ?? 0])),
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
  const subtitulo = useMemo(() => getSubtituloSaludo(), [])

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

  // Cada rol ve las cifras de las secciones que puede abrir (src/lib/permisos.ts).
  const rol = usuario?.rol
  const metricasVisibles = metricas.filter((m) => puedeAbrir(rol, m.to))
  const verInventario = puedeVer(rol, 'inventario')
  const verCobros = puedeVer(rol, 'cotizaciones') && veDinero(rol)
  const verClientes = puedeVer(rol, 'clientes')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-[32px] font-bold leading-tight tracking-[-0.02em]">{saludo}</h2>
        <p className="mt-1 text-[15px] text-gris-500">{subtitulo}</p>
      </div>

      {/* Cifras en una sola franja de vidrio con líneas finas, como en el panel. */}
      <div className="grid gap-px overflow-hidden rounded-2xl bg-gris-900/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-14px_rgba(0,0,0,0.12)] grid-cols-2 lg:grid-cols-3">
        {metricasVisibles.map(({ label, value, to, alerta }) => (
          <button
            key={label}
            type="button"
            onClick={() => navigate(to)}
            aria-label={`${label}: ${value}. Ver listado`}
            className="group flex items-center gap-3 bg-superficie/90 px-4 py-4 text-left sm:px-6 sm:py-5 transition-colors hover:bg-superficie focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-apple-azul/25"
          >
            <div className="min-w-0 flex-1">
              <p className={alerta ? 'text-[12px] font-medium leading-snug text-apple-naranja-texto sm:text-[13px]' : 'text-[12px] leading-snug text-gris-500 sm:text-[13px]'}>{label}</p>
              <p className="mt-1 text-[19px] font-semibold leading-tight tracking-[-0.02em] text-gris-900 tabular-nums sm:text-[28px]">{value}</p>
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
                  {/* Leyenda directo sobre la tarjeta, sin caja propia: solo líneas finas entre columnas. */}
                  <div className="mt-3 grid grid-cols-3 divide-x divide-gris-900/[0.08]">
                    {ESTADOS_ACTIVOS.map((estado) => (
                      <button
                        key={estado}
                        type="button"
                        onClick={() => navigate(`/ordenes?estado=${estado}`)}
                        className="group flex items-center gap-1 px-2.5 py-2.5 text-left first:pl-0 sm:gap-2 sm:px-4 sm:first:pl-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-gris-500 sm:text-[13px]">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${COLOR[estado]}`} aria-hidden />
                            {ESTADOS_ORDEN_CONFIG[estado].label}
                          </p>
                          <p className="mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-gris-900">
                            {pipeline[estado]}
                          </p>
                          {(() => {
                            const n = pipeline.atrasadas[estado] ?? 0
                            return (
                              <p className={`mt-0.5 whitespace-nowrap text-[12px] sm:text-[13px] ${n > 0 ? 'text-apple-rojo-texto' : 'text-gris-400'}`}>
                                {n > 0 ? `${n} atrasada${n === 1 ? '' : 's'}` : 'Al día'}
                              </p>
                            )
                          })()}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-gris-300 transition-colors group-hover:text-gris-500" />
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

        {verInventario && (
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
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
      {verCobros && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-[18px] w-[18px] text-apple-rojo" />
            Cuentas por cobrar
          </CardTitle>
          <CardDescription>
            {morosas && morosas.length > 0
              ? `${formatCOP(carteraTotal)} en ${morosas.length} venta${morosas.length === 1 ? '' : 's'} con saldo`
              : 'Ventas con saldo pendiente'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!morosas ? (
            <LoadingSpinner />
          ) : morosas.length === 0 ? (
            <p className="flex items-center justify-center gap-1.5 py-4 text-sm text-apple-verde-texto"><Check className="h-4 w-4" />Nadie te debe nada</p>
          ) : (
            <>
              <div className="divide-y divide-gris-900/[0.06]">
                {morosas.slice(0, 6).map((m) => (
                  <div
                    key={m.cotizacion_id}
                    {...FILA_NAVEGABLE}
                    className={`group -mx-2 flex cursor-pointer items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-gris-900/[0.03] ${filaNavegableClase}`}
                    onClick={() => navigate(`/cotizaciones/${m.cotizacion_id}`)}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium text-gris-900">{m.cliente}</span>
                        <span className="shrink-0 font-mono text-xs text-gris-400">{m.numero}</span>
                      </p>
                      {/* Barra de lo abonado: se entiende de un vistazo, sin leer cifras. */}
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 w-24 overflow-hidden rounded-full bg-gris-900/[0.07]">
                          <div className="h-full rounded-full bg-apple-verde" style={{ width: `${Math.min(100, Math.max(0, m.pct_abonado))}%` }} />
                        </div>
                        <span className="text-xs text-gris-500 tabular-nums">
                          {m.pct_abonado > 0 ? `${m.pct_abonado} % abonado de ${formatCOP(m.total)}` : `Sin abonos · total ${formatCOP(m.total)}`}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-gris-900">{formatCOP(m.saldo)}</p>
                      <p className="text-[11px] text-gris-400">por cobrar</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-gris-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gris-500" />
                  </div>
                ))}
              </div>
              {morosas.length > 6 && (
                <Button variant="link" size="sm" className="mt-2 h-auto px-0" onClick={() => navigate('/cotizaciones?estado=por_cobrar')}>
                  Ver las {morosas.length}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
      )}

      {verClientes && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-[18px] w-[18px] text-gris-500" />
            Mejores clientes
          </CardTitle>
          <CardDescription>Quienes más te han comprado</CardDescription>
        </CardHeader>
        <CardContent>
          {!topClientes ? (
            <LoadingSpinner />
          ) : topClientes.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay cotizaciones vendidas aún</p>
          ) : (
            <div className="space-y-4">
              {topClientes.map((cliente, i) => (
                <div key={cliente.nombre} className="flex items-start gap-3">
                  <span className="mt-px w-4 shrink-0 text-right text-[13px] font-medium tabular-nums text-gris-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-3">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium text-gris-900" title={cliente.nombre}>{cliente.nombre}</p>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-gris-900">{formatCOP(cliente.total)}</p>
                    </div>
                    {/* Barra relativa al primero, como el tiempo de uso del iPhone. */}
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-gris-900/[0.06]">
                      <div className="h-full rounded-full bg-apple-azul/80" style={{ width: `${(cliente.total / topClientes[0].total) * 100}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-gris-400">
                      {cliente.cotizaciones} venta{cliente.cotizaciones !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Truck className="h-[18px] w-[18px] text-gris-500" />
            Entregas
          </CardTitle>
          <CardDescription>Lo atrasado primero, luego lo que viene</CardDescription>
        </CardHeader>
        <CardContent>
          {!entregas ? (
            <LoadingSpinner />
          ) : entregas.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No hay órdenes activas</p>
          ) : (
            <div className="divide-y divide-gris-900/[0.06]">
              {entregas.map((orden) => {
                const cliente = orden.cliente as { nombre: string; apellido: string } | undefined
                const cfg = ESTADOS_ORDEN_CONFIG[orden.estado]
                const dias = orden.fecha_entrega_estimada ? diasHasta(orden.fecha_entrega_estimada) : null
                // Cuándo, en palabras y con un solo color según la urgencia.
                const cuando =
                  dias === null ? { texto: 'Sin fecha', clase: 'text-gris-400' }
                  : dias < 0 ? { texto: `Atrasada ${Math.abs(dias)} día${Math.abs(dias) === 1 ? '' : 's'}`, clase: 'text-apple-rojo-texto' }
                  : dias === 0 ? { texto: 'Hoy', clase: 'text-apple-naranja-texto' }
                  : dias === 1 ? { texto: 'Mañana', clase: 'text-apple-naranja-texto' }
                  : { texto: `En ${dias} días`, clase: dias <= 3 ? 'text-apple-naranja-texto' : 'text-gris-500' }
                const PUNTO: Record<string, string> = { pendiente: 'bg-gris-400', en_produccion: 'bg-apple-azul', lista: 'bg-apple-verde' }
                return (
                  <div
                    key={orden.id}
                    {...FILA_NAVEGABLE}
                    className={`group -mx-2 flex cursor-pointer items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-gris-900/[0.03] ${filaNavegableClase}`}
                    onClick={() => navigate(`/ordenes/${orden.id}`)}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-baseline gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium text-gris-900">{cliente ? nombreCompleto(cliente) : 'Sin cliente'}</span>
                        <span className="shrink-0 font-mono text-xs text-gris-400">{orden.numero}</span>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gris-500">
                        <span className={`h-1.5 w-1.5 rounded-full ${PUNTO[orden.estado] ?? 'bg-gris-400'}`} aria-hidden />
                        {cfg.label}
                        {orden.fecha_entrega_estimada && <span className="text-gris-400">· {formatFecha(orden.fecha_entrega_estimada)}</span>}
                      </p>
                    </div>
                    <span className={`shrink-0 text-sm font-medium tabular-nums ${cuando.clase}`}>{cuando.texto}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-gris-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gris-500" />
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
