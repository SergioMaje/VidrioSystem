import { useEffect, useMemo, useRef, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn, fechaISOLocal } from '@/lib/utils'
import { fechaCorta } from '@/pages/plataforma/fechas'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Sin límites en el campo: diez años atrás y cinco adelante (vencimientos, entregas). */
const ANIOS_ATRAS = 10
const ANIOS_ADELANTE = 5

/** Con dedo (celular, tablet): mes y año con el selector del propio equipo (ruedas en iPhone). */
const conDedo = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** Lista para elegir con el mouse (mes o año): la opción elegida queda a la vista al abrir. */
function ListaEleccion({
  opciones,
  valor,
  onCambio,
  etiqueta,
}: {
  opciones: { valor: number; texto: string }[]
  valor: number
  onCambio: (v: number) => void
  etiqueta: string
}) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = caja.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (el && caja.current) caja.current.scrollTop = el.offsetTop - caja.current.clientHeight / 2 + el.clientHeight / 2
    // Solo al abrir: después cada clic deja la lista donde está.
  }, [])
  return (
    <div ref={caja} role="group" aria-label={etiqueta} className="relative h-[196px] space-y-0.5 py-6 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_14%,black_86%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          onClick={() => onCambio(o.valor)}
          className={cn(
            'flex h-8 w-full items-center justify-center rounded-full text-sm capitalize tabular-nums transition-colors',
            o.valor === valor
              ? 'bg-superficie/90 font-semibold text-apple-azul shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_0_0.5px_rgba(0,0,0,0.06),0_2px_6px_-2px_rgba(0,0,0,0.12)]'
              : 'text-gris-600 hover:text-gris-900'
          )}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

function aISO(a: number, m: number, d: number): string {
  return `${a}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * Campo de fecha con calendario de vidrio (el <input type="date"> abre el calendario de
 * Windows, que no se puede estilizar). Valor y límites en texto ISO (AAAA-MM-DD).
 */
export function CampoFecha({
  id,
  valor,
  onCambio,
  min,
  max,
  etiqueta,
  placeholder = 'Elige la fecha',
  className,
  disabled,
  vidrio = false,
}: {
  id?: string
  valor: string
  onCambio: (iso: string) => void
  min?: string
  max?: string
  etiqueta?: string
  /** Lo que se lee sin fecha elegida (por defecto «Elige la fecha»). */
  placeholder?: string
  className?: string
  disabled?: boolean
  /** Campo de vidrio (blanco translúcido) para barras sobre el fondo de la página, no dentro de formularios. */
  vidrio?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  // Como en iOS: tocar «Noviembre 2026» cambia a elegir mes y año sin pasar mes por mes.
  const [eligiendoMes, setEligiendoMes] = useState(false)
  // Fecha local (la de UTC ya es «mañana» después de las 7 p. m. en Colombia).
  const hoy = fechaISOLocal(new Date())
  const base = valor || max || hoy
  const [vista, setVista] = useState(() => ({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 }))

  const celdas = useMemo(() => {
    const primero = (new Date(Date.UTC(vista.a, vista.m, 1)).getUTCDay() + 6) % 7 // lunes = 0
    const dias = new Date(Date.UTC(vista.a, vista.m + 1, 0)).getUTCDate()
    return [...Array<null>(primero).fill(null), ...Array.from({ length: dias }, (_, i) => i + 1)]
  }, [vista])

  const mover = (delta: number) =>
    setVista((v) => {
      const m = v.m + delta
      return { a: v.a + Math.floor(m / 12), m: ((m % 12) + 12) % 12 }
    })

  const hoyPermitido = !(min && hoy < min) && !(max && hoy > max)
  // Los años salen de los límites del campo: si no deja fechas futuras, el último es el actual.
  const anioHoy = Number(hoy.slice(0, 4))
  const anioFin = Math.max(max ? Number(max.slice(0, 4)) : anioHoy + ANIOS_ADELANTE, vista.a)
  const anioInicio = Math.min(min ? Number(min.slice(0, 4)) : anioHoy - ANIOS_ATRAS, vista.a)
  const anios = Array.from({ length: anioFin - anioInicio + 1 }, (_, i) => anioFin - i)

  return (
    <Popover.Root
      open={abierto}
      onOpenChange={(v) => {
        if (v) setVista({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 })
        setEligiendoMes(false)
        setAbierto(v)
      }}
    >
      <Popover.Trigger
        id={id}
        aria-label={etiqueta}
        disabled={disabled}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-[10px] px-3 text-left text-sm text-gris-900 transition-colors data-[state=open]:bg-superficie data-[state=open]:shadow-[0_0_0_1px_rgba(0,113,227,0.7),0_0_0_4px_rgba(0,113,227,0.18)] disabled:cursor-not-allowed disabled:opacity-50',
          vidrio
            ? 'rounded-full border border-superficie/80 bg-superficie/75 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_6px_16px_-6px_rgba(0,0,0,0.14)] backdrop-blur-xl hover:bg-superficie'
            : 'bg-gris-900/[0.05] hover:bg-gris-900/[0.08]',
          className
        )}
      >
        <span className={cn(!valor && 'text-gris-400')}>{valor ? fechaCorta(valor) : placeholder}</span>
        <CalendarDays className="h-4 w-4 text-gris-400" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label="Calendario"
          className="calendario-vidrio z-[60] w-[272px] p-3 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setEligiendoMes((v) => !v)}
              aria-expanded={eligiendoMes}
              aria-label="Elegir mes y año"
              className={cn(
                'flex items-center gap-1 rounded-full py-1 pl-1 pr-2 text-sm font-semibold capitalize transition-colors hover:bg-gris-900/[0.05]',
                eligiendoMes ? 'text-apple-azul' : 'text-gris-900'
              )}
            >
              {MESES[vista.m]} {vista.a}
              <ChevronRight className={cn('h-4 w-4 text-apple-azul transition-transform duration-200', eligiendoMes && 'rotate-90')} />
            </button>
            <div className={cn('flex gap-0.5', eligiendoMes && 'invisible')}>
              <button
                type="button"
                aria-label="Mes anterior"
                onClick={() => mover(-1)}
                className="rounded-full p-1.5 text-apple-azul hover:bg-apple-azul/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Mes siguiente"
                onClick={() => mover(1)}
                className="rounded-full p-1.5 text-apple-azul hover:bg-apple-azul/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          {eligiendoMes ? (
            <div className="space-y-2 py-1">
              {conDedo() ? (
                // Con el dedo: el selector del propio equipo (en el iPhone, sus ruedas).
                <div className="grid grid-cols-[1.5fr_1fr] gap-2">
                  <select aria-label="Mes" value={vista.m} onChange={(e) => setVista((v) => ({ ...v, m: Number(e.target.value) }))} className="h-11 w-full appearance-none rounded-[10px] bg-gris-900/[0.05] px-3 text-[15px] font-medium capitalize text-gris-900 outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40">
                    {MESES.map((nombre, m) => (
                      <option key={nombre} value={m}>
                        {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Año" value={vista.a} onChange={(e) => setVista((v) => ({ ...v, a: Number(e.target.value) }))} className="h-11 w-full appearance-none rounded-[10px] bg-gris-900/[0.05] px-3 text-[15px] font-medium capitalize text-gris-900 outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40 tabular-nums">
                    {anios.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                // Con mouse: dos listas con el estilo de la app (la del navegador en Windows se ve tosca).
                <div className="grid grid-cols-[1.4fr_1fr] gap-1 rounded-2xl bg-gris-900/[0.04] p-1">
                  <ListaEleccion etiqueta="Mes" valor={vista.m} onCambio={(m) => setVista((v) => ({ ...v, m }))} opciones={MESES.map((texto, m) => ({ valor: m, texto }))} />
                  <ListaEleccion etiqueta="Año" valor={vista.a} onCambio={(a) => setVista((v) => ({ ...v, a }))} opciones={anios.map((a) => ({ valor: a, texto: String(a) }))} />
                </div>
              )}
              <button
                type="button"
                onClick={() => setEligiendoMes(false)}
                className="h-9 w-full rounded-full bg-apple-azul/10 text-sm font-semibold text-apple-azul transition-[background-color,transform] hover:bg-apple-azul/15 active:scale-[0.98]"
              >
                Ver los días
              </button>
            </div>
          ) : (
          <>
          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-gris-400">
            {DIAS.map((d, i) => (
              <span key={i} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm">
            {celdas.map((d, i) => {
              if (d === null) return <span key={`v${i}`} />
              const iso = aISO(vista.a, vista.m, d)
              const fuera = (min && iso < min) || (max && iso > max)
              const elegido = iso === valor
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={!!fuera}
                  aria-pressed={elegido}
                  aria-label={fechaCorta(iso)}
                  onClick={() => {
                    onCambio(iso)
                    setAbierto(false)
                  }}
                  className={cn(
                    'mx-auto flex h-8 w-8 items-center justify-center rounded-full tabular-nums transition-colors',
                    elegido
                      ? 'bg-apple-azul font-semibold text-white'
                      : iso === hoy
                        ? 'font-semibold text-apple-azul hover:bg-apple-azul/10'
                        : 'text-gris-900 hover:bg-gris-900/[0.06]',
                    fuera && 'pointer-events-none text-gris-300'
                  )}
                >
                  {d}
                </button>
              )
            })}
          </div>
          {/* Volver a hoy de un toque (Mac: «Hoy» en los calendarios). */}
          <div className="mt-2 flex justify-center border-t border-gris-900/[0.06] pt-2">
            <button
              type="button"
              disabled={!hoyPermitido}
              onClick={() => {
                onCambio(hoy)
                setAbierto(false)
              }}
              className="rounded-full px-3 py-1 text-sm font-medium text-apple-azul hover:bg-apple-azul/10 disabled:text-gris-300"
            >
              Hoy
            </button>
          </div>
          </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
