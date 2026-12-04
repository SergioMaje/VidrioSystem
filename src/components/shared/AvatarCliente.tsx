import { Building2, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { iniciales } from '@/lib/contacto'

/** Colores que se pueden elegir para la esfera del cliente. Null = gris (por defecto). */
export const COLORES_CLIENTE = [
  { valor: 'azul', nombre: 'Azul', clase: 'from-[#5ac8fa] to-[#0a84ff]' },
  { valor: 'cian', nombre: 'Turquesa', clase: 'from-[#5eead4] to-[#0d9488]' },
  { valor: 'verde', nombre: 'Verde', clase: 'from-[#34d399] to-[#059669]' },
  { valor: 'amarillo', nombre: 'Amarillo', clase: 'from-[#fde047] to-[#eab308]' },
  { valor: 'naranja', nombre: 'Naranja', clase: 'from-[#fdba74] to-[#f97316]' },
  { valor: 'rojo', nombre: 'Rojo', clase: 'from-[#fca5a5] to-[#ef4444]' },
  { valor: 'rosa', nombre: 'Rosa', clase: 'from-[#f472b6] to-[#db2777]' },
  { valor: 'morado', nombre: 'Morado', clase: 'from-[#a78bfa] to-[#7c3aed]' },
] as const

export type ColorCliente = (typeof COLORES_CLIENTE)[number]['valor']

export const GRIS_CLIENTE = 'from-gris-400 to-gris-600'

export function claseColorCliente(color: string | null | undefined) {
  return COLORES_CLIENTE.find((c) => c.valor === color)?.clase ?? GRIS_CLIENTE
}

interface AvatarClienteProps {
  nombre: string
  color?: string | null
  /** Las empresas muestran un edificio en vez de iniciales. */
  empresa?: boolean
  className?: string
  iconoClassName?: string
}

/** Esfera con las iniciales del cliente, en su color (gris si no tiene). */
export function AvatarCliente({ nombre, color, empresa, className, iconoClassName }: AvatarClienteProps) {
  return (
    <div
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b font-semibold text-white',
        claseColorCliente(color),
        className
      )}
    >
      {empresa ? <Building2 className={cn('h-4 w-4', iconoClassName)} /> : iniciales(nombre)}
    </div>
  )
}

interface SelectorColorClienteProps {
  value: string | null
  onChange: (color: string | null) => void
  disabled?: boolean
}

/** Fila de esferas para elegir el color; la primera (gris) es la de por defecto. */
export function SelectorColorCliente({ value, onChange, disabled }: SelectorColorClienteProps) {
  const opciones = [{ valor: null, nombre: 'Gris (por defecto)', clase: GRIS_CLIENTE }, ...COLORES_CLIENTE]
  return (
    <div role="radiogroup" aria-label="Color del cliente" className="flex flex-wrap gap-2.5 p-1">
      {opciones.map((o) => {
        const elegido = (value ?? null) === o.valor
        return (
          <button
            key={o.valor ?? 'gris'}
            type="button"
            role="radio"
            aria-checked={elegido}
            aria-label={o.nombre}
            title={o.nombre}
            disabled={disabled}
            onClick={() => onChange(o.valor)}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-b text-white transition-transform active:scale-95 disabled:opacity-50',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              o.clase,
              elegido && 'ring-2 ring-gris-900/70 ring-offset-2 ring-offset-background'
            )}
          >
            {elegido && <Check className="h-4 w-4" strokeWidth={3} />}
          </button>
        )
      })}
    </div>
  )
}
