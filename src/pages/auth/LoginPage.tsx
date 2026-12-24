import { useState, useEffect } from 'react'
import { fueReemplazada, olvidarReemplazo } from '@/pages/plataforma/sesionUnica'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuth } from '@/hooks/useAuth'
import { AuthShell } from './AuthShell'

const loginSchema = z.object({
  email: z.string().email('Ingresa un correo válido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
})

type LoginForm = z.infer<typeof loginSchema>

export function LoginPage() {
  const { signIn, user } = useAuth()
  const navigate = useNavigate()
  const [verPassword, setVerPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // El panel superadmin cierra la sesión tras 30 minutos sin uso y lo avisa aquí.
  const [porInactividad] = useState(() => sessionStorage.getItem('cierre-inactividad') === '1')
  // Y la cierra en este aparato si el panel se abrió en otro (una sola sesión a la vez).
  const [porOtroDispositivo] = useState(fueReemplazada)
  // Las marcas se borran después de pintar: en desarrollo React llama dos veces a los
  // inicializadores, y borrarlas ahí dejaba el segundo sin aviso.
  useEffect(() => {
    sessionStorage.removeItem('cierre-inactividad')
    olvidarReemplazo()
  }, [])

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true })
  }, [user, navigate])

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (data: LoginForm) => {
    setError(null)
    try {
      await signIn(data.email, data.password)
      // la navegación ocurre en el useEffect cuando user cambia
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión')
    }
  }

  return (
    <AuthShell titulo="Iniciar sesión" descripcion="Entra con tu correo y tu contraseña" volverAlSitio>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {porOtroDispositivo && !error && (
          <Alert>
            <AlertDescription>
              Abriste el panel en otro dispositivo, así que cerramos la sesión aquí. Si no fuiste tú,
              entra y cambia tu contraseña.
            </AlertDescription>
          </Alert>
        )}
        {porInactividad && !error && (
          <Alert>
            <AlertDescription>Cerramos tu sesión por 30 minutos sin uso. Vuelve a entrar.</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Correo electrónico</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="correo@ejemplo.com"
            {...register('email')}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Contraseña</Label>
            <Link to="/recuperar" className="text-xs text-muted-foreground hover:text-primary hover:underline">
              ¿La olvidaste?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={verPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              className="pr-11"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setVerPassword((v) => !v)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gris-400 transition-colors hover:text-gris-700"
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              title={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              {verPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isSubmitting ? 'Entrando…' : 'Iniciar sesión'}
        </Button>
      </form>

      <p className="mt-4 text-center text-sm text-muted-foreground">
        ¿No tienes cuenta? Pídela al administrador de tu vidriería.
      </p>
    </AuthShell>
  )
}
