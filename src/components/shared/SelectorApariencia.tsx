import { Monitor, Moon, Sun } from 'lucide-react'
import { cambiarApariencia, useApariencia, type Apariencia } from '@/lib/tema'
import { cn } from '@/lib/utils'

const OPCIONES: { valor: Apariencia; nombre: string; icono: typeof Sun }[] = [
  { valor: 'claro', nombre: 'Claro', icono: Sun },
  { valor: 'oscuro', nombre: 'Oscuro', icono: Moon },
  { valor: 'sistema', nombre: 'Auto', icono: Monitor },
]

/** Apariencia de la app, como en Ajustes del Sistema de macOS: tres opciones en una fila. */
export function SelectorApariencia() {
  const { apariencia } = useApariencia()
  return (
    <div className="px-1.5 py-1">
      <p className="px-0.5 pb-1.5 text-xs text-gris-500">Apariencia</p>
      <div role="radiogroup" aria-label="Apariencia" className="grid grid-cols-3 gap-1 rounded-[10px] bg-gris-900/[0.05] p-0.5">
        {OPCIONES.map(({ valor, nombre, icono: Icono }) => {
          const activo = apariencia === valor
          return (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={activo}
              title={valor === 'sistema' ? 'Igual que el computador' : undefined}
              onClick={(e) => { e.preventDefault(); cambiarApariencia(valor) }}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition-[background-color,color,box-shadow] duration-200',
                activo
                  ? 'bg-superficie text-gris-900 shadow-[0_1px_2px_rgba(0,0,0,0.08),0_0_0_0.5px_rgba(0,0,0,0.06)]'
                  : 'text-gris-500 hover:text-gris-900'
              )}
            >
              <Icono className="h-4 w-4" />
              {nombre}
            </button>
          )
        })}
      </div>
    </div>
  )
}
