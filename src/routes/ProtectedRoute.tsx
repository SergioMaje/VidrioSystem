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

  const enPanel = pathname === '/plataforma' || pathname.startsWith('/plataforma/')

  if (accesoBloqueado) {
    // El superadmin sin vidriería propia (y sin estar viendo una) solo usa su panel.
    if (esAdminPlataforma) return enPanel ? <Outlet /> : <Navigate to="/plataforma" replace />
    return <AccesoBloqueadoPage motivo={accesoBloqueado} />
  }

  return <Outlet />
}
