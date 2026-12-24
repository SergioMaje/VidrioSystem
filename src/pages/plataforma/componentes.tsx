import { useRef, type ReactNode } from 'react'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronDown, ChevronUp, Clock, Inbox, PauseCircle, type LucideIcon } from 'lucide-react'
import { cn, formatCOP } from '@/lib/utils'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { vidrio } from './estilos'
import { useIndicador } from './indicador'
import { PiezaVidrio } from '@/components/ui/pieza-vidrio'
import type { EmpresaResumen } from '@/types/database'
import { sinUso, fechaCorta } from './fechas'
import { estadoCobro, nombrePlan, textoCobro, accionAuditoria } from './negocio'

// Piezas del panel superadmin, estilo Apple: vidrio translúcido, grises de apple.com,
// colores del sistema y animaciones con la curva de Apple (ver .panel-apple en index.css).

/** Título de la página con su descripción y, a la derecha, sus acciones. */
export function Encabezado({
  titulo,
  descripcion,
  antes,
  children,
}: {
  titulo: ReactNode
  descripcion?: ReactNode
  antes?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {antes}
        <h1 className="text-[32px] font-bold leading-tight tracking-[-0.02em] text-gris-900">{titulo}</h1>
        {descripcion && <div className="mt-1 text-[15px] text-gris-500">{descripcion}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </header>
  )
}

export type ColorCifra = 'azul' | 'verde' | 'naranja' | 'rojo' | 'morado' | 'gris'

const RELLENO: Record<ColorCifra, string> = {
  azul: 'bg-apple-azul',
  verde: 'bg-apple-verde',
  naranja: 'bg-apple-naranja',
  rojo: 'bg-apple-rojo',
  morado: 'bg-apple-morado',
  gris: 'bg-gris-300',
}

export interface CambioCifra {
  texto: ReactNode
  tono: 'bien' | 'mal' | 'aviso' | 'neutro'
  icono?: 'sube' | 'baja' | 'check'
}

/** Cuánto del total: barra fina de un solo color con el texto «X de Y …» y el porcentaje. */
export interface ProgresoCifra {
  valor: number
  total: number
  texto: string
  color?: ColorCifra
}

export interface Cifra {
  etiqueta: string
  valor: ReactNode
  nota?: ReactNode
  alerta?: boolean
  progreso?: ProgresoCifra
  /** Qué cambió (como en Bolsa): flecha o check y texto; verde si es bueno, rojo si es malo. */
  cambio?: CambioCifra
}

/**
 * Cifras principales en una sola franja de vidrio dividida por líneas finas (como los
 * resúmenes de Bolsa o Salud de Apple). Cada cifra puede mostrar de qué está compuesta.
 */
export function Cifras({ items, cargando }: { items: Cifra[]; cargando?: boolean }) {
  return (
    <div
      className={cn(
        vidrio,
        // Dos por fila desde el celular (una debajo de otra ocupaban media pantalla); cuatro en escritorio.
        'grid grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-gris-900/[0.06]',
        '[&>*:nth-child(n+3)]:border-t [&>*:nth-child(n+3)]:border-gris-900/[0.06] [&>*:nth-child(n+3)]:lg:border-t-0 [&>*:nth-child(even)]:border-l [&>*:nth-child(even)]:border-gris-900/[0.06] lg:[&>*]:border-l-0',
        // Si quedan impares, la última ocupa la fila entera.
        '[&>*:last-child:nth-child(odd)]:col-span-2 [&>*:last-child:nth-child(odd)]:lg:col-span-1'
      )}
    >
      {items.map((c) => (
        <div key={c.etiqueta} className="flex min-w-0 flex-col px-4 py-3.5 sm:px-6 sm:py-5">
          <p className="truncate text-[12px] font-medium text-gris-500 sm:text-[13px]">{c.etiqueta}</p>
          {cargando ? (
            <>
              <Esqueleto className="mt-3 h-8 w-28" />
              <Esqueleto className="mt-4 h-1.5 w-full rounded-full" />
            </>
          ) : (
            <>
              <p
                className={cn(
                  'mt-1 truncate text-[22px] font-semibold leading-tight tabular-nums tracking-[-0.02em] sm:mt-1.5 sm:text-[34px] sm:tracking-[-0.03em]',
                  c.alerta ? 'text-apple-rojo-texto' : 'text-gris-900'
                )}
              >
                {c.valor}
              </p>
              {c.cambio ? <Cambio {...c.cambio} /> : c.progreso ? <Progreso {...c.progreso} /> : c.nota && <p className="mt-auto pt-1.5 text-[11px] leading-snug text-gris-500 sm:pt-2 sm:text-xs">{c.nota}</p>}
            </>
          )}
        </div>
      ))}
    </div>
  )
}

function Cambio({ texto, tono, icono }: CambioCifra) {
  const Icono = icono === 'sube' ? ArrowUpRight : icono === 'baja' ? ArrowDownRight : icono === 'check' ? CheckCircle2 : null
  return (
    <p
      className={cn(
        'mt-auto flex items-start gap-1 pt-1.5 text-[11px] font-medium leading-snug sm:items-center sm:pt-3 sm:text-[13px]',
        tono === 'bien' ? 'text-apple-verde-texto' : tono === 'mal' ? 'text-apple-rojo-texto' : tono === 'aviso' ? 'text-apple-naranja-texto' : 'text-gris-500'
      )}
    >
      {Icono && <Icono className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={2.4} />}
      <span className="line-clamp-2 sm:truncate">{texto}</span>
    </p>
  )
}

function Progreso({ valor, total, texto, color = 'azul' }: ProgresoCifra) {
  const pct = total > 0 ? Math.round((valor / total) * 100) : 0
  return (
    <div className="mt-auto pt-2.5 sm:pt-4">
      <div className="flex items-baseline justify-between gap-2 text-[11px] sm:gap-3 sm:text-xs">
        <span className="truncate text-gris-500">{texto}</span>
        <span className="shrink-0 font-medium tabular-nums text-gris-700">{pct} %</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={texto}
        className="mt-2 h-1 overflow-hidden rounded-full bg-gris-900/[0.07]"
      >
        <div className={cn('h-full rounded-full transition-[width] duration-700', RELLENO[color])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/** Bloque de vidrio con título arriba. */
export function Seccion({
  titulo,
  descripcion,
  accion,
  children,
  className,
  sinRelleno,
}: {
  titulo?: ReactNode
  descripcion?: ReactNode
  accion?: ReactNode
  children: ReactNode
  className?: string
  sinRelleno?: boolean
}) {
  return (
    <section className={cn('overflow-hidden', vidrio, className)}>
      {(titulo || accion) && (
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0">
            {titulo && <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-gris-900">{titulo}</h2>}
            {descripcion && <p className="mt-0.5 text-xs text-gris-500">{descripcion}</p>}
          </div>
          {accion}
        </div>
      )}
      <div className={cn(!sinRelleno ? 'p-5 pt-3' : 'pt-2')}>{children}</div>
    </section>
  )
}

/**
 * Pieza de vidrio que se desliza bajo el elemento activo con efecto de agua: llega con un
 * leve rebote (curva con sobrepaso) y la gota se estira en el sentido del movimiento.
 */

export { PiezaVidrio } from '@/components/ui/pieza-vidrio'

export interface Segmento<T extends string> {
  valor: T
  etiqueta: ReactNode
  /** Sin resultados (p. ej. «Suspendidas 0»): se ve más claro, pero se puede elegir. */
  atenuado?: boolean
}

/** Control segmentado de Apple: pista gris y una pieza blanca que se desliza a la opción elegida. */
export function Segmentos<T extends string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
  className,
}: {
  opciones: Segmento<T>[]
  valor: T
  onCambio: (v: T) => void
  etiqueta: string
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const pos = useIndicador(ref, '[aria-checked="true"]')
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={etiqueta}
      // En el celular, si no caben, se deslizan de lado (sin barra visible).
      className={cn('relative inline-flex h-9 max-w-full items-stretch overflow-x-auto rounded-[11px] bg-gris-900/[0.06] p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
    >
      <PiezaVidrio pos={pos} />
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={o.valor === valor}
          onClick={() => onCambio(o.valor)}
          className={cn(
            'relative z-10 flex shrink-0 items-center whitespace-nowrap rounded-[8px] px-2.5 text-[13px] font-medium transition-colors duration-300 sm:px-3.5',
            o.valor === valor ? 'text-gris-900' : o.atenuado ? 'text-gris-400/80 hover:text-gris-600' : 'text-gris-500 hover:text-gris-800'
          )}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  )
}

/** Estado vacío: ícono en un círculo de vidrio y el texto debajo. `bien` = todo en orden (verde). */
export function Vacio({ children, icono: Icono = Inbox, bien }: { children: ReactNode; icono?: LucideIcon; bien?: boolean }) {
  const I = bien ? CheckCircle2 : Icono
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
      <span
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-b from-superficie to-superficie/60 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.08),0_4px_12px_-4px_rgba(0,0,0,0.12)]',
          bien ? 'text-apple-verde' : 'text-gris-400'
        )}
      >
        <I className="h-5 w-5" strokeWidth={1.8} />
      </span>
      <p className="max-w-xs text-sm text-gris-500">{children}</p>
    </div>
  )
}

/** Bloque gris con brillo que pasa: lo que va a aparecer, mientras carga. */
export function Esqueleto({ className }: { className?: string }) {
  return <span aria-hidden className={cn('esqueleto block rounded-lg', className)} />
}

/** Filas de carga para tablas y listas (en vez de una ruedita). */
export function Cargando({ filas = 4, className }: { filas?: number; className?: string }) {
  return (
    <div role="status" aria-label="Cargando" className={cn('space-y-4 p-5', className)}>
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <Esqueleto className="h-9 w-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Esqueleto className={cn('h-3', i % 2 ? 'w-2/5' : 'w-1/2')} />
            <Esqueleto className={cn('h-2.5', i % 2 ? 'w-1/4' : 'w-1/3')} />
          </div>
          <Esqueleto className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

/**
 * Etiquetas de vidrio neutras: el color solo enciende el punto (con un brillo suave). El
 * texto va en gris oscuro, salvo el rojo, que se reserva para lo grave (suspender).
 */
const TONOS = {
  stone: { punto: 'bg-gris-400', brillo: '', texto: 'text-gris-700' },
  emerald: { punto: 'bg-apple-verde', brillo: 'shadow-[0_0_6px_1px_rgba(52,199,89,0.55)]', texto: 'text-gris-800' },
  amber: { punto: 'bg-apple-naranja', brillo: 'shadow-[0_0_6px_1px_rgba(255,149,0,0.55)]', texto: 'text-gris-800' },
  red: { punto: 'bg-apple-rojo', brillo: 'shadow-[0_0_6px_1px_rgba(255,59,48,0.55)]', texto: 'text-apple-rojo-texto' },
  blue: { punto: 'bg-apple-azul', brillo: 'shadow-[0_0_6px_1px_rgba(0,113,227,0.5)]', texto: 'text-gris-800' },
  violet: { punto: 'bg-apple-morado', brillo: 'shadow-[0_0_6px_1px_rgba(175,82,222,0.5)]', texto: 'text-gris-800' },
} as const

export type Tono = keyof typeof TONOS

/** Estado en una tabla, como en Mail o Finder: punto de color y texto, sin cápsula. */
export function Etiqueta({ tono = 'stone', children }: { tono?: Tono; children: ReactNode }) {
  const t = TONOS[tono]
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]', t.texto)}>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', t.punto)} />
      {children}
    </span>
  )
}

/** Acción de la auditoría: texto normal; solo lo grave (suspender) va en rojo. */
export function AccionRegistrada({ accion }: { accion: string }) {
  const a = accionAuditoria(accion)
  return <span className={cn('text-[13px]', a.tono === 'red' ? 'font-medium text-apple-rojo-texto' : 'text-gris-900')}>{a.nombre}</span>
}

/** `borrarEl`: si tiene borrado programado, se dice cuándo en vez de «Suspendida». */
export function EstadoEmpresa({ empresa, borrarEl }: { empresa: EmpresaResumen; borrarEl?: string }) {
  if (borrarEl) return <Etiqueta tono="red">Se borra el {fechaCorta(borrarEl)}</Etiqueta>
  if (!empresa.activa) return <Etiqueta tono="red">Suspendida</Etiqueta>
  if (sinUso(empresa)) return <Etiqueta tono="amber">Sin uso</Etiqueta>
  return <Etiqueta tono="emerald">Activa</Etiqueta>
}

export function PlanEmpresaTexto({ empresa }: { empresa: EmpresaResumen }) {
  const dePago = empresa.plan === 'mensual' || empresa.plan === 'anual'
  return (
    <div className="leading-tight">
      <p className="text-gris-900">{nombrePlan(empresa.plan)}</p>
      {dePago && (
        <p className="text-xs text-gris-500 tabular-nums">
          {formatCOP(empresa.valor_plan)} / {empresa.plan === 'anual' ? 'año' : 'mes'}
        </p>
      )}
    </div>
  )
}

export function CobroEmpresa({ empresa }: { empresa: EmpresaResumen }) {
  if (!empresa.proximo_cobro || empresa.plan === 'gratis') return <span className="text-gris-300">—</span>
  const estado = estadoCobro(empresa)
  return (
    <div className="leading-tight">
      <p className="tabular-nums text-gris-900">{fechaCorta(empresa.proximo_cobro)}</p>
      <p
        className={cn(
          'text-xs',
          estado === 'vencido' ? 'font-medium text-apple-rojo-texto' : estado === 'por_vencer' ? 'text-apple-naranja-texto' : 'text-gris-500'
        )}
      >
        {empresa.plan === 'prueba' ? 'Fin de la prueba' : textoCobro(empresa.proximo_cobro)}
      </p>
    </div>
  )
}

/** Iniciales de una vidriería, como monograma. */
/** Degradados suaves para los avatares (como los contactos de iOS, pero con color). */
const TONOS_AVATAR = [
  'from-[#5ac8fa] to-[#0a84ff]',
  'from-[#a78bfa] to-[#7c3aed]',
  'from-[#34d399] to-[#059669]',
  'from-[#fbbf24] to-[#f59e0b]',
  'from-[#f472b6] to-[#db2777]',
  'from-[#a1a1aa] to-[#71717a]',
]

export function Iniciales({ nombre, className }: { nombre: string; className?: string }) {
  const letras = nombre
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter((p) => p.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(p))
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
  const tono = TONOS_AVATAR[[...nombre].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TONOS_AVATAR.length]
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]',
        tono,
        className
      )}
    >
      {letras || '?'}
    </span>
  )
}

/**
 * Lista desplegable con el menú de vidrio del panel (la <select> nativa del navegador no se
 * puede estilizar y se ve de Windows).
 */
export function Desplegable<T extends string>({
  valor,
  onCambio,
  opciones,
  etiqueta,
  className,
}: {
  valor: T
  onCambio: (v: T) => void
  /** `cantidad` va a la derecha de la opción, en gris, y también en el campo cerrado. */
  opciones: { valor: T; etiqueta: string; cantidad?: number }[]
  etiqueta: string
  className?: string
}) {
  const elegida = opciones.find((o) => o.valor === valor)
  return (
    <Select value={valor} onValueChange={(v) => onCambio(v as T)}>
      <SelectTrigger aria-label={etiqueta} className={cn('h-9 w-auto min-w-[8.5rem] gap-2 rounded-[10px] px-3 text-sm text-gris-900', className)}>
        <span className="flex min-w-0 flex-1 items-center text-left">
          <span className="truncate font-medium">
            <SelectValue />
          </span>
          {elegida?.cantidad != null && <span className="ml-2 shrink-0 tabular-nums text-gris-400">{elegida.cantidad}</span>}
        </span>
      </SelectTrigger>
      {/* Alto según el espacio libre: con un tope fijo la flecha de desplazamiento quedaba
          encima de la última opción y al pasar el mouse movía la lista en vez de elegir. */}
      <SelectContent
        position="popper"
        sideOffset={6}
        className="max-h-[min(30rem,var(--radix-select-content-available-height))] min-w-[max(var(--radix-select-trigger-width),14rem)] rounded-xl [&>[data-radix-select-viewport]]:min-w-0 [&>[data-radix-select-viewport]]:p-1.5"
      >
        {opciones.map((o) => (
          <SelectItem
            key={o.valor}
            value={o.valor}
            extra={o.cantidad}
            className="whitespace-nowrap rounded-lg py-2.5 pl-9 pr-3 text-[14px] [&>span:first-child]:left-3"
          >
            {o.etiqueta}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const AVISOS = {
  rojo: { icono: PauseCircle, circulo: 'from-[#ff6961] to-[#ff3b30]', fondo: 'from-superficie/85 to-apple-rojo/[0.08]' },
  naranja: { icono: Clock, circulo: 'from-[#ffb340] to-[#ff9500]', fondo: 'from-superficie/85 to-apple-naranja/[0.08]' },
  aviso: { icono: AlertTriangle, circulo: 'from-[#ffb340] to-[#ff9500]', fondo: 'from-superficie/85 to-apple-naranja/[0.08]' },
} as const

/**
 * Aviso con el aspecto de una notificación de Apple: tarjeta de vidrio, ícono de color en un
 * círculo, título oscuro, detalle gris y la acción a la derecha. `compacto` para diálogos.
 */
export function Aviso({
  tono,
  titulo,
  children,
  accion,
  icono,
  compacto,
}: {
  tono: keyof typeof AVISOS
  titulo: ReactNode
  children?: ReactNode
  accion?: ReactNode
  icono?: LucideIcon
  compacto?: boolean
}) {
  const t = AVISOS[tono]
  const Icono = icono ?? t.icono
  return (
    <div
      role={tono === 'rojo' ? 'alert' : 'status'}
      className={cn(
        'flex items-center gap-3.5 bg-gradient-to-br backdrop-blur-xl',
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_0_0.5px_rgba(0,0,0,0.07),0_8px_24px_-10px_rgba(0,0,0,0.18)]',
        t.fondo,
        compacto ? 'rounded-xl px-3.5 py-3' : 'rounded-2xl px-4 py-3.5'
      )}
    >
      <span
        className={cn(
          'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]',
          t.circulo,
          compacto ? 'h-8 w-8' : 'h-9 w-9'
        )}
      >
        <Icono className={compacto ? 'h-4 w-4' : 'h-[18px] w-[18px]'} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold leading-snug text-gris-900">{titulo}</p>
        {children && <div className="mt-0.5 leading-snug text-gris-600">{children}</div>}
      </div>
      {accion && <div className="shrink-0">{accion}</div>}
    </div>
  )
}

export interface Orden<C extends string> {
  campo: C
  dir: 'asc' | 'desc'
}

/**
 * Título de columna que ordena la tabla al hacer clic, como en Finder: la primera vez en el
 * sentido natural de la columna (`primero`), la segunda lo invierte. Muestra la flecha.
 */
export function ThOrden<C extends string>({
  campo,
  orden,
  onOrden,
  children,
  derecha,
  primero = 'asc',
  className,
}: {
  campo: C
  orden: Orden<C>
  onOrden: (o: Orden<C>) => void
  children: ReactNode
  derecha?: boolean
  primero?: 'asc' | 'desc'
  className?: string
}) {
  const activo = orden.campo === campo
  const Flecha = activo && orden.dir === 'asc' ? ChevronUp : ChevronDown
  return (
    <th
      aria-sort={activo ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('px-4 py-2.5 text-xs font-medium', derecha ? 'text-right' : 'text-left', className)}
    >
      <button
        type="button"
        onClick={() => onOrden({ campo, dir: activo ? (orden.dir === 'asc' ? 'desc' : 'asc') : primero })}
        className={cn(
          'group/orden inline-flex items-center gap-1 rounded transition-colors',
          derecha && 'flex-row-reverse',
          activo ? 'text-gris-900' : 'text-gris-500 hover:text-gris-800'
        )}
      >
        {children}
        <Flecha
          className={cn('h-3.5 w-3.5 transition-opacity', activo ? 'opacity-100' : 'opacity-0 group-hover/orden:opacity-50')}
          strokeWidth={2.4}
        />
      </button>
    </th>
  )
}
