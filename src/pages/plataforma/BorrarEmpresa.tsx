import { useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { useCancelarBorrado, usePrepararBorrado, useProgramarBorrado } from '@/hooks/usePlataforma'
import { cn, mensajeError } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { Aviso } from './componentes'
import { boton } from './estilos'
import { sinCodigo } from './negocio'
import { useSudo } from './useSudo'

const FRASE = 'BORRAR DEFINITIVAMENTE'
/** Entre el primer y el segundo código: el de la app cambia cada 30 s. */
const ESPERA_SEGUNDO_CODIGO = 35

/** Nombre y frase se escriben a mano: sin pegar, arrastrar ni autocompletar. */
const aMano = {
  autoComplete: 'off',
  spellCheck: false,
  onPaste: (e: React.ClipboardEvent) => e.preventDefault(),
  onDrop: (e: React.DragEvent) => e.preventDefault(),
} as const

const claseTextarea =
  'w-full resize-y rounded-md border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

interface Props {
  empresa: EmpresaResumen
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Borrar una vidriería: queda programado a 30 días y se puede cancelar mientras tanto.
 * Pide el doble que suspender: estar suspendida, dos códigos distintos del 2FA, el nombre,
 * la frase «BORRAR DEFINITIVAMENTE» y una nota de 10 letras. La base revisa todo otra vez.
 */
export function BorrarDialog({ empresa, open, onOpenChange }: Props) {
  const preparar = usePrepararBorrado()
  const programar = useProgramarBorrado()
  const { conCodigoNuevo, pidiendoCodigo } = useSudo()
  const { toast } = useToast()
  const [paso, setPaso] = useState<'inicio' | 'confirmar'>('inicio')
  const [primerCodigo, setPrimerCodigo] = useState(0)
  const [ahora, setAhora] = useState(() => Date.now())
  const [nota, setNota] = useState('')
  const [nombre, setNombre] = useState('')
  const [frase, setFrase] = useState('')

  useEffect(() => {
    if (!open) {
      setPaso('inicio')
      setPrimerCodigo(0)
      setNota('')
      setNombre('')
      setFrase('')
    }
  }, [open])

  // Cuenta atrás hasta que se puede pedir el segundo código.
  useEffect(() => {
    if (paso !== 'confirmar') return
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [paso])

  const faltan = Math.max(0, ESPERA_SEGUNDO_CODIGO - Math.floor((ahora - primerCodigo) / 1000))
  const nombreOk = nombre.trim().toLowerCase() === empresa.nombre.trim().toLowerCase()
  const fraseOk = frase.trim() === FRASE
  const listo = nota.trim().length >= 10 && nombreOk && fraseOk && faltan === 0

  const empezar = async () => {
    try {
      const hecho = await conCodigoNuevo(async () => {
        await preparar.mutateAsync({ id: empresa.id })
        return true
      }, 'empezar el borrado')
      if (hecho) {
        setPrimerCodigo(Date.now())
        setAhora(Date.now())
        setPaso('confirmar')
      }
    } catch (err) {
      toast({ title: 'No se pudo empezar el borrado', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    }
  }

  const confirmar = async (e: FormEvent) => {
    e.preventDefault()
    if (!listo) return
    try {
      const hecho = await conCodigoNuevo(async () => {
        await programar.mutateAsync({ id: empresa.id, nota, nombre, frase })
        return true
      }, 'confirmar el borrado (otro código)')
      if (hecho) {
        toast({ title: `${empresa.nombre} se borrará en 30 días`, description: 'Puedes cancelarlo antes desde esta página.', variant: 'success' })
        onOpenChange(false)
      }
    } catch (err) {
      toast({ title: 'No se pudo programar el borrado', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Borrar vidriería</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · Se borra en 30 días. Hasta entonces puedes cancelarlo.
          </DialogDescription>
        </DialogHeader>

        <Aviso compacto tono="rojo" icono={AlertTriangle} titulo="Pasados los 30 días no hay vuelta atrás">
          Se borran sus cotizaciones, ventas, caja, inventario, clientes, trabajadores, sus usuarios y sus cuentas de
          acceso. Solo queda la auditoría.
        </Aviso>

        {paso === 'inicio' ? (
          <div className="space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-gris-700">
              <li>Confirmas con un código de tu app.</li>
              <li>Escribes una nota, el nombre de la vidriería y la frase «{FRASE}».</li>
              <li>Confirmas con otro código, distinto del primero.</li>
            </ol>
            <DialogFooter>
              <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
                Cancelar
              </button>
              <button type="button" className={cn(boton('tinta'), 'bg-apple-rojo-texto hover:bg-apple-rojo-texto')} onClick={empezar} disabled={preparar.isPending}>
                {preparar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Empezar
              </button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={confirmar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nota-borrar">Por qué se borra</Label>
              <textarea
                id="nota-borrar"
                rows={2}
                className={claseTextarea}
                placeholder="Ej: el cliente pidió cerrar la cuenta y borrar sus datos (correo del 05/12)"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">Al menos 10 letras. Queda en la auditoría.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nombre-borrar" className="select-none">Escribe «{empresa.nombre}»</Label>
              <Input
                id="nombre-borrar"
                {...aMano}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={cn(nombre && !nombreOk && 'border-destructive')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="frase-borrar" className="select-none">Escribe «{FRASE}»</Label>
              <Input
                id="frase-borrar"
                {...aMano}
                value={frase}
                onChange={(e) => setFrase(e.target.value)}
                className={cn(frase && !fraseOk && 'border-destructive')}
              />
            </div>
            <DialogFooter>
              <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
                Cancelar
              </button>
              <button
                type="submit"
                className={cn(boton('tinta'), 'bg-apple-rojo-texto hover:bg-apple-rojo-texto')}
                disabled={!listo || programar.isPending}
              >
                {programar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {faltan > 0 ? `Espera ${faltan} s para el segundo código` : 'Programar borrado'}
              </button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Cancelar un borrado programado: la vidriería sigue suspendida. */
export function CancelarBorradoDialog({ empresa, open, onOpenChange }: Props) {
  const cancelar = useCancelarBorrado()
  const { conSudo, pidiendoCodigo } = useSudo()
  const { toast } = useToast()
  const [nota, setNota] = useState('')

  useEffect(() => {
    if (!open) setNota('')
  }, [open])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const hecho = await conSudo(async () => {
        await cancelar.mutateAsync({ id: empresa.id, nota })
        return true
      })
      if (hecho) {
        toast({ title: 'Borrado cancelado', description: 'La vidriería sigue suspendida.', variant: 'success' })
        onOpenChange(false)
      }
    } catch (err) {
      toast({ title: 'No se pudo cancelar el borrado', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar el borrado</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · No se borrará. Sigue suspendida hasta que la reactives.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nota-cancelar-borrado">Nota interna</Label>
            <textarea
              id="nota-cancelar-borrado"
              rows={2}
              className={claseTextarea}
              placeholder="Ej: el cliente decidió seguir"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </div>
          <DialogFooter>
            <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
              Volver
            </button>
            <button type="submit" className={boton('tinta')} disabled={nota.trim().length < 5 || cancelar.isPending}>
              {cancelar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Cancelar borrado
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
