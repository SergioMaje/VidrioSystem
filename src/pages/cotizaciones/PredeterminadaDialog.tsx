import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputDinero } from '@/components/shared/InputDinero'
import { useActualizarPredeterminada, useCrearPredeterminada, type PredeterminadaInput } from '@/hooks/usePredeterminadas'
import { useToast } from '@/hooks/useToast'
import { MAX_NOMBRE_PREDETERMINADA as MAX_NOMBRE } from '@/lib/predeterminadas'
import { formatFecha } from '@/lib/utils'
import { adivinarSeccion } from '@/lib/secciones'
import { SelectorSeccion } from '@/pages/productos/SelectorSeccion'
import type { CotizacionPredeterminada, Seccion } from '@/types/database'
import { TextareaFormato } from '@/components/ui/textarea-formato'

const CLASE_TEXTAREA =
  'w-full resize-y rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

interface PredeterminadaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Si viene, se edita; si no, se crea una nueva. */
  predeterminada?: CotizacionPredeterminada | null
  /** Al crear: valores para arrancar, p. ej. desde un ítem de la cotización. */
  valoresIniciales?: Partial<PredeterminadaInput> | null
  /** Al crear desde un ítem ya cotizado: de qué cotización sale el precio. */
  origen?: { numero: string; fecha: string } | null
}

type Campos = {
  nombre: string
  descripcion: string
  precioM2: string
  areaMinima: string
  ancho: string
  alto: string
  notas: string
  notasCotizacion: string
}

function aCampos(v: Partial<PredeterminadaInput> | null | undefined): Campos {
  const num = (n: number | null | undefined) => (n != null ? String(n) : '')
  return {
    nombre: v?.nombre ?? '',
    descripcion: v?.descripcion ?? '',
    precioM2: v?.precio_m2 != null ? String(Math.round(v.precio_m2)) : '',
    areaMinima: num(v?.area_minima_m2),
    ancho: num(v?.ancho_sugerido_cm),
    alto: num(v?.alto_sugerido_cm),
    notas: v?.notas ?? '',
    notasCotizacion: v?.notas_cotizacion ?? '',
  }
}

/** Positivo o null: los campos opcionales vacíos o en 0 no se guardan. */
function positivo(texto: string): number | null {
  const n = parseFloat(texto.replace(',', '.'))
  return n > 0 ? n : null
}

/** Crear o editar una cotización predeterminada. Solo admin. */
export function PredeterminadaDialog({ open, onOpenChange, predeterminada, valoresIniciales, origen }: PredeterminadaDialogProps) {
  const crear = useCrearPredeterminada()
  const actualizar = useActualizarPredeterminada()
  const { toast } = useToast()
  const [campos, setCampos] = useState<Campos>(() => aCampos(null))
  const [error, setError] = useState<string | null>(null)
  // Null = la que dan las palabras de la descripción.
  const [seccionElegida, setSeccionElegida] = useState<Seccion | null>(null)

  useEffect(() => {
    if (!open) return
    const inicial = predeterminada ?? valoresIniciales
    setCampos(aCampos(inicial))
    // Si coincide con lo que dice la descripción se deja automática.
    const guardada = inicial?.seccion ?? null
    setSeccionElegida(guardada && guardada !== adivinarSeccion(inicial?.descripcion) ? guardada : null)
    setError(null)
  }, [open, predeterminada, valoresIniciales])

  const cambiar = (campo: keyof Campos) => (valor: string) => {
    setCampos((c) => ({ ...c, [campo]: valor }))
    setError(null)
  }

  const guardando = crear.isPending || actualizar.isPending
  const precioM2 = positivo(campos.precioM2)
  const completo = campos.nombre.trim() !== '' && campos.descripcion.trim() !== ''
  const seccionSugerida = adivinarSeccion(campos.descripcion)

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!campos.nombre.trim()) return setError('Escribe un nombre')
    if (!campos.descripcion.trim()) return setError('Escribe la descripción que verá el cliente')
    const fila: PredeterminadaInput = {
      nombre: campos.nombre,
      descripcion: campos.descripcion,
      precio_m2: precioM2,
      // Sin valor del m² no hay nada que multiplicar por el área mínima.
      area_minima_m2: precioM2 != null ? positivo(campos.areaMinima) : null,
      ancho_sugerido_cm: positivo(campos.ancho),
      alto_sugerido_cm: positivo(campos.alto),
      notas: campos.notas,
      notas_cotizacion: campos.notasCotizacion,
      // Se guarda la que vale (elegida o sugerida): los ítems la heredan escrita.
      seccion: seccionElegida ?? seccionSugerida,
    }
    try {
      if (predeterminada) {
        await actualizar.mutateAsync({ id: predeterminada.id, ...fila })
        toast({ title: 'Predeterminada actualizada', variant: 'success' })
      } else {
        await crear.mutateAsync(fila)
        toast({ title: `"${fila.nombre.trim()}" guardada como predeterminada`, variant: 'success' })
      }
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la predeterminada')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{predeterminada ? 'Editar predeterminada' : 'Nueva predeterminada'}</DialogTitle>
          <DialogDescription>
            Un producto que se cotiza seguido. Al cotizar se elige y trae su descripción y sus
            notas; si tiene valor del m², el precio sale de las medidas.
          </DialogDescription>
        </DialogHeader>
        {!predeterminada && origen && (
          <p className="rounded-md border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            Sale de {origen.numero}, del {formatFecha(origen.fecha)}.
            {valoresIniciales?.precio_m2 != null
              ? ' Revisa que el precio siga vigente.'
              : ' No tiene medidas, así que no hay valor del m²: el vendedor escribirá el precio al cotizar.'}
          </p>
        )}
        <form onSubmit={guardar} className="space-y-4" data-campos-flechas>
          <div className="space-y-1">
            <Label htmlFor="pred-nombre">
              Nombre <span className="text-destructive">*</span>
            </Label>
            <Input
              id="pred-nombre"
              value={campos.nombre}
              onChange={(e) => cambiar('nombre')(e.target.value)}
              maxLength={MAX_NOMBRE}
              placeholder="Ej.: Ventana corrediza 5 mm"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">Para encontrarla al cotizar. El cliente no lo ve.</p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pred-descripcion">
              Descripción <span className="text-destructive">*</span>
            </Label>
            <Input
              id="pred-descripcion"
              value={campos.descripcion}
              onChange={(e) => cambiar('descripcion')(e.target.value)}
              placeholder="Ventana corrediza 2 hojas en aluminio, vidrio 5 mm"
            />
            <p className="text-xs text-muted-foreground">Es el texto del ítem en la cotización.</p>
          </div>

          <SelectorSeccion
            id="pred-seccion"
            elegida={seccionElegida}
            sugerida={seccionSugerida}
            onCambiar={setSeccionElegida}
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="pred-precio">Valor del m²</Label>
              <InputDinero id="pred-precio" value={campos.precioM2} onChange={cambiar('precioM2')} placeholder="Opcional" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pred-minimo">Área mínima (m²)</Label>
              <Input
                id="pred-minimo"
                type="number"
                min={0}
                step="0.01"
                placeholder={precioM2 != null ? 'Opcional' : 'Sin valor del m²'}
                disabled={precioM2 == null}
                value={precioM2 != null ? campos.areaMinima : ''}
                onChange={(e) => cambiar('areaMinima')(e.target.value)}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            {precioM2 != null
              ? 'Una pieza más pequeña que el área mínima se cobra como si tuviera el mínimo.'
              : 'Sin valor del m², el vendedor escribe el precio en cada cotización.'}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="pred-ancho">Ancho sugerido (cm)</Label>
              <Input
                id="pred-ancho"
                type="number"
                min={0}
                placeholder="Opcional"
                value={campos.ancho}
                onChange={(e) => cambiar('ancho')(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pred-alto">Alto sugerido (cm)</Label>
              <Input
                id="pred-alto"
                type="number"
                min={0}
                placeholder="Opcional"
                value={campos.alto}
                onChange={(e) => cambiar('alto')(e.target.value)}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Para medidas estándar: se precargan al elegirla y se pueden cambiar.
          </p>

          <div className="space-y-1">
            <Label htmlFor="pred-notas">Especificaciones</Label>
            <TextareaFormato
              id="pred-notas"
              className={CLASE_TEXTAREA}
              rows={3}
              placeholder="Detalles de fabricación, acabados, observaciones..."
              value={campos.notas}
              onChange={(e) => cambiar('notas')(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Para producción: salen en la orden, no en la cotización.</p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pred-notas-cotizacion">Notas</Label>
            <TextareaFormato
              id="pred-notas-cotizacion"
              className={CLASE_TEXTAREA}
              rows={2}
              placeholder="Incluye instalación, entrega en 8 días hábiles..."
              value={campos.notasCotizacion}
              onChange={(e) => cambiar('notasCotizacion')(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Para el cliente: salen en la cotización, debajo del ítem.</p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={guardando || !completo}>
              {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {predeterminada ? 'Guardar cambios' : 'Crear predeterminada'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
