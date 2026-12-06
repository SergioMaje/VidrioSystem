import { useEffect, useRef, useState } from 'react'
import { Check, ListFilter, Search, X } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/** Botón redondo de vidrio, como los de la barra de herramientas de iOS. */
const vidrio =
  'border border-superficie/80 bg-superficie/70 text-gris-700 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_6px_16px_-6px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-colors hover:bg-superficie hover:text-gris-900'

interface Props<T extends string> {
  filtro: T
  onFiltro: (v: T) => void
  /** El filtro «sin filtrar» (Todas, Todos): con él no sale la etiqueta. */
  todas: T
  opciones: { valor: T; etiqueta: string; cantidad?: number }[]
  busqueda: string
  onBusqueda: (v: string) => void
  placeholder?: string
}

/**
 * Filtro y búsqueda del panel en dos botones de vidrio. El filtro despliega su lista con
 * una animación desde el botón; la lupa se estira hasta volverse la barra de búsqueda.
 * Con un filtro elegido aparece una etiqueta para saber qué se está viendo y quitarlo.
 */
export function FiltroYBusqueda<T extends string>({
  filtro, onFiltro, todas, opciones, busqueda, onBusqueda, placeholder = 'Buscar',
}: Props<T>) {
  const [buscando, setBuscando] = useState(busqueda !== '')
  const campo = useRef<HTMLInputElement>(null)
  const elegida = opciones.find((o) => o.valor === filtro)
  const filtrando = filtro !== todas

  useEffect(() => {
    if (buscando) campo.current?.focus()
  }, [buscando])

  const cerrarBusqueda = () => {
    onBusqueda('')
    setBuscando(false)
  }

  return (
    <div className="flex h-9 items-center gap-2">
      {/* Qué se está viendo. En el celular se esconde mientras se busca, para dar espacio. */}
      {filtrando && elegida && (
        <button
          type="button"
          onClick={() => onFiltro(todas)}
          aria-label={`Quitar el filtro ${elegida.etiqueta}`}
          className={cn(
            'aviso-app-entrada inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-apple-azul/10 pl-3 pr-2 text-[13px] font-medium text-apple-azul transition-colors hover:bg-apple-azul/15',
            buscando && 'hidden sm:inline-flex'
          )}
        >
          {elegida.etiqueta}
          {elegida.cantidad != null && <span className="tabular-nums text-apple-azul/70">{elegida.cantidad}</span>}
          <X className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
      )}

      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
        {/* La lupa se estira hasta volverse la barra de búsqueda. */}
        <div
          className={cn(
            'relative h-9 min-w-0 overflow-hidden rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
            vidrio,
            buscando ? 'w-full sm:w-72' : 'w-9'
          )}
        >
          <button
            type="button"
            aria-label="Buscar"
            onClick={() => setBuscando(true)}
            tabIndex={buscando ? -1 : 0}
            className="absolute inset-y-0 left-0 flex w-9 items-center justify-center"
          >
            <Search className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <input
            ref={campo}
            value={busqueda}
            onChange={(e) => onBusqueda(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && cerrarBusqueda()}
            onBlur={() => busqueda === '' && setBuscando(false)}
            placeholder={placeholder}
            aria-label={placeholder}
            maxLength={80}
            tabIndex={buscando ? 0 : -1}
            className={cn(
              'bg-transparent h-full w-full border-0 pl-9 pr-9 text-sm text-gris-900 outline-none placeholder:text-gris-400 transition-opacity duration-200',
              buscando ? 'opacity-100 delay-100' : 'pointer-events-none opacity-0'
            )}
          />
          {buscando && (
            <button
              type="button"
              aria-label="Cerrar la búsqueda"
              onMouseDown={(e) => e.preventDefault()}
              onClick={cerrarBusqueda}
              className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-gris-400 hover:text-gris-700"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gris-400/80 text-white">
                <X className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            </button>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Filtrar: ${elegida?.etiqueta ?? ''}`}
              className={cn(
                'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full data-[state=open]:bg-superficie',
                vidrio,
                filtrando && 'text-apple-azul hover:text-apple-azul'
              )}
            >
              <ListFilter className="h-4 w-4" strokeWidth={2.25} />
              {filtrando && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-apple-azul ring-2 ring-superficie" />}
            </button>
          </DropdownMenuTrigger>
          {/* Baja desde el botón (origen arriba a la derecha), como los menús de iOS. */}
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="w-60 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-2xl border-superficie/80 bg-superficie/85 p-1.5 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.28)] backdrop-blur-2xl duration-200 data-[state=open]:zoom-in-90"
          >
            {opciones.map((o) => (
              <DropdownMenuItem
                key={o.valor}
                onSelect={() => onFiltro(o.valor)}
                className="gap-2 whitespace-nowrap rounded-lg py-2.5 pl-2.5 pr-3 text-[14px]"
              >
                <Check className={cn('h-4 w-4 shrink-0', o.valor === filtro ? 'opacity-100' : 'opacity-0')} />
                <span className="flex-1">{o.etiqueta}</span>
                {o.cantidad != null && <span className="tabular-nums text-gris-400">{o.cantidad}</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
