import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { NuevaPasswordForm } from '@/pages/auth/NuevaPasswordForm'

/** Cambio voluntario de contraseña: menú de la cuenta de la app y del panel de la plataforma. */
export function CambiarPasswordDialog({
  open,
  onOpenChange,
  claseBoton,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  claseBoton?: string
}) {
  const { toast } = useToast()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cambiar contraseña</DialogTitle>
          <DialogDescription>Para confirmar que eres tú te pedimos la que usas hoy y un código que te enviamos al correo.</DialogDescription>
        </DialogHeader>
        {open && (
          <NuevaPasswordForm
            pedirActual="Contraseña actual"
            pedirCodigo
            className="pt-2"
            claseBoton={claseBoton}
            onListo={() => {
              onOpenChange(false)
              toast({
                title: 'Contraseña actualizada',
                description: 'Cerramos tu sesión en los otros dispositivos y te enviamos un correo de aviso.',
                variant: 'success',
              })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
