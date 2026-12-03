import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { AccesoBloqueadoPage } from '@/pages/auth/AccesoBloqueadoPage'

export function ProtectedRoute() {
  const { user, usuario, loading, perfilCargado, accesoBloqueado, esAdminPlataforma, vista, aal } = useAuth()
  const { pathname } = useLocation()

  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/login" replace />
  if (!perfilCargado) return <PageLoader />

  if (usuario?.debe_cambiar_password) return <Navigate to="/cambiar-password" replace />

  const enPanel = pathname === '/plataforma' || pathname.startsWith('/plataforma/')

  // «Ver como» exige 2FA: sin él la base no resuelve la vidriería y todo saldría vacío.
  // El panel pide el código y, al montarse, sale de la vista.
  if (vista && aal !== 'aal2' && !enPanel) return <Navigate to="/plataforma" replace />

  if (accesoBloqueado) {
    // El superadmin sin vidriería propia (y sin estar viendo una) solo usa su panel.
    if (esAdminPlataforma) return enPanel ? <Outlet /> : <Navigate to="/plataforma" replace />
    return <AccesoBloqueadoPage motivo={accesoBloqueado} />
  }

  return <Outlet />
}
