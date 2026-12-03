import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { AlertTriangle, Building2, FileText, TrendingUp, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useActividadDiaria, useResumenEmpresas } from '@/hooks/usePlataforma'
import { formatCOP } from '@/lib/utils'
import { DIAS_SIN_USO, haceCuanto, sinUso } from './fechas'

const diaCorto = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Portada del panel del superadmin: cifras de toda la plataforma en los últimos 30 días. */
export function ResumenPlataformaPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()
  const { data: actividad, isLoading: cargandoActividad } = useActividadDiaria(30)

  const totales = useMemo(() => {
    const lista = empresas ?? []
    return {
      activas: lista.filter((e) => e.activa).length,
      total: lista.length,
      usuarios: lista.reduce((s, e) => s + e.usuarios_activos, 0),
      cotizaciones: lista.reduce((s, e) => s + e.cotizaciones_30d, 0),
      vendidas: lista.reduce((s, e) => s + e.vendidas_30d, 0),
      vendido: lista.reduce((s, e) => s + e.valor_vendido_30d, 0),
      sinUso: lista.filter(sinUso),
    }
  }, [empresas])

  const datosGrafico = useMemo(
    () => (actividad ?? []).map((d) => ({ ...d, etiqueta: diaCorto.format(new Date(d.dia)) })),
    [actividad]
  )

  const cargando = isLoading ? '…' : null

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Resumen</h1>
        <p className="text-sm text-muted-foreground">Todas las vidrierías que usan VidrioSystem · últimos 30 días</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          icono={Building2}
          titulo="Vidrierías activas"
          valor={cargando ?? String(totales.activas)}
          detalle={isLoading ? '' : `${totales.total} en total`}
        />
        <Indicador icono={Users} titulo="Usuarios activos" valor={cargando ?? String(totales.usuarios)} />
        <Indicador icono={FileText} titulo="Cotizaciones" valor={cargando ?? String(totales.cotizaciones)} detalle="Creadas en 30 días" />
        <Indicador
          icono={TrendingUp}
          titulo="Vendido"
          valor={cargando ?? formatCOP(totales.vendido)}
          detalle={isLoading ? '' : `${totales.vendidas} cotizaciones vendidas`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Actividad diaria</CardTitle>
          <CardDescription>Cotizaciones creadas y vendidas por día, en todas las vidrierías</CardDescription>
        </CardHeader>
        <CardContent>
          {cargandoActividad ? (
            <LoadingSpinner className="py-12" />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={datosGrafico}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis dataKey="etiqueta" className="text-xs" interval="preserveStartEnd" minTickGap={16} />
                <YAxis className="text-xs" allowDecimals={false} width={32} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="cotizaciones" name="Creadas" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="vendidas" name="Vendidas" fill="hsl(var(--primary) / 0.4)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {totales.sinUso.length > 0 && (
        <Card className="border-amber-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Sin uso hace {DIAS_SIN_USO} días o más
            </CardTitle>
            <CardDescription>Vidrierías activas que no han movido nada: puede valer la pena llamarlas</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {totales.sinUso.map((e) => (
              <div key={e.id} className="flex items-center justify-between">
                <span className="font-medium">{e.nombre}</span>
                <span className="text-muted-foreground">Última actividad: {haceCuanto(e.ultima_actividad).toLowerCase()}</span>
              </div>
            ))}
            <Link to="/plataforma/vidrierias" className="inline-block pt-2 text-primary hover:underline">
              Ver todas las vidrierías →
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Indicador({
  icono: Icono,
  titulo,
  valor,
  detalle,
}: {
  icono: typeof Building2
  titulo: string
  valor: string
  detalle?: string
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          {titulo}
          <Icono className="h-4 w-4" />
        </div>
        <p className="mt-2 text-2xl font-bold tabular-nums">{valor}</p>
        {detalle && <p className="mt-1 text-xs text-muted-foreground">{detalle}</p>}
      </CardContent>
    </Card>
  )
}
