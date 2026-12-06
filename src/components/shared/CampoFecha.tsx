import { useMemo, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fechaCorta } from '@/pages/plataforma/fechas'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

const ANIO_INICIO = 2000
const ANIO_FIN = new Date().getFullYear() + 5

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
}) {
  const [abierto, setAbierto] = useState(false)
  // Como en iOS: tocar «Noviembre 2026» cambia a elegir mes y año sin pasar mes por mes.
  const [eligiendoMes, setEligiendoMes] = useState(false)
  const base = valor || max || new Date().toISOString().slice(0, 10)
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

  const hoy = new Date().toISOString().slice(0, 10)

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
          'flex h-10 w-full items-center justify-between gap-2 rounded-[10px] bg-gris-900/[0.05] px-3 text-left text-sm text-gris-900 transition-colors hover:bg-gris-900/[0.08] data-[state=open]:bg-superficie data-[state=open]:shadow-[0_0_0_1px_rgba(0,113,227,0.7),0_0_0_4px_rgba(0,113,227,0.18)] disabled:cursor-not-allowed disabled:opacity-50',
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
            // Mes y año con los selectores del propio equipo: en el iPhone salen sus ruedas, en la Mac su lista.
            <div className="space-y-2 py-1">
              <div className="grid grid-cols-[1.5fr_1fr] gap-2">
                <select
                  aria-label="Mes"
                  value={vista.m}
                  onChange={(e) => setVista((v) => ({ ...v, m: Number(e.target.value) }))}
                  className="h-11 w-full appearance-none rounded-[10px] bg-gris-900/[0.05] px-3 text-[15px] font-medium capitalize text-gris-900 outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40"
                >
                  {MESES.map((nombre, m) => (
                    <option key={nombre} value={m}>
                      {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Año"
                  value={vista.a}
                  onChange={(e) => setVista((v) => ({ ...v, a: Number(e.target.value) }))}
                  className="h-11 w-full appearance-none rounded-[10px] bg-gris-900/[0.05] px-3 text-[15px] font-medium capitalize text-gris-900 outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40 tabular-nums"
                >
                  {Array.from({ length: ANIO_FIN - ANIO_INICIO + 1 }, (_, i) => ANIO_FIN - i).map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setEligiendoMes(false)}
                className="h-9 w-full rounded-full bg-apple-azul text-sm font-medium text-white transition-transform active:scale-[0.98]"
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
          </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
