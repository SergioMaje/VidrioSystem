import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { usePagosTodos, useResumenEmpresas } from '@/hooks/usePlataforma'
import { cn, diasHasta, formatCOP, hoyBogota } from '@/lib/utils'
import { fechaCorta, etiquetaMesEje } from './fechas'
import { CobroEmpresa, Cifras, Encabezado, Etiqueta, PlanEmpresaTexto, Seccion, Vacio, Cargando, Desplegable } from './componentes'
import { boton, td, th } from './estilos'
import { exportarExcel } from './exportar'
import { ComprobantePagoDialog } from './ComprobantePagoDialog'
import { cambioIngresoDelMes, COLOR_VENTA, estadoCobro, ingresoMensual } from './negocio'

const mesLargo = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Cobros: lo que entra por planes, lo que se debe y todos los pagos recibidos. */
export function CobrosPage() {
  const { data: empresas, isLoading: cargandoEmpresas } = useResumenEmpresas()
  const { data: pagos, isLoading: cargandoPagos } = usePagosTodos()
  const [mes, setMes] = useState<string>('todos')
  const [pagoAbierto, setPagoAbierto] = useState<string | null>(null)

  const mesActual = hoyBogota().slice(0, 7)

  const cifras = useMemo(() => {
    const lista = empresas ?? []
    const vencidas = lista.filter((e) => estadoCobro(e) === 'vencido')
    const proximos = lista.filter((e) => e.activa && e.proximo_cobro && (e.plan === 'mensual' || e.plan === 'anual') && diasHasta(e.proximo_cobro) >= 0 && diasHasta(e.proximo_cobro) <= 30)
    const masViejo = vencidas.reduce<string | null>((m, e) => (!m || (e.proximo_cobro ?? m) < m ? e.proximo_cobro : m), null)
    const proximo = proximos.reduce<string | null>((m, e) => (!m || (e.proximo_cobro ?? m) < m ? e.proximo_cobro : m), null)
    return {
      mrr: lista.reduce((s, e) => s + ingresoMensual(e), 0),
      cambioMrr: cambioIngresoDelMes(lista, mesActual).cambio,
      pagosMes: (pagos ?? []).filter((p) => p.fecha.startsWith(mesActual)).length,
      diasVencido: masViejo ? -diasHasta(masViejo) : 0,
      diasProximo: proximo ? diasHasta(proximo) : null,
      cobradoMes: (pagos ?? []).filter((p) => p.fecha.startsWith(mesActual)).reduce((s, p) => s + p.valor, 0),
      vencido: vencidas.reduce((s, e) => s + e.valor_plan, 0),
      nVencidas: vencidas.length,
      porCobrar: proximos.reduce((s, e) => s + e.valor_plan, 0),
      nProximos: proximos.length,
    }
  }, [empresas, pagos, mesActual])

  // Cobrado por mes, últimos 12 meses (incluye los meses en cero).
  const porMes = useMemo(() => {
    const [a, m] = mesActual.split('-').map(Number)
    const meses = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(a, m - 1 - (11 - i), 1))
      return d.toISOString().slice(0, 7)
    })
    return meses.map((clave, i) => ({
      clave,
      etiqueta: etiquetaMesEje(clave, i === 0),
      cobrado: (pagos ?? []).filter((p) => p.fecha.startsWith(clave)).reduce((s, p) => s + p.valor, 0),
    }))
  }, [pagos, mesActual])

  const cuentas = useMemo(
    () =>
      (empresas ?? [])
        .filter((e) => e.plan !== 'gratis')
        .sort((a, b) => (a.proximo_cobro ?? '9999').localeCompare(b.proximo_cobro ?? '9999')),
    [empresas]
  )

  const mesesConPagos = useMemo(() => [...new Set((pagos ?? []).map((p) => p.fecha.slice(0, 7)))].sort().reverse(), [pagos])
  const pagosVisibles = (pagos ?? []).filter((p) => mes === 'todos' || p.fecha.startsWith(mes))

  const exportar = () =>
    exportarExcel(
      `pagos-vidriosystem-${mes}`,
      'Pagos',
      [
        { titulo: 'Fecha', ancho: 12 },
        { titulo: 'Vidriería', ancho: 32 },
        { titulo: 'Valor', ancho: 14, dinero: true },
        { titulo: 'Medio', ancho: 14 },
        { titulo: 'Referencia', ancho: 20 },
        { titulo: 'Cubre hasta', ancho: 12 },
        { titulo: 'Registró', ancho: 28 },
      ],
      pagosVisibles.map((p) => [
        fechaCorta(p.fecha),
        p.empresa_nombre,
        p.valor,
        p.metodo,
        p.referencia,
        fechaCorta(p.cubre_hasta),
        p.registrado_por_email,
      ])
    )

  return (
    <div className="space-y-8">
      <Encabezado titulo="Cobros" descripcion="Lo que pagan las vidrierías por usar VidrioSystem" />

      <Cifras
        cargando={cargandoEmpresas || cargandoPagos}
        items={[
          {
            etiqueta: 'Ingreso mensual esperado',
            valor: formatCOP(cifras.mrr),
            cambio:
              cifras.cambioMrr > 0
                ? { texto: `+${formatCOP(cifras.cambioMrr)} este mes`, tono: 'bien', icono: 'sube' }
                : cifras.cambioMrr < 0
                  ? { texto: `−${formatCOP(-cifras.cambioMrr)} este mes`, tono: 'mal', icono: 'baja' }
                  : { texto: 'Sin cambios este mes', tono: 'neutro' },
          },
          {
            etiqueta: 'Cobrado este mes',
            valor: formatCOP(cifras.cobradoMes),
            progreso: {
              valor: cifras.cobradoMes,
              total: Math.max(cifras.mrr, cifras.cobradoMes),
              texto:
                cifras.pagosMes === 0
                  ? 'Ningún pago aún'
                  : `${cifras.pagosMes} pago${cifras.pagosMes === 1 ? '' : 's'} · de lo esperado`,
              color: 'verde',
            },
          },
          {
            etiqueta: 'Vencido',
            valor: formatCOP(cifras.vencido),
            alerta: cifras.vencido > 0,
            cambio:
              cifras.nVencidas > 0
                ? {
                    texto: `${cifras.nVencidas} vidriería${cifras.nVencidas === 1 ? '' : 's'} · la más vieja hace ${cifras.diasVencido} día${cifras.diasVencido === 1 ? '' : 's'}`,
                    tono: 'mal',
                  }
                : { texto: 'Todas al día', tono: 'bien', icono: 'check' },
          },
          {
            etiqueta: 'Por cobrar, 30 días',
            valor: formatCOP(cifras.porCobrar),
            cambio: {
              texto:
                cifras.nProximos === 0
                  ? 'Nada en los próximos 30 días'
                  : `${cifras.nProximos} cobro${cifras.nProximos === 1 ? '' : 's'} · el próximo ${
                      cifras.diasProximo === 0 ? 'hoy' : cifras.diasProximo === 1 ? 'mañana' : `en ${cifras.diasProximo} días`
                    }`,
              tono: 'neutro',
            },
          },
        ]}
      />

      <Seccion titulo="Cobrado por mes" descripcion="Pagos registrados, últimos 12 meses">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={porMes}>
            <CartesianGrid stroke="#f5f5f7" vertical={false} />
            <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: '#737378' }} axisLine={false} tickLine={false} />
            <YAxis
              tick={{ fontSize: 11, fill: '#737378' }}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={(v: number) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}k` : String(v))}
            />
            <Tooltip cursor={false} contentStyle={{ borderRadius: 6, borderColor: '#e8e8ed', fontSize: 12 }} formatter={(v: number) => formatCOP(v)} />
            <Bar dataKey="cobrado" name="Cobrado" fill={COLOR_VENTA} radius={[6, 6, 6, 6]} maxBarSize={18} minPointSize={0} background={{ fill: 'rgba(0,0,0,0.035)', radius: 6 }} />
          </BarChart>
        </ResponsiveContainer>
      </Seccion>

      <Seccion titulo="Cuentas" descripcion="Cada vidriería con plan, ordenadas por el cobro más cercano" sinRelleno>
        {cargandoEmpresas ? (
          <Cargando />
        ) : cuentas.length === 0 ? (
          <Vacio>Ninguna vidriería tiene plan.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gris-100">
                <tr>
                  <th className={th}>Vidriería</th>
                  <th className={cn(th, 'hidden sm:table-cell')}>Plan</th>
                  <th className={cn(th, 'hidden sm:table-cell')}>Próximo cobro</th>
                  <th className={th}>Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {cuentas.map((e) => {
                  const estado = estadoCobro(e)
                  return (
                    <tr key={e.id}>
                      <td className={td}>
                        <Link to={`/plataforma/vidrierias/${e.id}`} className="font-medium hover:underline">
                          {e.nombre}
                        </Link>
                        {/* En el celular, plan y próximo cobro debajo del nombre. */}
                        <div className="mt-0.5 text-xs text-gris-500 sm:hidden">
                          <PlanEmpresaTexto empresa={e} /> · <CobroEmpresa empresa={e} />
                        </div>
                      </td>
                      <td className={cn(td, 'hidden sm:table-cell')}>
                        <PlanEmpresaTexto empresa={e} />
                      </td>
                      <td className={cn(td, 'hidden sm:table-cell')}>
                        <CobroEmpresa empresa={e} />
                      </td>
                      <td className={td}>
                        {!e.activa ? (
                          <Etiqueta tono="red">Suspendida</Etiqueta>
                        ) : e.plan === 'prueba' ? (
                          <Etiqueta tono="blue">En prueba</Etiqueta>
                        ) : estado === 'vencido' ? (
                          <Etiqueta tono="red">Vencido</Etiqueta>
                        ) : estado === 'por_vencer' ? (
                          <Etiqueta tono="amber">Por vencer</Etiqueta>
                        ) : (
                          <Etiqueta tono="emerald">Al día</Etiqueta>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      <Seccion
        titulo="Pagos recibidos"
        sinRelleno
        accion={
          <div className="flex items-center gap-2">
            <Desplegable
              etiqueta="Mes"
              valor={mes}
              onCambio={setMes}
              className="h-8 text-xs"
              opciones={[
                { valor: 'todos', etiqueta: 'Todos los meses' },
                ...mesesConPagos.map((m) => ({ valor: m, etiqueta: mesLargo.format(new Date(m + '-01')) })),
              ]}
            />
            <button type="button" className={boton('contorno', true)} onClick={exportar} disabled={pagosVisibles.length === 0}>
              Exportar a Excel
            </button>
          </div>
        }
      >
        {cargandoPagos ? (
          <Cargando />
        ) : pagosVisibles.length === 0 ? (
          <Vacio>No hay pagos registrados{mes !== 'todos' ? ' en ese mes' : ''}.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gris-100">
                <tr>
                  <th className={cn(th, 'hidden sm:table-cell')}>Fecha</th>
                  <th className={th}>Vidriería</th>
                  <th className={cn(th, 'text-right')}>Valor</th>
                  <th className={cn(th, 'hidden md:table-cell')}>Medio</th>
                  <th className={cn(th, 'hidden md:table-cell')}>Cubre hasta</th>
                  <th className={cn(th, 'hidden lg:table-cell')}>Registró</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {pagosVisibles.map((p) => (
                  <tr
                    key={p.id}
                    tabIndex={0}
                    aria-label={`Ver el pago de ${formatCOP(p.valor)} del ${fechaCorta(p.fecha)}`}
                    onClick={(e) => !(e.target as HTMLElement).closest('a') && setPagoAbierto(p.id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPagoAbierto(p.id))}
                    className="cursor-pointer transition-colors hover:bg-gris-900/[0.03] focus-visible:bg-apple-azul/[0.06] focus-visible:outline-none"
                  >
                    <td className={cn(td, 'hidden tabular-nums sm:table-cell')}>{fechaCorta(p.fecha)}</td>
                    <td className={td}>
                      <Link to={`/plataforma/vidrierias/${p.empresa_id}`} className="hover:underline">
                        {p.empresa_nombre}
                      </Link>
                      {/* En el celular: fecha, medio y hasta cuándo cubre, debajo. */}
                      <span className="block text-xs text-gris-500 sm:hidden">{fechaCorta(p.fecha)} · {p.metodo}</span>
                      <span className="block text-xs text-gris-500 sm:hidden">Cubre hasta {fechaCorta(p.cubre_hasta)}</span>
                    </td>
                    <td className={cn(td, 'text-right font-medium tabular-nums')}>{formatCOP(p.valor)}</td>
                    <td className={cn(td, 'hidden md:table-cell')}>
                      {p.metodo}
                      {p.referencia && <span className="block text-xs text-gris-500">{p.referencia}</span>}
                    </td>
                    <td className={cn(td, 'hidden tabular-nums md:table-cell')}>{fechaCorta(p.cubre_hasta)}</td>
                    <td className={cn(td, 'hidden text-xs text-gris-500 lg:table-cell')}>{p.registrado_por_email ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>
      <ComprobantePagoDialog pagoId={pagoAbierto} onCerrar={() => setPagoAbierto(null)} />
    </div>
  )
}
