import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { estiloSeccion, SECCIONES } from '@/lib/secciones'
import type { Seccion } from '@/types/database'

interface SelectorSeccionProps {
  /** La que se eligió a mano; null = automática. */
  elegida: Seccion | null
  /** La que propone el sistema por la descripción. */
  sugerida: Seccion | null
  onCambiar: (seccion: Seccion | null) => void
  id?: string
}

/**
 * Carpeta del ítem: Ventana, Puerta, División, Espejo u Otro. Sin elegir, vale
 * la sugerida; tocar la elegida otra vez la devuelve a automática.
 */
export function SelectorSeccion({ elegida, sugerida, onCambiar, id = 'seccion-item' }: SelectorSeccionProps) {
  const activa = elegida ?? sugerida

  return (
    <div className="space-y-2">
      <Label id={id}>Sección</Label>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1">
        {SECCIONES.map((s) => {
          const { label, color } = estiloSeccion(s)
          const esActiva = activa === s
          return (
            <button
              key={s}
              type="button"
              aria-pressed={esActiva}
              onClick={() => onCambiar(elegida === s ? null : s)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm transition-colors',
                esActiva
                  ? 'bg-background font-medium text-foreground shadow-sm ring-1 ring-gris-900/[0.08]'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} aria-hidden />
              {label}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {elegida
          ? 'Elegida a mano. Tócala otra vez para que se tome de la descripción.'
          : sugerida
            ? 'Sugerida por la descripción. Toca otra si no es esa.'
            : 'Sin clasificar: elige una para encontrarla en su carpeta de cotizaciones.'}
      </p>
    </div>
  )
}
