import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CampoHora } from '@/components/shared/CampoHora'
import { DIAS_SEMANA } from '@/lib/asistencia'
import { partirDia, type DiaEditable, type SemanaEditable } from '@/lib/horario'
import { cn } from '@/lib/utils'

/**
 * Siete filas, de lunes a domingo: casilla «trabaja» con su entrada y su
 * salida y, si el día es partido, una segunda jornada (por ejemplo, de la
 * tarde).
 */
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
        const n = nombre.toLowerCase()
        return (
          <div key={dia} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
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
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex items-center gap-2">
                  <CampoHora
                    etiqueta={`Entrada del ${n}`}
                    valor={d.entrada}
                    disabled={disabled}
                    onCambio={(entrada) => cambiar(dia, { entrada })}
                  />
                  <span className="text-gris-400">a</span>
                  <CampoHora
                    etiqueta={`Salida del ${n}`}
                    valor={d.salida}
                    disabled={disabled}
                    onCambio={(salida) => cambiar(dia, { salida })}
                  />
                </div>
                {d.segunda ? (
                  <div className="flex items-center gap-2">
                    <span className="text-gris-400">y</span>
                    <CampoHora
                      etiqueta={`Entrada de la segunda jornada del ${n}`}
                      tarde
                      valor={d.segunda.entrada}
                      disabled={disabled}
                      onCambio={(entrada) => cambiar(dia, { segunda: { ...d.segunda!, entrada } })}
                    />
                    <span className="text-gris-400">a</span>
                    <CampoHora
                      etiqueta={`Salida de la segunda jornada del ${n}`}
                      tarde
                      valor={d.segunda.salida}
                      disabled={disabled}
                      onCambio={(salida) => cambiar(dia, { segunda: { ...d.segunda!, salida } })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-gris-400"
                      disabled={disabled}
                      onClick={() => cambiar(dia, { segunda: null })}
                      title={`Quitar la segunda jornada del ${n}`}
                      aria-label={`Quitar la segunda jornada del ${n}`}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-apple-azul"
                    disabled={disabled}
                    onClick={() => cambiar(dia, partirDia(d))}
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    Segunda jornada
                  </Button>
                )}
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
