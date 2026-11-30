import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputDinero } from '@/components/shared/InputDinero'
import { useGuardarEmpleado } from '@/hooks/useTrabajadores'
import { useToast } from '@/hooks/useToast'
import { mensajeError } from '@/lib/utils'
import type { Empleado } from '@/types/database'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empleado?: Empleado | null
}

const aDigitos = (n: number | null) => (n != null ? String(Math.round(n)) : '')
const aNumero = (s: string) => (s ? Number(s) : null)

export function TrabajadorFormDialog({ open, onOpenChange, empleado }: Props) {
  const guardar = useGuardarEmpleado()
  const { toast } = useToast()

  const [nombre, setNombre] = useState('')
  const [documento, setDocumento] = useState('')
  const [cargo, setCargo] = useState('')
  const [telefono, setTelefono] = useState('')
  const [salario, setSalario] = useState('')
  const [tarifa, setTarifa] = useState('')
  const [activo, setActivo] = useState(true)

  useEffect(() => {
    if (!open) return
    setNombre(empleado?.nombre ?? '')
    setDocumento(empleado?.documento ?? '')
    setCargo(empleado?.cargo ?? '')
    setTelefono(empleado?.telefono ?? '')
    setSalario(aDigitos(empleado?.salario_quincenal ?? null))
    setTarifa(aDigitos(empleado?.tarifa_hora_extra ?? null))
    setActivo(empleado?.activo ?? true)
  }, [open, empleado])

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nombre.trim()) return
    try {
      await guardar.mutateAsync({
        id: empleado?.id,
        datos: {
          nombre: nombre.trim(),
          documento: documento.trim() || null,
          cargo: cargo.trim() || null,
          telefono: telefono.trim() || null,
          salario_quincenal: aNumero(salario),
          tarifa_hora_extra: aNumero(tarifa),
          activo,
        },
      })
      toast({ title: empleado ? 'Trabajador actualizado' : 'Trabajador agregado', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al guardar'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{empleado ? 'Editar trabajador' : 'Nuevo trabajador'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" data-campos-flechas>
          <div className="space-y-1">
            <Label>Nombre</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus maxLength={80} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Cargo</Label>
              <Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Instalador" />
            </div>
            <div className="space-y-1">
              <Label>Documento</Label>
              <Input value={documento} onChange={(e) => setDocumento(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Teléfono</Label>
            <Input value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Salario por quincena</Label>
              <InputDinero value={salario} onChange={setSalario} />
              <p className="text-xs text-muted-foreground">Se propone al liquidar. Vacío si no se paga aquí.</p>
            </div>
            <div className="space-y-1">
              <Label>Valor hora extra</Label>
              <InputDinero value={tarifa} onChange={setTarifa} />
            </div>
          </div>
          {empleado && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
              Activo (desmarca si ya no trabaja aquí; su historial se conserva)
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={!nombre.trim() || guardar.isPending}>
              {guardar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
