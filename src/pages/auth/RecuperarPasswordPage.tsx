import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, MailCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuth } from '@/hooks/useAuth'
import { AuthShell } from './AuthShell'

const schema = z.object({ email: z.string().email('Ingresa un correo válido') })
type Form = z.infer<typeof schema>

export function RecuperarPasswordPage() {
  const { enviarRecuperacion } = useAuth()
  const [enviadoA, setEnviadoA] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async ({ email }: Form) => {
    setError(null)
    try {
      await enviarRecuperacion(email.trim().toLowerCase())
      setEnviadoA(email)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el correo')
    }
  }

  if (enviadoA) {
    return (
      <AuthShell titulo="Revisa tu correo">
        <div className="space-y-4 text-sm">
          <div className="flex justify-center">
            <MailCheck className="h-10 w-10 text-primary" />
          </div>
          {/* No se dice si el correo existe: así nadie averigua qué cuentas hay. */}
          <p>
            Si <strong>{enviadoA}</strong> tiene una cuenta, te llegará un enlace para crear una
            contraseña nueva. Puede tardar unos minutos; revisa también la carpeta de spam.
          </p>
          <p className="text-muted-foreground">
            ¿No llega? Pídele al administrador de tu vidriería que te restablezca la contraseña.
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Volver a iniciar sesión</Link>
          </Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      titulo="¿Olvidaste tu contraseña?"
      descripcion="Escribe tu correo y te enviamos un enlace para crear una nueva."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="email">Correo electrónico</Label>
          <Input id="email" type="email" autoComplete="email" autoFocus placeholder="correo@ejemplo.com" {...register('email')} />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Enviar enlace
        </Button>
        <Button asChild variant="link" className="w-full text-muted-foreground">
          <Link to="/login">Volver a iniciar sesión</Link>
        </Button>
      </form>
    </AuthShell>
  )
}
