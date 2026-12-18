import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { useGuardarEmpleado } from '@/hooks/useTrabajadores'
import { useGuardarHorario, useHorarios } from '@/hooks/useAsistencia'
import { EditorHorario } from '@/components/shared/EditorHorario'
import { diasDe, errorSemana, semanaDe, type SemanaEditable } from '@/lib/horario'
import { useToast } from '@/hooks/useToast'
import { hoyBogota, mensajeError } from '@/lib/utils'
import type { Empleado, TipoSangre } from '@/types/database'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empleado?: Empleado | null
}

const aDigitos = (n: number | null) => (n != null ? String(Math.round(n)) : '')
const aNumero = (s: string) => (s ? Number(s) : null)
const aTexto = (s: string) => s.trim() || null

const TIPOS_SANGRE: TipoSangre[] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']
/** El Select no acepta value="" en sus opciones: este valor representa "sin dato". */
const SIN_DATO = 'sin-dato'

/** Campos de texto de los datos personales: todos se cargan, limpian y guardan igual. */
const CAMPOS_TEXTO = [
  'eps', 'direccion', 'observaciones',
  'contacto1_nombre', 'contacto1_parentesco', 'contacto1_telefono',
  'contacto2_nombre', 'contacto2_parentesco', 'contacto2_telefono',
] as const
type CampoTexto = (typeof CAMPOS_TEXTO)[number]
type TextosPersonales = Record<CampoTexto, string>

const textosDe = (empleado?: Empleado | null) =>
  Object.fromEntries(CAMPOS_TEXTO.map((c) => [c, empleado?.[c] ?? ''])) as TextosPersonales

const claseTextarea =
  'w-full resize-y rounded-[10px] border border-transparent bg-gris-900/[0.045] px-3 py-2 text-sm placeholder:text-gris-400 hover:bg-gris-900/[0.065] focus-visible:bg-superficie focus-visible:shadow-[0_0_0_1px_rgba(0,113,227,0.7),0_0_0_4px_rgba(0,113,227,0.18)] focus-visible:outline-none'

export function TrabajadorFormDialog({ open, onOpenChange, empleado }: Props) {
  const guardar = useGuardarEmpleado()
  const guardarHorario = useGuardarHorario()
  const { data: horarios } = useHorarios()
  const { toast } = useToast()

  const [nombre, setNombre] = useState('')
  const [documento, setDocumento] = useState('')
  const [cargo, setCargo] = useState('')
  const [telefono, setTelefono] = useState('')
  const [salario, setSalario] = useState('')
  const [tarifa, setTarifa] = useState('')
  const [activo, setActivo] = useState(true)
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [tipoSangre, setTipoSangre] = useState<string>(SIN_DATO)
  const [textos, setTextos] = useState<TextosPersonales>(() => textosDe(null))
  const [horarioPropio, setHorarioPropio] = useState(false)
  const [semana, setSemana] = useState<SemanaEditable>(() => semanaDe([]))

  const setTexto = (campo: CampoTexto) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setTextos((t) => ({ ...t, [campo]: e.target.value }))

  useEffect(() => {
    if (!open) return
    setNombre(empleado?.nombre ?? '')
    setDocumento(empleado?.documento ?? '')
    setCargo(empleado?.cargo ?? '')
    setTelefono(empleado?.telefono ?? '')
    setSalario(aDigitos(empleado?.salario_quincenal ?? null))
    setTarifa(aDigitos(empleado?.tarifa_hora_extra ?? null))
    setActivo(empleado?.activo ?? true)
    setFechaNacimiento(empleado?.fecha_nacimiento ?? '')
    setTipoSangre(empleado?.tipo_sangre ?? SIN_DATO)
    setTextos(textosDe(empleado))
    setHorarioPropio(empleado?.horario_propio ?? false)
    // El propio arranca con el suyo; si no tiene, con el de la empresa.
    const propias = (horarios ?? []).filter((h) => empleado && h.empleado_id === empleado.id)
    setSemana(semanaDe(propias.length ? propias : (horarios ?? []).filter((h) => h.empleado_id === null)))
    // Los horarios llegan una vez; recargarlos no debe pisar lo que se está editando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, empleado])

  const errorHorario = horarioPropio ? errorSemana(semana) : null

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nombre.trim() || errorHorario) return
    try {
      const guardado = await guardar.mutateAsync({
        id: empleado?.id,
        datos: {
          nombre: nombre.trim(),
          documento: documento.trim() || null,
          cargo: cargo.trim() || null,
          telefono: telefono.trim() || null,
          salario_quincenal: aNumero(salario),
          tarifa_hora_extra: aNumero(tarifa),
          activo,
          fecha_nacimiento: fechaNacimiento || null,
          tipo_sangre: tipoSangre === SIN_DATO ? null : (tipoSangre as TipoSangre),
          ...(Object.fromEntries(CAMPOS_TEXTO.map((c) => [c, aTexto(textos[c])])) as Record<CampoTexto, string | null>),
        },
      })
      if (horarioPropio) {
        await guardarHorario.mutateAsync({ empleadoId: guardado.id, dias: diasDe(semana) })
      } else if (empleado?.horario_propio) {
        await guardarHorario.mutateAsync({ empleadoId: guardado.id, dias: null })
      }
      toast({ title: empleado ? 'Trabajador actualizado' : 'Trabajador agregado', variant: 'success' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: mensajeError(err, 'Error al guardar'), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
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

          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-semibold">Horario</p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!horarioPropio}
                onChange={(e) => setHorarioPropio(!e.target.checked)}
              />
              Usa el horario de la empresa
            </label>
            {horarioPropio && (
              <>
                <EditorHorario semana={semana} onCambio={setSemana} />
                {errorHorario && <p className="text-sm text-apple-rojo-texto">{errorHorario}</p>}
              </>
            )}
          </div>

          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-semibold">Datos personales</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="trabajador-nacimiento">Fecha de nacimiento</Label>
                <Input
                  id="trabajador-nacimiento"
                  type="date"
                  aria-label="Fecha de nacimiento"
                  min="1900-01-01"
                  max={hoyBogota()}
                  value={fechaNacimiento}
                  onChange={(e) => setFechaNacimiento(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Tipo de sangre</Label>
                <Select value={tipoSangre} onValueChange={setTipoSangre}>
                  <SelectTrigger aria-label="Tipo de sangre"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                    {TIPOS_SANGRE.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="trabajador-eps">EPS</Label>
              <Input id="trabajador-eps" value={textos.eps} onChange={setTexto('eps')} maxLength={80} placeholder="Sura, Nueva EPS…" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="trabajador-direccion">Dirección del hogar</Label>
              <Input id="trabajador-direccion" value={textos.direccion} onChange={setTexto('direccion')} maxLength={200} />
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-semibold">Contactos de emergencia</p>
            {([1, 2] as const).map((n) => (
              <div key={n} className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Contacto {n}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input aria-label={`Nombre del contacto ${n}`} placeholder="Nombre" value={textos[`contacto${n}_nombre`]} onChange={setTexto(`contacto${n}_nombre`)} maxLength={80} />
                  <Input aria-label={`Parentesco del contacto ${n}`} placeholder="Parentesco" value={textos[`contacto${n}_parentesco`]} onChange={setTexto(`contacto${n}_parentesco`)} maxLength={40} />
                  <Input aria-label={`Teléfono del contacto ${n}`} placeholder="Teléfono" inputMode="tel" value={textos[`contacto${n}_telefono`]} onChange={setTexto(`contacto${n}_telefono`)} maxLength={30} />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-t pt-4">
            <Label htmlFor="trabajador-observaciones">Observaciones</Label>
            <textarea
              id="trabajador-observaciones"
              className={claseTextarea}
              rows={3}
              maxLength={1000}
              placeholder="Alergias, restricciones, lo que convenga saber"
              value={textos.observaciones}
              onChange={setTexto('observaciones')}
            />
          </div>

          {empleado && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
              Activo (desmarca si ya no trabaja aquí; su historial se conserva)
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={!nombre.trim() || !!errorHorario || guardar.isPending || guardarHorario.isPending}>
              {(guardar.isPending || guardarHorario.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
