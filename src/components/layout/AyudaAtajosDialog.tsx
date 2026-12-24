import { useState, type KeyboardEvent } from 'react'
import { Pencil, RotateCcw } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/shared/Kbd'
import { ATAJO_CTRL, ES_MAC } from '@/hooks/useAtajoConfirmar'
import {
  ACCIONES_ATAJO, cambiarAtajo, comboDeEvento, esPersonalizado, motivoRechazo,
  restablecerAtajo, restablecerTodos, teclasDeCombo, useAtajos, type AccionAtajo,
} from '@/lib/atajos'
import { cn } from '@/lib/utils'

/** Atajo fijo: cada `teclas` es una lista de alternativas; cada alternativa, las teclas a la vez. */
type Fijo = { teclas: string[][]; accion: string }

const GRUPOS: { titulo: string; editables: AccionAtajo[]; fijos: Fijo[] }[] = [
  {
    titulo: 'Moverse',
    editables: ['seccionAnterior', 'seccionSiguiente', 'pestanaAnterior', 'pestanaSiguiente'],
    fijos: [{ teclas: [['Esc']], accion: 'Salir del campo o volver atrás' }],
  },
  {
    titulo: 'Listados',
    editables: ['primeraFila', 'ultimaFila', 'buscar'],
    fijos: [
      { teclas: [['↑'], ['↓']], accion: 'Subir / bajar por las filas' },
      { teclas: [['Enter']], accion: 'Abrir la fila resaltada' },
    ],
  },
  {
    titulo: 'Formularios de cotización y cliente',
    editables: [],
    fijos: [{ teclas: [['←'], ['→']], accion: 'Casilla anterior / siguiente (desde el borde del texto)' }],
  },
  {
    titulo: 'Diálogos',
    editables: [],
    fijos: [
      { teclas: [['Enter']], accion: 'Confirmar' },
      { teclas: [[ATAJO_CTRL, 'Enter']], accion: 'Confirmar cobros, cierres y anulaciones' },
      { teclas: [['Esc']], accion: 'Cerrar' },
    ],
  },
  { titulo: 'Ayuda', editables: ['ayuda'], fijos: [] },
]

const NOMBRE = Object.fromEntries(ACCIONES_ATAJO.map((a) => [a.id, a.nombre])) as Record<AccionAtajo, string>

function Teclas({ teclas }: { teclas: string[] }) {
  return (
    <span className="flex items-center gap-0.5">
      {teclas.map((t, i) => <Kbd key={i} className="opacity-100">{t}</Kbd>)}
    </span>
  )
}

export function AyudaAtajosDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const atajos = useAtajos()
  const [grabando, setGrabando] = useState<AccionAtajo | null>(null)
  const [error, setError] = useState<{ id: AccionAtajo; texto: string } | null>(null)
  const hayPersonalizados = ACCIONES_ATAJO.some((a) => esPersonalizado(a.id))

  const empezar = (id: AccionAtajo) => {
    setError(null)
    setGrabando(id)
  }

  // Mientras se graba, la siguiente combinación es el atajo nuevo (Esc cancela).
  const onKeyDown = (e: KeyboardEvent) => {
    if (!grabando) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      setGrabando(null)
      return
    }
    const combo = comboDeEvento(e.nativeEvent)
    if (!combo) return // solo un modificador: se espera la tecla
    const motivo = motivoRechazo(combo, grabando)
    if (motivo) {
      setError({ id: grabando, texto: motivo })
      return
    }
    cambiarAtajo(grabando, combo)
    setError(null)
    setGrabando(null)
  }

  const cambiarAbierto = (abierto: boolean) => {
    if (!abierto) {
      setGrabando(null)
      setError(null)
    }
    onOpenChange(abierto)
  }

  return (
    <Dialog open={open} onOpenChange={cambiarAbierto}>
      <DialogContent
        className="max-h-[90dvh] max-w-lg overflow-y-auto"
        onKeyDownCapture={onKeyDown}
        // Esc mientras se graba solo cancela la grabación, no cierra la ventana.
        onEscapeKeyDown={(e) => { if (grabando) e.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>Atajos de teclado</DialogTitle>
          <DialogDescription>
            Sirven con cualquier teclado, también en Mac ({ES_MAC ? 'estás viendo las teclas de Mac' : 'allí Ctrl es ⌘ y Alt es ⌥'}).
            Los que tienen <Pencil className="inline h-3 w-3" aria-label="lápiz" /> se pueden cambiar; se guardan para tu usuario en este aparato.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {GRUPOS.map(({ titulo, editables, fijos }) => (
            <section key={titulo}>
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</h3>
              <dl className="space-y-0.5 text-sm">
                {editables.map((id) => {
                  const activo = grabando === id
                  return (
                    <div key={id}>
                      <div className={cn('flex min-h-9 items-center justify-between gap-3 rounded-lg px-2 -mx-2', activo && 'bg-primary/10')}>
                        <dt className="min-w-0">{NOMBRE[id]}</dt>
                        <dd className="flex shrink-0 items-center gap-1">
                          {activo ? (
                            <span className="text-xs font-medium text-primary" aria-live="polite">Presiona las teclas… (Esc cancela)</span>
                          ) : (
                            <Teclas teclas={teclasDeCombo(atajos[id])} />
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => (activo ? setGrabando(null) : empezar(id))}
                            aria-label={`Cambiar el atajo de «${NOMBRE[id]}»`}
                            title="Cambiar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {esPersonalizado(id) && !activo ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => restablecerAtajo(id)}
                              aria-label={`Restablecer el atajo de «${NOMBRE[id]}»`}
                              title="Restablecer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <span className="h-7 w-7" aria-hidden />
                          )}
                        </dd>
                      </div>
                      {error?.id === id && <p className="px-0 pb-1 text-xs text-destructive" role="alert">{error.texto}</p>}
                    </div>
                  )
                })}
                {fijos.map(({ teclas, accion }) => (
                  <div key={accion} className="flex min-h-9 items-center justify-between gap-3">
                    <dt className="min-w-0 text-muted-foreground">{accion}</dt>
                    <dd className="flex shrink-0 items-center gap-1 pr-[3.75rem]">
                      {teclas.map((combo, i) => (
                        <span key={i} className="flex items-center gap-0.5">
                          {i > 0 && <span className="mx-0.5 text-muted-foreground">/</span>}
                          <Teclas teclas={combo} />
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">Los que están en gris son fijos.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hayPersonalizados}
            onClick={() => { restablecerTodos(); setGrabando(null); setError(null) }}
          >
            <RotateCcw className="mr-2 h-3.5 w-3.5" />
            Restablecer todos
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
