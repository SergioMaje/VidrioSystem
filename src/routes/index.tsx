import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { ProtectedRoute } from './ProtectedRoute'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { PageLoader } from '@/components/shared/LoadingSpinner'

import { LoginPage } from '@/pages/auth/LoginPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { InventarioPage } from '@/pages/inventario/InventarioPage'
import { ProductosPage } from '@/pages/productos/ProductosPage'
import { CotizacionesPage } from '@/pages/cotizaciones/CotizacionesPage'
import { CotizacionFormPage } from '@/pages/cotizaciones/CotizacionFormPage'
import { CotizacionDetalle } from '@/pages/cotizaciones/CotizacionDetalle'
import { ClientesPage } from '@/pages/clientes/ClientesPage'
import { ClienteDetalle } from '@/pages/clientes/ClienteDetalle'
import { OrdenesPage } from '@/pages/ordenes/OrdenesPage'
import { OrdenDetalle } from '@/pages/ordenes/OrdenDetalle'
import { ProveedoresPage } from '@/pages/proveedores/ProveedoresPage'
import { ProveedorDetalle } from '@/pages/proveedores/ProveedorDetalle'
import { ReportesPage } from '@/pages/reportes/ReportesPage'
import { CajaPage } from '@/pages/caja/CajaPage'
import { CarteraPage } from '@/pages/cartera/CarteraPage'
import { ConfiguracionPage } from '@/pages/configuracion/ConfiguracionPage'
import { TrabajadoresPage } from '@/pages/trabajadores/TrabajadoresPage'
import { TrabajadorDetallePage } from '@/pages/trabajadores/TrabajadorDetallePage'

/** Secciones del admin: el resto ve un aviso (la base igual no le devuelve nada). */
function SoloAdmin({ children }: { children: React.ReactNode }) {
  const { user, usuario, loading } = useAuth()
  // `loading` baja antes de que llegue el perfil: con sesión y sin perfil aún, esperar.
  if (loading || (user && !usuario)) return <PageLoader />
  if (usuario?.rol !== 'admin') return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <PageLoader />
  return <Navigate to={user ? '/dashboard' : '/login'} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/inventario" element={<InventarioPage />} />
          <Route path="/productos" element={<ProductosPage />} />
          <Route path="/cotizaciones" element={<CotizacionesPage />} />
          <Route path="/cotizaciones/nueva" element={<CotizacionFormPage />} />
          <Route path="/cotizaciones/:id/editar" element={<CotizacionFormPage />} />
          <Route path="/cotizaciones/:id" element={<CotizacionDetalle />} />
          <Route path="/proveedores" element={<ProveedoresPage />} />
          <Route path="/proveedores/:id" element={<ProveedorDetalle />} />
          <Route path="/clientes" element={<ClientesPage />} />
          <Route path="/clientes/:id" element={<ClienteDetalle />} />
          <Route path="/ordenes" element={<OrdenesPage />} />
          <Route path="/ordenes/:id" element={<OrdenDetalle />} />
          {/* La venta directa vive ahora dentro de Caja. */}
          <Route path="/ventas" element={<Navigate to="/caja" replace />} />
          <Route path="/caja" element={<CajaPage />} />
          <Route path="/cartera" element={<CarteraPage />} />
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
