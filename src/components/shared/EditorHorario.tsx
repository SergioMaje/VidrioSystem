import { CampoHora } from '@/components/shared/CampoHora'
import { DIAS_SEMANA } from '@/lib/asistencia'
import type { DiaEditable, SemanaEditable } from '@/lib/horario'
import { cn } from '@/lib/utils'

/** Siete filas, de lunes a domingo: casilla «trabaja» con su entrada y su salida. */
export function EditorHorario({
  semana,
  onCambio,
  disabled,
}: {
  semana: SemanaEditable
  onCambio: (s: SemanaEditable) => void
  disabled?: boolean
}) {
  const cambiar = (dia: number, cambio: Partial<DiaEditable>) =>
    onCambio({ ...semana, [dia]: { ...semana[dia], ...cambio } })

  return (
    <div className="divide-y divide-gris-900/[0.06]" data-campos-flechas>
      {DIAS_SEMANA.map(({ dia, nombre }) => {
        const d = semana[dia]
        return (
          <div key={dia} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <label className="flex w-32 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={d.trabaja}
                disabled={disabled}
                onChange={(e) => cambiar(dia, { trabaja: e.target.checked })}
              />
              <span className={cn(!d.trabaja && 'text-gris-400')}>{nombre}</span>
            </label>
            {d.trabaja ? (
              <div className="flex items-center gap-2">
                <CampoHora
                  etiqueta={`Entrada del ${nombre.toLowerCase()}`}
                  valor={d.entrada}
                  disabled={disabled}
                  onCambio={(entrada) => cambiar(dia, { entrada })}
                />
                <span className="text-gris-400">a</span>
                <CampoHora
                  etiqueta={`Salida del ${nombre.toLowerCase()}`}
                  valor={d.salida}
                  disabled={disabled}
                  onCambio={(salida) => cambiar(dia, { salida })}
                />
              </div>
            ) : (
              <span className="text-sm text-gris-400">No se trabaja</span>
            )}
          </div>
        )
      })}
    </div>
  )
}
