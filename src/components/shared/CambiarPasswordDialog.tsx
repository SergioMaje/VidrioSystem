import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { NuevaPasswordForm } from '@/pages/auth/NuevaPasswordForm'

/** Cambio voluntario de contraseña: menú de la cuenta de la app y del panel de la plataforma. */
export function CambiarPasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cambiar contraseña</DialogTitle>
          <DialogDescription>Elige una contraseña nueva para tu cuenta.</DialogDescription>
        </DialogHeader>
        {open && (
          <NuevaPasswordForm
            onListo={() => {
              onOpenChange(false)
              toast({ title: 'Contraseña actualizada', variant: 'success' })
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
