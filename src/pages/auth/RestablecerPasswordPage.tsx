import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/hooks/useAuth'
import { AuthShell } from './AuthShell'
import { NuevaPasswordForm } from './NuevaPasswordForm'

/**
 * Destino del enlace de «olvidé mi contraseña». supabase-js lee el token del enlace
 * (en el fragmento de la URL) y abre una sesión; aquí solo se elige la contraseña nueva.
 */
export function RestablecerPasswordPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()

  // Enlace vencido o ya usado: Supabase redirige con #error=...&error_code=otp_expired.
  const errorEnlace = useMemo(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const query = new URLSearchParams(window.location.search)
    return hash.get('error_code') ?? query.get('error_code') ?? hash.get('error') ?? query.get('error')
  }, [])

  if (loading) return <PageLoader />

  if (!user || errorEnlace) {
    return (
      <AuthShell titulo="El enlace no sirve">
        <div className="space-y-4 text-sm">
          <p>
            {errorEnlace === 'otp_expired'
              ? 'El enlace venció o ya se usó.'
              : 'No pudimos validar el enlace.'}{' '}
            Pide uno nuevo; solo funciona una vez y por tiempo limitado.
          </p>
          <Button asChild className="w-full">
            <Link to="/recuperar">Pedir otro enlace</Link>
          </Button>
          <Button asChild variant="link" className="w-full text-muted-foreground">
            <Link to="/login">Volver a iniciar sesión</Link>
          </Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell titulo="Crea tu contraseña nueva" descripcion={user.email}>
      <NuevaPasswordForm textoBoton="Guardar y entrar" onListo={() => navigate('/dashboard', { replace: true })} />
    </AuthShell>
  )
}
