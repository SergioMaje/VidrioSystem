import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { InputDinero } from '@/components/shared/InputDinero'
import { useToast } from '@/hooks/useToast'
import { useGuardarPlan, useReactivarEmpresa, useRegistrarPago, useSuspenderEmpresa } from '@/hooks/usePlataforma'
import { cn, formatCOP, hoyBogota, mensajeError } from '@/lib/utils'
import type { EmpresaResumen, MotivoSuspension, PlanEmpresa } from '@/types/database'
import { diasDesde, haceCuanto } from './fechas'
import { boton } from './estilos'
import { CampoFecha } from './CampoFecha'
import { MEDIOS_PAGO, MOTIVOS, PLANES, sinCodigo } from './negocio'
import { useSudo } from './useSudo'

const claseTextarea =
  'w-full resize-y rounded-md border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

interface DialogoProps {
  empresa: EmpresaResumen
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Corre la acción en modo sudo (o con un código nuevo, si se indica para qué) y avisa el
 * resultado; devuelve si se hizo.
 */
function useAccionDelicada(codigoNuevoPara?: string) {
  const { conSudo, conCodigoNuevo } = useSudo()
  const { toast } = useToast()
  return async (accion: () => Promise<void>, exito: string, fallo: string): Promise<boolean> => {
    try {
      const correr = async () => {
        await accion()
        return true
      }
      const hecho = codigoNuevoPara ? await conCodigoNuevo(correr, codigoNuevoPara) : await conSudo(correr)
      if (hecho) toast({ title: exito, variant: 'success' })
      return hecho === true
    } catch (err) {
      toast({ title: fallo, description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
      return false
    }
  }
}

function Campo({ id, label, ayuda, children }: { id: string; label: string; ayuda?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </div>
  )
}

// ── Suspender ────────────────────────────────────────────────────────────────

export function SuspenderDialog({ empresa, open, onOpenChange }: DialogoProps) {
  const suspender = useSuspenderEmpresa()
  const ejecutar = useAccionDelicada('suspender')
  const { pidiendoCodigo } = useSudo()
  const [motivo, setMotivo] = useState<MotivoSuspension | ''>('')
  const [nota, setNota] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [mensajeEditado, setMensajeEditado] = useState(false)
  const [confirmacion, setConfirmacion] = useState('')

  useEffect(() => {
    if (!open) {
      setMotivo('')
      setNota('')
      setMensaje('')
      setMensajeEditado(false)
      setConfirmacion('')
    }
  }, [open])

  const elegirMotivo = (valor: MotivoSuspension) => {
    setMotivo(valor)
    // El mensaje sugerido sigue al motivo hasta que lo editen a mano.
    if (!mensajeEditado) setMensaje(MOTIVOS.find((m) => m.valor === valor)?.mensaje ?? '')
  }

  const nombreOk = confirmacion.trim().toLowerCase() === empresa.nombre.trim().toLowerCase()
  const listo = motivo !== '' && nota.trim().length >= 5 && mensaje.trim().length > 0 && nombreOk
  const reciente = (diasDesde(empresa.ultima_actividad) ?? Infinity) <= 7

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!listo) return
    const hecho = await ejecutar(
      () => suspender.mutateAsync({ id: empresa.id, motivo, nota, mensaje, confirmacion }),
      `${empresa.nombre} quedó suspendida`,
      'No se pudo suspender'
    )
    if (hecho) onOpenChange(false)
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Suspender vidriería</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · Sus datos se conservan y se puede reactivar cuando quieras.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={enviar} className="space-y-4">
          <div
            className={cn(
              'flex gap-3 rounded-lg border p-3 text-sm',
              reciente ? 'border-apple-rojo/30 bg-apple-rojo/[0.08] text-apple-rojo-texto' : 'border-apple-naranja/30 bg-apple-naranja/[0.08] text-apple-naranja-texto'
            )}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">
                {empresa.usuarios_activos === 1
                  ? 'Se cortará el acceso a 1 usuario'
                  : `Se cortará el acceso a ${empresa.usuarios_activos} usuarios`}{' '}
                de inmediato.
              </p>
              <p className="mt-0.5 opacity-80">
                Última actividad: {haceCuanto(empresa.ultima_actividad).toLowerCase()}
                {reciente && ' — la están usando estos días'}.
              </p>
            </div>
          </div>

          <Campo id="motivo" label="Motivo">
            <Select value={motivo} onValueChange={(v) => elegirMotivo(v as MotivoSuspension)}>
              <SelectTrigger id="motivo">
                <SelectValue placeholder="Elige el motivo" />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS.map((m) => (
                  <SelectItem key={m.valor} value={m.valor}>
                    {m.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>

          <Campo id="nota" label="Nota interna" ayuda="Solo la ven ustedes, en el historial.">
            <textarea
              id="nota"
              rows={2}
              className={claseTextarea}
              placeholder="Ej: debe octubre y noviembre, no contesta desde el 20/11"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </Campo>

          <Campo id="mensaje" label="Mensaje para sus usuarios" ayuda="Lo verán al intentar entrar.">
            <textarea
              id="mensaje"
              rows={3}
              className={claseTextarea}
              placeholder="Elige primero el motivo para ver un texto sugerido"
              value={mensaje}
              onChange={(e) => {
                setMensaje(e.target.value)
                setMensajeEditado(true)
              }}
            />
          </Campo>

          <Campo id="confirmacion" label={`Para confirmar, escribe «${empresa.nombre}»`}>
            <Input
              id="confirmacion"
              autoComplete="off"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              className={cn(confirmacion && !nombreOk && 'border-destructive')}
            />
          </Campo>

          <DialogFooter>
            <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={cn(boton("tinta"), "bg-apple-rojo-texto hover:bg-apple-rojo-texto")} disabled={!listo || suspender.isPending}>
              {suspender.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Suspender vidriería
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── Reactivar ────────────────────────────────────────────────────────────────

export function ReactivarDialog({ empresa, open, onOpenChange }: DialogoProps) {
  const reactivar = useReactivarEmpresa()
  const ejecutar = useAccionDelicada('reactivar')
  const { pidiendoCodigo } = useSudo()
  const [nota, setNota] = useState('')

  useEffect(() => {
    if (!open) setNota('')
  }, [open])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const hecho = await ejecutar(
      () => reactivar.mutateAsync({ id: empresa.id, nota }),
      `${empresa.nombre} está activa de nuevo`,
      'No se pudo reactivar'
    )
    if (hecho) onOpenChange(false)
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reactivar vidriería</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · Sus {empresa.usuarios_activos} usuarios activos podrán volver a entrar y ver todo como antes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <Campo id="nota-reactivar" label="Nota interna" ayuda="Por qué se reactiva. Queda en el historial.">
            <textarea
              id="nota-reactivar"
              rows={2}
              className={claseTextarea}
              placeholder="Ej: pagó por Nequi el 03/12"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </Campo>
          <DialogFooter>
            <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton("tinta")} disabled={nota.trim().length < 5 || reactivar.isPending}>
              {reactivar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Reactivar
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── Plan ─────────────────────────────────────────────────────────────────────

export function PlanDialog({ empresa, open, onOpenChange }: DialogoProps) {
  const guardar = useGuardarPlan()
  const ejecutar = useAccionDelicada()
  const { pidiendoCodigo } = useSudo()
  const [plan, setPlan] = useState<PlanEmpresa>(empresa.plan)
  const [valor, setValor] = useState('')
  const [proximo, setProximo] = useState('')

  useEffect(() => {
    if (open) {
      setPlan(empresa.plan)
      setValor(empresa.valor_plan > 0 ? String(empresa.valor_plan) : '')
      setProximo(empresa.proximo_cobro ?? '')
    }
  }, [open, empresa])

  const dePago = plan === 'mensual' || plan === 'anual'
  const listo = !dePago || (Number(valor) > 0 && proximo !== '')

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const hecho = await ejecutar(
      () =>
        guardar.mutateAsync({
          id: empresa.id,
          plan,
          valor: dePago ? Number(valor) : 0,
          proximoCobro: plan === 'gratis' ? null : proximo || null,
        }),
      'Plan actualizado',
      'No se pudo guardar el plan'
    )
    if (hecho) onOpenChange(false)
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Plan y cobro</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · Cuánto paga y cuándo le toca el próximo cobro.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {PLANES.map((p) => (
              <button
                key={p.valor}
                type="button"
                onClick={() => setPlan(p.valor)}
                className={cn(
                  'rounded-lg border p-3 text-left transition-colors',
                  plan === p.valor ? 'border-gris-900 ring-1 ring-gris-900' : 'border-gris-200 hover:bg-gris-50'
                )}
              >
                <p className="text-sm font-medium">{p.nombre}</p>
                <p className="text-xs text-muted-foreground">{p.descripcion}</p>
              </button>
            ))}
          </div>
          {dePago && (
            <Campo id="valor-plan" label={plan === 'anual' ? 'Valor por año' : 'Valor por mes'}>
              <InputDinero id="valor-plan" value={valor} onChange={setValor} />
            </Campo>
          )}
          {plan !== 'gratis' && (
            <Campo
              id="proximo-cobro"
              label={plan === 'prueba' ? 'La prueba termina el' : 'Próximo cobro'}
              ayuda={plan === 'prueba' ? 'Opcional. Para acordarse de pasarla a un plan de pago.' : undefined}
            >
              <CampoFecha id="proximo-cobro" etiqueta="Próximo cobro" valor={proximo} onCambio={setProximo} />
            </Campo>
          )}
          <DialogFooter>
            <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton("tinta")} disabled={!listo || guardar.isPending}>
              {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar plan
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ── Pago ─────────────────────────────────────────────────────────────────────

export function PagoDialog({ empresa, open, onOpenChange }: DialogoProps) {
  const registrar = useRegistrarPago()
  const ejecutar = useAccionDelicada()
  const { pidiendoCodigo } = useSudo()
  const [fecha, setFecha] = useState(hoyBogota())
  const [valor, setValor] = useState('')
  const [metodo, setMetodo] = useState('')
  const [referencia, setReferencia] = useState('')

  useEffect(() => {
    if (open) {
      setFecha(hoyBogota())
      setValor(empresa.valor_plan > 0 ? String(empresa.valor_plan) : '')
      setMetodo('')
      setReferencia('')
    }
  }, [open, empresa])

  const listo = fecha !== '' && Number(valor) > 0 && metodo !== ''

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const hecho = await ejecutar(
      () => registrar.mutateAsync({ id: empresa.id, fecha, valor: Number(valor), metodo, referencia }),
      `Pago de ${formatCOP(Number(valor))} registrado`,
      'No se pudo registrar el pago'
    )
    if (hecho) onOpenChange(false)
  }

  return (
    <Dialog open={open && !pidiendoCodigo} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar pago</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-gris-900">{empresa.nombre}</span> · El próximo cobro se corre un{' '}
            {empresa.plan === 'anual' ? 'año' : 'mes'} desde la fecha en que vencía.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Campo id="fecha-pago" label="Fecha">
              <CampoFecha id="fecha-pago" etiqueta="Fecha del pago" valor={fecha} max={hoyBogota()} onCambio={setFecha} />
            </Campo>
            <Campo id="valor-pago" label="Valor">
              <InputDinero id="valor-pago" value={valor} onChange={setValor} />
            </Campo>
          </div>
          <Campo id="medio-pago" label="Medio de pago">
            <Select value={metodo} onValueChange={setMetodo}>
              <SelectTrigger id="medio-pago">
                <SelectValue placeholder="Elige el medio" />
              </SelectTrigger>
              <SelectContent>
                {MEDIOS_PAGO.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo id="referencia-pago" label="Referencia (opcional)">
            <Input
              id="referencia-pago"
              placeholder="Número de transacción o comprobante"
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
            />
          </Campo>
          <DialogFooter>
            <button type="button" className={boton()} onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton("tinta")} disabled={!listo || registrar.isPending}>
              {registrar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar pago
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
