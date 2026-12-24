import { useEffect, useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { CodigoInput } from '@/components/shared/CodigoInput'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { useBorrarUsuario } from '@/hooks/useUsuariosEmpresa'
import { mensajeError, nombreCompleto } from '@/lib/utils'
import type { Usuario } from '@/types/database'

interface Props {
  usuario: Usuario | null
  onClose: () => void
}

/**
 * Borrar un usuario: se confirma con un código que llega al correo del admin. El servidor
 * lo comprueba y lo gasta. Si el usuario tiene registros a su nombre, se conservan con su
 * nombre; si no, se borra la cuenta entera.
 */
export function BorrarUsuarioDialog({ usuario, onClose }: Props) {
  const { usuario: yo, enviarCodigoPassword } = useAuth()
  const borrar = useBorrarUsuario()
  const { toast } = useToast()
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!usuario) {
      setEnviado(false)
      setCodigo('')
      setError(null)
    }
  }, [usuario])

  const enviar = async () => {
    setEnviando(true)
    setError(null)
    try {
      await enviarCodigoPassword()
      setEnviado(true)
    } catch (err) {
      setError(mensajeError(err, 'No se pudo enviar el código'))
    } finally {
      setEnviando(false)
    }
  }

  const confirmar = async (valor: string) => {
    if (!usuario || valor.length !== 6 || borrar.isPending) return
    setError(null)
    try {
      const { resultado } = await borrar.mutateAsync({ id: usuario.id, codigo: valor })
      toast({
        title: `${usuario.nombre} fue borrado`,
        description:
          resultado === 'conservado'
            ? 'Ya no puede entrar. Lo que registró se conserva con su nombre y su correo quedó libre.'
            : 'Se borró su cuenta.',
        variant: 'success',
      })
      onClose()
    } catch (err) {
      setCodigo('')
      setError(mensajeError(err, 'No se pudo borrar el usuario'))
    }
  }

  return (
    <Dialog open={usuario !== null} onOpenChange={(abierto) => !abierto && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Borrar a {usuario ? nombreCompleto(usuario) : ''}?</DialogTitle>
          <DialogDescription>
            {usuario?.email} · No podrá volver a entrar y no se puede deshacer. Lo que haya registrado (cotizaciones,
            ventas, caja) se conserva con su nombre. Si solo quieres quitarle el acceso por un tiempo, mejor desactívalo.
          </DialogDescription>
        </DialogHeader>

        {!enviado ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Para confirmar te enviaremos un código a tu correo <span className="font-medium text-foreground">{yo?.email}</span>.
            </p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              <Button variant="destructive" onClick={enviar} disabled={enviando}>
                {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                Enviar código
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Escribe el código de 6 dígitos que te llegó a {yo?.email}. Vale 15 minutos.
            </p>
            <CodigoInput
              id="codigo-borrar-usuario"
              value={codigo}
              onChange={(v) => {
                setCodigo(v)
                if (error) setError(null)
              }}
              onCompleto={(v) => void confirmar(v)}
              disabled={borrar.isPending}
              error={!!error}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" onClick={enviar} disabled={enviando || borrar.isPending}>
                {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Enviar otro código
              </Button>
              <Button variant="destructive" onClick={() => void confirmar(codigo)} disabled={codigo.length !== 6 || borrar.isPending}>
                {borrar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Borrar usuario
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
