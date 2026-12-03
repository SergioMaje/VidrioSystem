import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { AccesoBloqueadoPage } from '@/pages/auth/AccesoBloqueadoPage'

export function ProtectedRoute() {
  const { user, usuario, loading, perfilCargado, accesoBloqueado, esAdminPlataforma } = useAuth()
  const { pathname } = useLocation()

  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/login" replace />
  if (!perfilCargado) return <PageLoader />

  if (usuario?.debe_cambiar_password) return <Navigate to="/cambiar-password" replace />

  if (accesoBloqueado) {
    // Un admin de la plataforma sin vidriería propia solo usa el panel.
    if (esAdminPlataforma) {
      return pathname === '/plataforma' ? <Outlet /> : <Navigate to="/plataforma" replace />
    }
    return <AccesoBloqueadoPage motivo={accesoBloqueado} />
  }

  return <Outlet />
}
