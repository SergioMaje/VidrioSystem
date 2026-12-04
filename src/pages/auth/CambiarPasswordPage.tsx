import { Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/hooks/useAuth'
import { AuthShell } from './AuthShell'
import { NuevaPasswordForm } from './NuevaPasswordForm'

/** Primer ingreso con contraseña temporal: hay que elegir una propia antes de seguir. */
export function CambiarPasswordPage() {
  const { user, usuario, loading, perfilCargado, signOut } = useAuth()
  const navigate = useNavigate()

  if (loading || (user && !perfilCargado)) return <PageLoader />
  if (!user) return <Navigate to="/login" replace />
  if (!usuario?.debe_cambiar_password) return <Navigate to="/dashboard" replace />

  return (
    <AuthShell
      titulo={`Hola, ${usuario.nombre}`}
      descripcion="Entraste con una contraseña temporal. Elige una propia para continuar."
    >
      <NuevaPasswordForm pedirActual="Contraseña temporal (la que te dieron)" textoBoton="Guardar y entrar" onListo={() => navigate('/dashboard', { replace: true })} />
      <Button variant="link" className="mt-2 w-full text-muted-foreground" onClick={signOut}>
        Cerrar sesión
      </Button>
    </AuthShell>
  )
}
