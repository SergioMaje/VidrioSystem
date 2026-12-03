import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuth } from '@/hooks/useAuth'

export const MIN_PASSWORD = 8

const schema = z
  .object({
    password: z.string().min(MIN_PASSWORD, `Usa al menos ${MIN_PASSWORD} caracteres`),
    confirmar: z.string(),
  })
  .refine((d) => d.password === d.confirmar, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmar'],
  })

type Form = z.infer<typeof schema>

/**
 * Pide la contraseña nueva dos veces y la guarda para la sesión actual. Lo usan el
 * cambio obligatorio del primer ingreso, el enlace de «olvidé mi contraseña» y el
 * cambio voluntario desde el menú del usuario.
 */
export function NuevaPasswordForm({
  textoBoton = 'Guardar contraseña',
  onListo,
}: {
  textoBoton?: string
  onListo: () => void
}) {
  const { cambiarPassword } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  })

  const onSubmit = async ({ password }: Form) => {
    setError(null)
    try {
      await cambiarPassword(password)
      onListo()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="password-nueva">Contraseña nueva</Label>
        <Input id="password-nueva" type="password" autoComplete="new-password" autoFocus {...register('password')} />
        {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password-confirmar">Repítela</Label>
        <Input id="password-confirmar" type="password" autoComplete="new-password" {...register('confirmar')} />
        {errors.confirmar && <p className="text-xs text-destructive">{errors.confirmar.message}</p>}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {textoBoton}
      </Button>
    </form>
  )
}
