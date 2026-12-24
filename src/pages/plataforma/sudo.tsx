import { useCallback, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { supabase } from '@/lib/supabase'
import { mensajeError } from '@/lib/utils'
import { boton } from './estilos'
import { CodigoInput, VidaCodigo } from '@/components/shared/CodigoInput'
import { SudoContext } from './useSudo'

const KEY_SUDO = ['plataforma', 'sudo']

async function leerSudo(): Promise<Date | null> {
  const { data, error } = await supabase.rpc('plataforma_estado_sudo')
  if (error) throw error
  return data ? new Date(data as string) : null
}

interface Pedido {
  titulo: string
  descripcion: string
}

const PEDIDO_SUDO: Pedido = {
  titulo: 'Confirma que eres tú',
  descripcion:
    'Escribe el código de tu app de autenticación. No te lo volveremos a pedir en las próximas 2 horas mientras sigas trabajando.',
}

export function SudoProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data: sudoHasta = null } = useQuery({ queryKey: KEY_SUDO, queryFn: leerSudo, refetchInterval: 60_000 })
  const [pedido, setPedido] = useState<Pedido | null>(null)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const pedirCodigo = useCallback(
    (p: Pedido) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve
        setPedido(p)
      }),
    []
  )

  const terminar = (ok: boolean) => {
    setPedido(null)
    resolver.current?.(ok)
    resolver.current = null
  }

  const conSudo = useCallback(
    async <T,>(accion: () => Promise<T>): Promise<T | undefined> => {
      const activo = await leerSudo().catch(() => null)
      if (!activo && !(await pedirCodigo(PEDIDO_SUDO))) return undefined
      try {
        return await accion()
      } catch (err) {
        // Venció justo entre la consulta y la acción: se pide el código y se reintenta.
        if (mensajeError(err, '').includes('SUDO_REQUERIDO') && (await pedirCodigo(PEDIDO_SUDO))) return await accion()
        throw err
      } finally {
        void qc.invalidateQueries({ queryKey: KEY_SUDO })
      }
    },
    [pedirCodigo, qc]
  )

  const conCodigoNuevo = useCallback(
    async <T,>(accion: () => Promise<T>, que: string): Promise<T | undefined> => {
      const pedidoNuevo: Pedido = {
        titulo: `Código para ${que}`,
        descripcion: 'Esta acción siempre pide un código nuevo de tu app, aunque lo hayas escrito hace poco.',
      }
      if (!(await pedirCodigo(pedidoNuevo))) return undefined
      try {
        return await accion()
      } finally {
        void qc.invalidateQueries({ queryKey: KEY_SUDO })
      }
    },
    [pedirCodigo, qc]
  )

  return (
    <SudoContext.Provider value={{ sudoHasta, pidiendoCodigo: pedido !== null, conSudo, conCodigoNuevo }}>
      {children}
      <SudoDialog pedido={pedido} onTerminar={terminar} />
    </SudoContext.Provider>
  )
}

function SudoDialog({ pedido, onTerminar }: { pedido: Pedido | null; onTerminar: (ok: boolean) => void }) {
  const abierto = pedido !== null
  const titulo = pedido?.titulo ?? ''
  const descripcion = pedido?.descripcion ?? ''
  const qc = useQueryClient()
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cerrar = (ok: boolean) => {
    setCodigo('')
    setError(null)
    setEnviando(false)
    onTerminar(ok)
  }

  const confirmar = (e: FormEvent) => {
    e.preventDefault()
    void verificar(codigo)
  }

  const verificar = async (valor: string) => {
    if (valor.length !== 6 || enviando) return
    setEnviando(true)
    setError(null)
    try {
      const { data, error: errLista } = await supabase.auth.mfa.listFactors()
      if (errLista) throw errLista
      const factor = data.totp[0]
      if (!factor) throw new Error('Tu cuenta no tiene una app de autenticación vinculada.')
      const { error: errCodigo } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: valor })
      if (errCodigo) {
        throw new Error(
          /invalid|expired/i.test(errCodigo.message) ? 'Código incorrecto o vencido. Espera el siguiente.' : errCodigo.message
        )
      }
      const { error: errSudo } = await supabase.rpc('plataforma_iniciar_sudo')
      if (errSudo) throw errSudo
      await qc.invalidateQueries({ queryKey: KEY_SUDO })
      cerrar(true)
    } catch (err) {
      setCodigo('')
      setEnviando(false)
      setError(mensajeError(err, 'No se pudo confirmar el código').replace(/^[A-Z_]+:\s*/, ''))
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && cerrar(false)}>
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]">
        <div className="border-b border-gris-200 px-6 py-5">
          <p className="text-xs font-medium uppercase tracking-wider text-gris-400">Verificación</p>
          <DialogTitle className="mt-1 text-lg">{titulo}</DialogTitle>
          <DialogDescription className="mt-1.5 leading-relaxed">{descripcion}</DialogDescription>
        </div>
        <form onSubmit={confirmar} className="space-y-4 px-6 py-5">
          <CodigoInput
            id="codigo-sudo"
            value={codigo}
            onChange={(v) => {
              setCodigo(v)
              if (error) setError(null)
            }}
            onCompleto={(v) => void verificar(v)}
            disabled={enviando}
            error={!!error}
          />
          {error ? <p className="text-sm text-apple-rojo-texto">{error}</p> : <VidaCodigo />}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={boton()} onClick={() => cerrar(false)}>
              Cancelar
            </button>
            <button type="submit" className={boton("tinta")} disabled={codigo.length !== 6 || enviando}>
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmar
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
