import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useActividadDiaria } from '@/hooks/usePlataforma'
import { cn, formatCOP } from '@/lib/utils'
import type { ActividadDiaria } from '@/types/database'
import { COLOR_TINTA } from './negocio'

/**
 * Gráfico al estilo de las estadísticas de YouTube Studio: arriba las métricas como
 * pestañas (cifra del periodo y variación contra el periodo anterior); abajo la línea de
 * la métrica elegida, con la del periodo anterior punteada para comparar.
 */

type Clave = 'cotizaciones' | 'vendidas' | 'valor_vendido'

const METRICAS: { clave: Clave; nombre: string; formato: (n: number) => string }[] = [
  { clave: 'cotizaciones', nombre: 'Cotizaciones creadas', formato: (n) => n.toLocaleString('es-CO') },
  { clave: 'vendidas', nombre: 'Cotizaciones vendidas', formato: (n) => n.toLocaleString('es-CO') },
  { clave: 'valor_vendido', nombre: 'Vendido a sus clientes', formato: (n) => formatCOP(n) },
]

const PERIODOS = [7, 28, 90] as const

const diaCorto = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const diaLargo = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function compacto(n: number, dinero: boolean): string {
  const pre = dinero ? '$' : ''
  if (n >= 1e6) return `${pre}${(n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (n >= 1e3 && dinero) return `${pre}${(n / 1e3).toLocaleString('es-CO', { maximumFractionDigits: 0 })} mil`
  return `${pre}${n.toLocaleString('es-CO')}`
}

export function GraficoEstudio({ empresaId = null, titulo }: { empresaId?: string | null; titulo?: string }) {
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]>(28)
  const [clave, setClave] = useState<Clave>('cotizaciones')
  // Se piden el doble de días: la primera mitad es el periodo anterior, para comparar.
  const { data, isLoading } = useActividadDiaria(periodo * 2, empresaId)

  const { actual, anterior } = useMemo(() => {
    const dias = data ?? []
    return { anterior: dias.slice(0, periodo), actual: dias.slice(periodo) }
  }, [data, periodo])

  const total = (dias: ActividadDiaria[], c: Clave) => dias.reduce((s, d) => s + d[c], 0)
  const metrica = METRICAS.find((m) => m.clave === clave)!

  const serie = useMemo(
    () =>
      actual.map((d, i) => ({
        dia: d.dia,
        etiqueta: diaCorto.format(new Date(d.dia)),
        actual: d[clave],
        anterior: anterior[i]?.[clave] ?? 0,
        diaAnterior: anterior[i]?.dia,
      })),
    [actual, anterior, clave]
  )

  return (
    <section className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-3">
        <h2 className="text-sm font-semibold">{titulo ?? 'Actividad'}</h2>
        <select
          value={periodo}
          onChange={(e) => setPeriodo(Number(e.target.value) as (typeof PERIODOS)[number])}
          aria-label="Periodo"
          className="h-8 rounded-md border border-stone-200 bg-white px-2 text-xs text-stone-700"
        >
          {PERIODOS.map((p) => (
            <option key={p} value={p}>
              Últimos {p} días
            </option>
          ))}
        </select>
      </div>

      {/* Métricas como pestañas. */}
      <div className="grid grid-cols-3 border-b border-stone-200" role="tablist">
        {METRICAS.map((m, i) => {
          const ahora = total(actual, m.clave)
          const antes = total(anterior, m.clave)
          const variacion = antes === 0 ? (ahora > 0 ? null : 0) : ((ahora - antes) / antes) * 100
          const elegida = m.clave === clave
          return (
            <button
              key={m.clave}
              type="button"
              role="tab"
              aria-selected={elegida}
              onClick={() => setClave(m.clave)}
              className={cn(
                'relative px-5 py-4 text-left transition-colors',
                i > 0 && 'border-l border-stone-200',
                elegida ? 'bg-white' : 'bg-stone-50 hover:bg-stone-100/70'
              )}
            >
              {elegida && <span className="absolute inset-x-0 top-0 h-0.5 bg-stone-900" />}
              <p className={cn('text-xs', elegida ? 'font-medium text-stone-900' : 'text-stone-500')}>{m.nombre}</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">
                {isLoading ? <span className="text-stone-300">—</span> : m.formato(ahora)}
              </p>
              {!isLoading && <Variacion valor={variacion} />}
            </button>
          )
        })}
      </div>

      <div className="px-3 pb-3 pt-5">
        {isLoading ? (
          <LoadingSpinner className="py-20" />
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={serie} margin={{ left: 8, right: 4 }}>
              <CartesianGrid stroke="#f0efed" vertical={false} />
              <XAxis
                dataKey="etiqueta"
                tick={{ fontSize: 11, fill: '#a8a29e' }}
                axisLine={{ stroke: '#e7e5e4' }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={40}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 11, fill: '#a8a29e' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                width={56}
                tickFormatter={(v: number) => compacto(v, clave === 'valor_vendido')}
              />
              <Tooltip
                cursor={{ stroke: '#a8a29e', strokeWidth: 1 }}
                content={(props) => <Burbuja active={props.active} payload={props.payload} formato={metrica.formato} nombre={metrica.nombre} />}
              />
              <Line
                type="monotone"
                dataKey="anterior"
                stroke="#c7c3bf"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke={COLOR_TINTA}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: COLOR_TINTA }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
        <div className="mt-1 flex items-center gap-5 px-2 text-[11px] text-stone-500">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4" style={{ background: COLOR_TINTA }} />
            Últimos {periodo} días
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-[1.5px] border-dashed border-stone-300" />
            {periodo} días anteriores
          </span>
        </div>
      </div>
    </section>
  )
}

function Variacion({ valor }: { valor: number | null }) {
  if (valor === null) return <p className="mt-1 text-xs text-stone-400">Sin datos del periodo anterior</p>
  if (Math.abs(valor) < 0.5) return <p className="mt-1 text-xs text-stone-400">Igual que el periodo anterior</p>
  const sube = valor > 0
  const Icono = sube ? ArrowUp : ArrowDown
  return (
    <p className={cn('mt-1 flex items-center gap-1 text-xs', sube ? 'text-emerald-700' : 'text-red-700')}>
      <Icono className="h-3 w-3" />
      {Math.abs(valor).toLocaleString('es-CO', { maximumFractionDigits: 0 })} % vs. periodo anterior
    </p>
  )
}

interface Punto {
  dia: string
  actual: number
  anterior: number
  diaAnterior?: string
}

function Burbuja({
  active,
  payload,
  formato,
  nombre,
}: {
  active?: boolean
  payload?: { payload?: unknown }[]
  formato: (n: number) => string
  nombre: string
}) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload as Punto
  return (
    <div className="min-w-48 rounded-md border border-stone-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <p className="text-stone-500">{nombre}</p>
      <div className="mt-2 flex items-baseline justify-between gap-4">
        <span className="first-letter:uppercase">{diaLargo.format(new Date(p.dia))}</span>
        <span className="font-semibold tabular-nums">{formato(p.actual)}</span>
      </div>
      {p.diaAnterior && (
        <div className="mt-1 flex items-baseline justify-between gap-4 text-stone-400">
          <span className="first-letter:uppercase">{diaLargo.format(new Date(p.diaAnterior))}</span>
          <span className="tabular-nums">{formato(p.anterior)}</span>
        </div>
      )}
    </div>
  )
}
