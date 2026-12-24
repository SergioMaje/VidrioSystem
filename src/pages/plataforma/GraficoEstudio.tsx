import { useId, useMemo, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDown, ArrowUp, Check, ChevronDown } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useActividadRango } from '@/hooks/usePlataforma'
import { cn, formatCOP } from '@/lib/utils'
import type { ActividadPeriodo, GrupoActividad } from '@/types/database'
import { boton } from './estilos'
import { Esqueleto } from './componentes'
import { CampoFecha } from '@/components/shared/CampoFecha'
import { COLOR_TINTA } from './negocio'
import {
  MENU_PERIODOS,
  diasEntre,
  etiquetaEje,
  etiquetaLarga,
  hoyISO,
  periodo,
  personalizado,
  textoRango,
  type IdPeriodo,
  type Periodo,
} from './periodos'

/**
 * Gráfico al estilo de las estadísticas de YouTube Studio: arriba las métricas como
 * pestañas (cifra del periodo y variación contra el periodo anterior); abajo la línea de
 * la métrica elegida, con la del periodo anterior punteada para comparar.
 */

type Clave = 'cotizaciones' | 'vendidas' | 'valor_vendido'

const METRICAS: { clave: Clave; nombre: string; corto: string; formato: (n: number) => string; dinero?: boolean }[] = [
  { clave: 'cotizaciones', nombre: 'Cotizaciones creadas', corto: 'Creadas', formato: (n) => n.toLocaleString('es-CO') },
  { clave: 'vendidas', nombre: 'Cotizaciones vendidas', corto: 'Vendidas', formato: (n) => n.toLocaleString('es-CO') },
  { clave: 'valor_vendido', nombre: 'Vendido a sus clientes', corto: 'Vendido', formato: (n) => formatCOP(n), dinero: true },
]

const CLAVE_GUARDADA = 'plataforma-periodo'
const NOMBRE_GRUPO: Record<GrupoActividad, string> = { dia: 'Por día', semana: 'Por semana', mes: 'Por mes' }

function periodoGuardado(): Periodo {
  const id = localStorage.getItem(CLAVE_GUARDADA) as IdPeriodo | null
  return id && id !== 'personalizado' && MENU_PERIODOS.flat().includes(id) ? periodo(id) : periodo('d28')
}

function compacto(n: number, dinero: boolean): string {
  const pre = dinero ? '$' : ''
  if (n >= 1e6) return `${pre}${(n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (n >= 1e3 && dinero) return `${pre}${(n / 1e3).toLocaleString('es-CO', { maximumFractionDigits: 0 })} mil`
  return `${pre}${n.toLocaleString('es-CO')}`
}

export function GraficoEstudio({ empresaId = null, titulo }: { empresaId?: string | null; titulo?: string }) {
  const [elegido, setElegido] = useState<Periodo>(periodoGuardado)
  const [clave, setClave] = useState<Clave>('cotizaciones')
  const idDegradado = `relleno-${useId().replace(/:/g, '')}`
  const { data: actual, isLoading } = useActividadRango(elegido.actual, empresaId)
  const { data: anterior, isLoading: cargandoAnterior } = useActividadRango(elegido.anterior, empresaId)
  const cargando = isLoading || (elegido.anterior !== null && cargandoAnterior)

  const elegir = (p: Periodo) => {
    setElegido(p)
    if (p.id !== 'personalizado') localStorage.setItem(CLAVE_GUARDADA, p.id)
  }

  const total = (filas: ActividadPeriodo[] | undefined, c: Clave) => (filas ?? []).reduce((s, d) => s + d[c], 0)
  const metrica = METRICAS.find((m) => m.clave === clave)!
  const grupo = elegido.actual.grupo
  const desdeReal = elegido.actual.desde ?? actual?.[0]?.periodo ?? null

  const serie = useMemo(
    () =>
      (actual ?? []).map((d, i) => ({
        periodo: d.periodo,
        etiqueta: etiquetaEje(d.periodo, grupo),
        actual: d[clave],
        anterior: anterior?.[i]?.[clave] ?? null,
        periodoAnterior: anterior?.[i]?.periodo,
      })),
    [actual, anterior, clave, grupo]
  )

  return (
    <section className="overflow-hidden rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-gris-200 px-4 py-3 sm:px-5">
        <h2 className="text-sm font-semibold">{titulo ?? 'Actividad'}</h2>
        <SelectorPeriodo elegido={elegido} desdeReal={desdeReal} onElegir={elegir} />
      </div>

      {/* Métricas como pestañas. */}
      <div className="grid grid-cols-3 border-b border-gris-200" role="tablist">
        {METRICAS.map((m, i) => {
          const ahora = total(actual, m.clave)
          const antes = total(anterior, m.clave)
          const variacion =
            elegido.anterior === null ? undefined : antes === 0 ? (ahora > 0 ? null : 0) : ((ahora - antes) / antes) * 100
          const elegida = m.clave === clave
          return (
            <button
              key={m.clave}
              type="button"
              role="tab"
              aria-selected={elegida}
              onClick={() => setClave(m.clave)}
              className={cn(
                'relative min-w-0 px-3 py-3 text-left transition-colors sm:px-5 sm:py-4',
                i > 0 && 'border-l border-gris-200',
                elegida ? 'bg-transparent' : 'bg-transparent hover:bg-gris-900/[0.03]'
              )}
            >
              {elegida && <span className="absolute inset-x-0 top-0 h-0.5 bg-apple-azul" />}
              {/* En el celular: nombre corto y el dinero abreviado ($9,6 M), para que quepan las tres. */}
              <p className={cn('truncate text-xs', elegida ? 'font-medium text-gris-900' : 'text-gris-500')}>
                <span className="sm:hidden">{m.corto}</span>
                <span className="hidden sm:inline">{m.nombre}</span>
              </p>
              <p className={cn('mt-1 truncate text-lg font-semibold tabular-nums tracking-tight sm:mt-1.5 sm:text-2xl', !elegida && 'text-gris-500')}>
                {cargando ? (
                  <span className="text-gris-300">—</span>
                ) : (
                  <>
                    <span className="sm:hidden">{m.dinero ? compacto(ahora, true) : m.formato(ahora)}</span>
                    <span className="hidden sm:inline">{m.formato(ahora)}</span>
                  </>
                )}
              </p>
              {!cargando && variacion !== undefined && <Variacion valor={variacion} antes={m.formato(antes)} />}
            </button>
          )
        })}
      </div>

      <div className="px-3 pb-3 pt-5">
        {cargando ? (
          <Esqueleto className="h-[280px] w-full rounded-xl" />
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={serie} margin={{ left: 8, right: 4 }}>
              <defs>
                <linearGradient id={idDegradado} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLOR_TINTA} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={COLOR_TINTA} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#ececf0" vertical={false} />
              <XAxis
                dataKey="etiqueta"
                tick={{ fontSize: 11, fill: '#737378' }}
                axisLine={{ stroke: '#e8e8ed' }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={40}
              />
              <YAxis
                orientation="right"
                tick={{ fontSize: 11, fill: '#737378' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                width={56}
                tickFormatter={(v: number) => compacto(v, clave === 'valor_vendido')}
              />
              <Tooltip
                cursor={{ stroke: '#737378', strokeWidth: 1 }}
                content={(props) => (
                  <Burbuja active={props.active} payload={props.payload} formato={metrica.formato} nombre={metrica.nombre} grupo={grupo} />
                )}
              />
              {elegido.anterior && (
                <Line
                  type="linear"
                  dataKey="anterior"
                  stroke="#aeaeb2"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}
              <Area type="linear" dataKey="actual" stroke="none" fill={`url(#${idDegradado})`} isAnimationActive={false} activeDot={false} />
              <Line
                type="linear"
                dataKey="actual"
                stroke={COLOR_TINTA}
                strokeWidth={2.25}
                dot={serie.length <= 16 ? { r: 2.5, fill: COLOR_TINTA, strokeWidth: 0 } : false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: COLOR_TINTA }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 px-2 text-[11px] text-gris-500">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4" style={{ background: COLOR_TINTA }} />
            {textoRango(desdeReal, elegido.actual.hasta)}
          </span>
          {elegido.anterior && (
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-[1.5px] border-dashed border-gris-300" />
              {textoRango(elegido.anterior.desde, elegido.anterior.hasta)}
            </span>
          )}
          <span className="ml-auto text-gris-400">{NOMBRE_GRUPO[grupo]}</span>
        </div>
      </div>
    </section>
  )
}

/** Selector de periodo al estilo de YouTube Studio: rango arriba, nombre abajo. */
function SelectorPeriodo({
  elegido,
  desdeReal,
  onElegir,
}: {
  elegido: Periodo
  desdeReal: string | null
  onElegir: (p: Periodo) => void
}) {
  const [propio, setPropio] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex items-center gap-3 rounded-[10px] bg-gris-900/[0.05] py-1.5 pl-3 pr-2 text-left outline-none hover:bg-gris-900/[0.08] focus-visible:ring-2 focus-visible:ring-gris-300 data-[state=open]:border-gris-400">
          <span className="leading-tight">
            <span className="block whitespace-nowrap text-[11px] text-gris-500">{textoRango(desdeReal, elegido.actual.hasta)}</span>
            <span className="block whitespace-nowrap text-sm font-medium">{elegido.nombre}</span>
          </span>
          <ChevronDown className="h-4 w-4 text-gris-400" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          collisionPadding={12}
          className="w-80 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto"
        >
          {MENU_PERIODOS.map((grupo, i) => (
            <div key={grupo.join()}>
              {i > 0 && <DropdownMenuSeparator />}
              {grupo.map((id) => {
                const p = periodo(id)
                return (
                  <DropdownMenuItem key={id} onSelect={() => onElegir(p)} className="flex items-center gap-2 whitespace-nowrap py-2">
                    <Check className={cn('h-4 w-4 shrink-0', elegido.id === id ? 'opacity-100' : 'opacity-0')} />
                    <span className="flex-1">{p.nombre}</span>
                    <span className="text-xs tabular-nums text-gris-400">{p.actual.desde ? textoRango(p.actual.desde, p.actual.hasta) : ''}</span>
                  </DropdownMenuItem>
                )
              })}
            </div>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setPropio(true)} className="flex items-center gap-2 py-2">
            <Check className={cn('h-4 w-4 shrink-0', elegido.id === 'personalizado' ? 'opacity-100' : 'opacity-0')} />
            Personalizado…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RangoPropioDialog
        open={propio}
        onOpenChange={setPropio}
        inicial={elegido.actual.desde ? elegido.actual : null}
        onElegir={(desde, hasta) => {
          onElegir(personalizado(desde, hasta))
          setPropio(false)
        }}
      />
    </>
  )
}

const MAX_DIAS_PROPIO = 3660 // diez años

function RangoPropioDialog({
  open,
  onOpenChange,
  inicial,
  onElegir,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  inicial: { desde: string | null; hasta: string } | null
  onElegir: (desde: string, hasta: string) => void
}) {
  const hoy = hoyISO()
  const [desde, setDesde] = useState(inicial?.desde ?? hoy)
  const [hasta, setHasta] = useState(inicial?.hasta ?? hoy)
  const error = !desde || !hasta
    ? 'Elige las dos fechas'
    : desde > hasta
      ? 'La fecha de inicio va antes que la final'
      : hasta > hoy
        ? 'La fecha final no puede ser futura'
        : diasEntre(desde, hasta) > MAX_DIAS_PROPIO
          ? 'Máximo 10 años'
          : null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Periodo personalizado</DialogTitle>
          <DialogDescription>Se compara con la misma cantidad de días justo antes.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!error) onElegir(desde, hasta)
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1.5 block font-medium">Desde</span>
              <CampoFecha etiqueta="Desde" valor={desde} max={hoy} onCambio={setDesde} />
            </label>
            <label className="text-sm">
              <span className="mb-1.5 block font-medium">Hasta</span>
              <CampoFecha etiqueta="Hasta" valor={hasta} max={hoy} onCambio={setHasta} />
            </label>
          </div>
          <p className={cn('text-xs', error ? 'text-apple-rojo-texto' : 'text-gris-500')} role={error ? 'alert' : undefined}>
            {error ?? `${diasEntre(desde, hasta).toLocaleString('es-CO')} días`}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={boton('contorno')} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton('tinta')} disabled={!!error}>
              Aplicar
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Variacion({ valor, antes }: { valor: number | null; antes: string }) {
  if (valor === null) return <p className="mt-1 text-xs text-gris-400">Antes: 0</p>
  if (Math.abs(valor) < 0.5) return <p className="mt-1 text-xs text-gris-400">Igual que antes ({antes})</p>
  const sube = valor > 0
  const Icono = sube ? ArrowUp : ArrowDown
  return (
    <p className={cn('mt-1 flex items-center gap-1 whitespace-nowrap text-xs', sube ? 'text-apple-verde-texto' : 'text-apple-rojo-texto')}>
      <Icono className="h-3 w-3 shrink-0" />
      {Math.abs(valor).toLocaleString('es-CO', { maximumFractionDigits: 0 })} %
      {/* En el celular no cabe «antes …»: se ve desde tablet. */}
      <span className="hidden truncate text-gris-400 sm:inline">· antes {antes}</span>
    </p>
  )
}

interface Punto {
  periodo: string
  actual: number
  anterior: number | null
  periodoAnterior?: string
}

function Burbuja({
  active,
  payload,
  formato,
  nombre,
  grupo,
}: {
  active?: boolean
  payload?: { payload?: unknown }[]
  formato: (n: number) => string
  nombre: string
  grupo: GrupoActividad
}) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload as Punto
  return (
    <div className="min-w-52 rounded-xl border border-superficie/80 bg-superficie/85 px-3 py-2.5 text-xs shadow-lg backdrop-blur-xl">
      <p className="text-gris-500">{nombre}</p>
      <div className="mt-2 flex items-baseline justify-between gap-4">
        <span>{etiquetaLarga(p.periodo, grupo)}</span>
        <span className="font-semibold tabular-nums">{formato(p.actual)}</span>
      </div>
      {p.periodoAnterior && p.anterior !== null && (
        <div className="mt-1 flex items-baseline justify-between gap-4 text-gris-400">
          <span>{etiquetaLarga(p.periodoAnterior, grupo)}</span>
          <span className="tabular-nums">{formato(p.anterior)}</span>
        </div>
      )}
    </div>
  )
}
