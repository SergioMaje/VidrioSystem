import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { ProtectedRoute } from './ProtectedRoute'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { PageLoader } from '@/components/shared/LoadingSpinner'

import { LoginPage } from '@/pages/auth/LoginPage'
import { RecuperarPasswordPage } from '@/pages/auth/RecuperarPasswordPage'
import { RestablecerPasswordPage } from '@/pages/auth/RestablecerPasswordPage'
import { CambiarPasswordPage } from '@/pages/auth/CambiarPasswordPage'
import { PlataformaLayout } from '@/pages/plataforma/PlataformaLayout'
import { ResumenPlataformaPage } from '@/pages/plataforma/ResumenPlataformaPage'
import { VidrieriasPage } from '@/pages/plataforma/VidrieriasPage'
import { VidrieriaDetallePage } from '@/pages/plataforma/VidrieriaDetallePage'
import { DosPasosPage } from '@/pages/plataforma/DosPasosPage'
import { CobrosPage } from '@/pages/plataforma/CobrosPage'
import { UsuariosPlataformaPage } from '@/pages/plataforma/UsuariosPlataformaPage'
import { AuditoriaPage } from '@/pages/plataforma/AuditoriaPage'
import { SeguridadPage } from '@/pages/plataforma/SeguridadPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { InventarioPage } from '@/pages/inventario/InventarioPage'
import { ProductosPage } from '@/pages/productos/ProductosPage'
import { CotizacionesPage } from '@/pages/cotizaciones/CotizacionesPage'
import { CotizacionFormPage } from '@/pages/cotizaciones/CotizacionFormPage'
import { CotizacionDetalle } from '@/pages/cotizaciones/CotizacionDetalle'
import { ClientesPage } from '@/pages/clientes/ClientesPage'
import { ClienteDetalle } from '@/pages/clientes/ClienteDetalle'
import { OrdenDetalle } from '@/pages/ordenes/OrdenDetalle'
import { ProveedorDetalle } from '@/pages/proveedores/ProveedorDetalle'
import { ReportesPage } from '@/pages/reportes/ReportesPage'
import { CajaPage } from '@/pages/caja/CajaPage'
import { ConfiguracionPage } from '@/pages/configuracion/ConfiguracionPage'
import { TrabajadoresPage } from '@/pages/trabajadores/TrabajadoresPage'
import { TrabajadorDetallePage } from '@/pages/trabajadores/TrabajadorDetallePage'

/** Secciones del admin: el resto ve un aviso (la base igual no le devuelve nada). */
function SoloAdmin({ children }: { children: React.ReactNode }) {
  const { user, usuario, loading, perfilCargado } = useAuth()
  // `loading` baja antes de que llegue el perfil: con sesión y sin perfil aún, esperar.
  if (loading || (user && !perfilCargado)) return <PageLoader />
  if (usuario?.rol !== 'admin') return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/**
 * Solo los dueños del sistema (tabla plataforma_admins) y con 2FA confirmado en esta
 * sesión. La base igual rechaza a los demás.
 */
function SoloPlataforma({ children }: { children: React.ReactNode }) {
  const { user, loading, perfilCargado, esAdminPlataforma, aal } = useAuth()
  if (loading || (user && !perfilCargado)) return <PageLoader />
  if (!esAdminPlataforma) return <Navigate to="/dashboard" replace />
  if (aal !== 'aal2') return <DosPasosPage />
  return <>{children}</>
}

/**
 * Las secciones que ahora son pestañas de otra página. Conserva los filtros de
 * la URL (p. ej. `/ordenes?estado=…` desde enlaces guardados).
 */
function APestana({ ruta, tab }: { ruta: string; tab: string }) {
  const [searchParams] = useSearchParams()
  searchParams.set('tab', tab)
  return <Navigate to={`${ruta}?${searchParams.toString()}`} replace />
}

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <PageLoader />
  // ProtectedRoute manda al superadmin sin vidriería a su panel.
  return <Navigate to={user ? '/dashboard' : '/login'} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/recuperar" element={<RecuperarPasswordPage />} />
      <Route path="/restablecer" element={<RestablecerPasswordPage />} />
      <Route path="/cambiar-password" element={<CambiarPasswordPage />} />

      <Route element={<ProtectedRoute />}>
        {/* Panel del superadmin: layout propio, aparte de la app de las vidrierías. */}
        <Route element={<SoloPlataforma><PlataformaLayout /></SoloPlataforma>}>
          <Route path="/plataforma" element={<ResumenPlataformaPage />} />
          <Route path="/plataforma/vidrierias" element={<VidrieriasPage />} />
          <Route path="/plataforma/vidrierias/:id" element={<VidrieriaDetallePage />} />
          <Route path="/plataforma/cobros" element={<CobrosPage />} />
          <Route path="/plataforma/usuarios" element={<UsuariosPlataformaPage />} />
          <Route path="/plataforma/auditoria" element={<AuditoriaPage />} />
          <Route path="/plataforma/seguridad" element={<SeguridadPage />} />
        </Route>

        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/inventario" element={<InventarioPage />} />
          <Route path="/productos" element={<ProductosPage />} />
          <Route path="/cotizaciones" element={<CotizacionesPage />} />
          <Route path="/cotizaciones/nueva" element={<CotizacionFormPage />} />
          <Route path="/cotizaciones/:id/editar" element={<CotizacionFormPage />} />
          <Route path="/cotizaciones/:id" element={<CotizacionDetalle />} />
          <Route path="/proveedores" element={<APestana ruta="/inventario" tab="proveedores" />} />
          <Route path="/proveedores/:id" element={<ProveedorDetalle />} />
          <Route path="/clientes" element={<ClientesPage />} />
          <Route path="/clientes/:id" element={<ClienteDetalle />} />
          <Route path="/ordenes" element={<APestana ruta="/cotizaciones" tab="ordenes" />} />
          <Route path="/ordenes/:id" element={<OrdenDetalle />} />
          {/* La venta directa vive ahora dentro de Caja. */}
          <Route path="/ventas" element={<Navigate to="/caja" replace />} />
          <Route path="/caja" element={<CajaPage />} />
          <Route path="/cartera" element={<APestana ruta="/caja" tab="cartera" />} />
          <Route path="/trabajadores" element={<SoloAdmin><TrabajadoresPage /></SoloAdmin>} />
          <Route path="/trabajadores/:id" element={<SoloAdmin><TrabajadorDetallePage /></SoloAdmin>} />
          <Route path="/reportes" element={<ReportesPage />} />
          <Route path="/configuracion" element={<ConfiguracionPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
