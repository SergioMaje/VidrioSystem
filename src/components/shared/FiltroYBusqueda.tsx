import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ListFilter, Plus, Search, X } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/** Botón redondo de vidrio, como los de la barra de herramientas de iOS. Se encoge al tocarlo. */
export const vidrio =
  'border border-superficie/80 bg-superficie/70 text-gris-700 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_6px_16px_-6px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-[background-color,color,transform] duration-200 hover:bg-superficie hover:text-gris-900 active:scale-90'

/**
 * Lugar junto a las pestañas de una página (Cotizaciones, Inventario…) donde se ponen los
 * botones de la pestaña abierta, para no gastar una fila aparte. Ver `FilaPestanas`.
 */
export const ID_ACCIONES_PESTANAS = 'acciones-pestanas'

/** Fila de pestañas con el lugar para los botones de vidrio a la derecha (en el celular bajan). */
export function FilaPestanas({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      {children}
      <div id={ID_ACCIONES_PESTANAS} className="flex flex-1 basis-auto justify-end" />
    </div>
  )
}

export interface OpcionFiltro {
  valor: string
  etiqueta: string
  cantidad?: number
}

export interface GrupoFiltro {
  /** Título del grupo en el menú (si hay más de uno): «Categoría», «Existencias»… */
  titulo?: string
  valor: string
  /** La opción «sin filtrar» (Todas, Todos): con ella no sale la etiqueta azul. */
  todas: string
  opciones: OpcionFiltro[]
  onCambio: (v: string) => void
}

interface Props {
  busqueda: string
  onBusqueda: (v: string) => void
  placeholder?: string
  grupos?: GrupoFiltro[]
  /** Botón azul «+» para crear (Nueva cotización, Nuevo cliente…). */
  nuevo?: { etiqueta: string; onClick: () => void }
  /** Algo más al lado de los botones (poco común). */
  extra?: ReactNode
  className?: string
  /** Quedarse donde se pone, aunque haya fila de pestañas (la página ya lo llevó allá). */
  enSuLugar?: boolean
}

/**
 * Búsqueda y filtros en botones redondos de vidrio, al estilo de iOS:
 *  · la lupa se estira hasta volverse la barra de búsqueda (Esc o × la cierran);
 *  · el filtro despliega su menú desde el botón, creciendo con rebote (animación en index.css);
 *  · cada filtro elegido sale como etiqueta azul para ver qué se está viendo y quitarlo.
 * Se usa en todas las listas, en celular y en computador. La tecla «/» abre la búsqueda (data-busqueda).
 */
export function FiltroYBusqueda(props: Props) {
  // Si la página tiene fila de pestañas, los botones van allá; si no, aquí mismo.
  const [destino, setDestino] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setDestino(props.enSuLugar ? null : document.getElementById(ID_ACCIONES_PESTANAS)), [props.enSuLugar])
  return destino ? createPortal(<Barra {...props} className={cn(props.className, 'w-full')} />, destino) : <Barra {...props} />
}

function Barra({ busqueda, onBusqueda, placeholder = 'Buscar', grupos = [], nuevo, extra, className }: Omit<Props, 'enSuLugar'>) {
  const [buscando, setBuscando] = useState(busqueda !== '')
  const campo = useRef<HTMLInputElement>(null)
  // Si el menú se abrió con el dedo o el mouse, al cerrarlo el foco no vuelve al botón (no queda el anillo).
  const conPuntero = useRef(false)
  const activos = grupos
    .map((g) => ({ g, o: g.opciones.find((o) => o.valor === g.valor) }))
    .filter(({ g, o }) => g.valor !== g.todas && o)
  const varios = grupos.length > 1

  useEffect(() => {
    if (buscando) campo.current?.focus()
  }, [buscando])

  const cerrarBusqueda = () => {
    onBusqueda('')
    setBuscando(false)
  }

  return (
    <div className={cn('flex min-h-9 items-center gap-2', className)}>
      {/* Lo que se está filtrando. En el celular se esconde mientras se busca, para dar espacio. */}
      {activos.length > 0 && (
        <div className={cn('flex min-w-0 flex-wrap gap-1.5', buscando && 'hidden sm:flex')}>
          {activos.map(({ g, o }) => (
            <button
              key={g.titulo ?? g.valor}
              type="button"
              onClick={() => g.onCambio(g.todas)}
              aria-label={`Quitar el filtro ${o!.etiqueta}`}
              className="aviso-app-entrada inline-flex h-8 max-w-full shrink-0 items-center gap-1.5 rounded-full bg-apple-azul/10 pl-3 pr-2 text-[13px] font-medium text-apple-azul transition-[background-color,transform] hover:bg-apple-azul/15 active:scale-95"
            >
              <span className="truncate">{o!.etiqueta}</span>
              {o!.cantidad != null && <span className="tabular-nums text-apple-azul/70">{o!.cantidad}</span>}
              <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
            </button>
          ))}
        </div>
      )}

      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
        {/* La lupa se estira hasta volverse la barra de búsqueda. */}
        <div
          className={cn(
            vidrio,
            // Después del vidrio, para que estas ganen: se estira despacio y con rebote.
            'relative h-9 min-w-0 overflow-hidden rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.34,1.45,0.64,1)] active:scale-100',
            buscando ? 'w-full sm:w-72' : 'w-9'
          )}
        >
          <button
            type="button"
            aria-label="Buscar"
            onClick={() => setBuscando(true)}
            tabIndex={buscando ? -1 : 0}
            className={cn(
              'absolute inset-y-0 left-0 flex w-9 items-center justify-center transition-transform duration-300',
              !buscando && 'active:scale-90'
            )}
          >
            <Search className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <input
            ref={campo}
            data-busqueda
            onFocus={() => setBuscando(true)}
            value={busqueda}
            onChange={(e) => onBusqueda(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && cerrarBusqueda()}
            onBlur={() => busqueda === '' && setBuscando(false)}
            placeholder={placeholder}
            aria-label={placeholder}
            maxLength={80}
            tabIndex={buscando ? 0 : -1}
            className={cn(
              'bg-transparent h-full w-full border-0 pl-9 pr-9 text-sm text-gris-900 outline-none transition-[opacity,transform] duration-300 placeholder:text-gris-400',
              buscando ? 'translate-x-0 opacity-100 delay-150' : 'pointer-events-none -translate-x-2 opacity-0'
            )}
          />
          {buscando && (
            <button
              type="button"
              aria-label="Cerrar la búsqueda"
              onMouseDown={(e) => e.preventDefault()}
              onClick={cerrarBusqueda}
              className="aviso-app-entrada absolute inset-y-0 right-0 flex w-9 items-center justify-center"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gris-400/80 text-white">
                <X className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
            </button>
          )}
        </div>

        {grupos.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Filtrar"
                onPointerDown={() => (conPuntero.current = true)}
                onKeyDown={() => (conPuntero.current = false)}
                className={cn(
                  vidrio,
                  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40 data-[state=open]:scale-90 data-[state=open]:bg-superficie',
                  activos.length > 0 && 'text-apple-azul hover:text-apple-azul'
                )}
              >
                <ListFilter className="h-4 w-4" strokeWidth={2.25} />
                {activos.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-apple-azul px-1 text-[10px] font-semibold text-white ring-2 ring-superficie">
                    {activos.length}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            {/* Sale del botón creciendo con rebote, como los menús de iOS. En el computador se
                abre a lo ancho: cada grupo es una columna y las listas largas van en dos, para
                que todo se vea sin cortar textos ni tener que bajar. */}
            <DropdownMenuContent
              align="end"
              sideOffset={10}
              collisionPadding={16}
              onCloseAutoFocus={(e) => conPuntero.current && e.preventDefault()}
              className={cn(
                'max-h-[min(40rem,var(--radix-dropdown-menu-content-available-height))] w-[min(20rem,calc(100vw-2rem))] origin-[var(--radix-dropdown-menu-content-transform-origin)] overflow-y-auto rounded-2xl border-superficie/80 bg-superficie/85 p-1.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.35)] backdrop-blur-2xl',
                'sm:w-max sm:max-w-[min(48rem,calc(100vw-2rem))] sm:p-2',
                // La animación de resorte vive en index.css (.menu-resorte): más marcada que la de los demás menús.
                'menu-resorte'
              )}
            >
              <div className="sm:flex sm:items-stretch sm:gap-2">
                {grupos.map((g, i) => {
                  const largo = g.opciones.length > 8
                  return (
                    <Fragment key={g.titulo ?? i}>
                      {i > 0 && <div role="separator" className="mx-1 my-1.5 h-px bg-gris-900/[0.07] sm:mx-0 sm:my-1 sm:h-auto sm:w-px" />}
                      <div className={cn('min-w-0', largo ? 'sm:min-w-[30rem]' : 'sm:min-w-[13rem] sm:max-w-[17rem]')}>
                        {varios && g.titulo && (
                          <DropdownMenuLabel className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-gris-400">
                            {g.titulo}
                          </DropdownMenuLabel>
                        )}
                        <div className={cn(largo && 'sm:grid sm:grid-cols-2 sm:gap-x-1')}>
                          {g.opciones.map((o) => (
                            <DropdownMenuItem
                              key={o.valor}
                              onSelect={() => g.onCambio(o.valor)}
                              className={cn(
                                'gap-2 rounded-lg py-2.5 pl-2.5 pr-3 text-[14px] leading-snug',
                                o.valor === g.valor && 'font-medium text-apple-azul'
                              )}
                            >
                              <Check className={cn('h-4 w-4 shrink-0 text-apple-azul', o.valor === g.valor ? 'opacity-100' : 'opacity-0')} />
                              <span className="flex-1">{o.etiqueta}</span>
                              {o.cantidad != null && <span className="tabular-nums text-gris-400">{o.cantidad}</span>}
                            </DropdownMenuItem>
                          ))}
                        </div>
                      </div>
                    </Fragment>
                  )
                })}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {extra}

        {nuevo && (
          <button
            type="button"
            onClick={nuevo.onClick}
            aria-label={nuevo.etiqueta}
            title={nuevo.etiqueta}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#2f8cff] to-[#0071e3] text-white shadow-[0_4px_12px_-3px_rgba(0,113,227,0.55)] transition-transform duration-200 active:scale-90"
          >
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  )
}
