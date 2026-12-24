import { lazy } from 'react'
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
import { OrdenesPage } from '@/pages/ordenes/OrdenesPage'
import { puedeVer, type Seccion } from '@/lib/permisos'
import { ProveedorDetalle } from '@/pages/proveedores/ProveedorDetalle'
import { ReportesPage } from '@/pages/reportes/ReportesPage'
import { CajaPage } from '@/pages/caja/CajaPage'
import { ConfiguracionPage } from '@/pages/configuracion/ConfiguracionPage'
import { TrabajadoresPage } from '@/pages/trabajadores/TrabajadoresPage'
import { TrabajadorDetallePage } from '@/pages/trabajadores/TrabajadorDetallePage'

/** Solo los roles que ven esa sección (src/lib/permisos.ts); el resto vuelve al Inicio. */
function ConPermiso({ seccion, children }: { seccion: Seccion; children: React.ReactNode }) {
  const { user, usuario, loading, perfilCargado } = useAuth()
  // `loading` baja antes de que llegue el perfil: con sesión y sin perfil aún, esperar.
  if (loading || (user && !perfilCargado)) return <PageLoader />
  if (!puedeVer(usuario?.rol, seccion)) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/** Órdenes: pestaña de Cotizaciones; bodega, que no ve cotizaciones, la tiene como página. */
function OrdenesRuta() {
  const { usuario } = useAuth()
  if (!puedeVer(usuario?.rol, 'cotizaciones')) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">Producción</h2>
          <p className="text-sm text-muted-foreground">Órdenes de trabajo del taller</p>
        </div>
        <OrdenesPage />
      </div>
    )
  }
  return <APestana ruta="/cotizaciones" tab="ordenes" />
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

const LandingPage = lazy(() => import('@/pages/landing/LandingPage').then((m) => ({ default: m.LandingPage })))

/**
 * Raíz con la app ya cargada: con sesión, el Inicio; sin ella, la página pública. Al visitante
 * que llega de primeras se la muestra Entrada.tsx sin descargar la app.
 */
function Raiz() {
  const { user, loading } = useAuth()
  if (loading) return <PageLoader />
  // ProtectedRoute manda al superadmin sin vidriería a su panel.
  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Raiz />} />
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
          <Route path="/inventario" element={<ConPermiso seccion="inventario"><InventarioPage /></ConPermiso>} />
          <Route path="/productos" element={<ConPermiso seccion="productos"><ProductosPage /></ConPermiso>} />
          <Route path="/cotizaciones" element={<ConPermiso seccion="cotizaciones"><CotizacionesPage /></ConPermiso>} />
          <Route path="/cotizaciones/nueva" element={<ConPermiso seccion="cotizaciones"><CotizacionFormPage /></ConPermiso>} />
          <Route path="/cotizaciones/:id/editar" element={<ConPermiso seccion="cotizaciones"><CotizacionFormPage /></ConPermiso>} />
          <Route path="/cotizaciones/:id" element={<ConPermiso seccion="cotizaciones"><CotizacionDetalle /></ConPermiso>} />
          <Route path="/proveedores" element={<ConPermiso seccion="inventario"><APestana ruta="/inventario" tab="proveedores" /></ConPermiso>} />
          <Route path="/proveedores/:id" element={<ConPermiso seccion="inventario"><ProveedorDetalle /></ConPermiso>} />
          <Route path="/clientes" element={<ConPermiso seccion="clientes"><ClientesPage /></ConPermiso>} />
          <Route path="/clientes/:id" element={<ConPermiso seccion="clientes"><ClienteDetalle /></ConPermiso>} />
          <Route path="/ordenes" element={<ConPermiso seccion="ordenes"><OrdenesRuta /></ConPermiso>} />
          <Route path="/ordenes/:id" element={<ConPermiso seccion="ordenes"><OrdenDetalle /></ConPermiso>} />
          {/* La venta directa vive ahora dentro de Caja. */}
          <Route path="/ventas" element={<Navigate to="/caja" replace />} />
          <Route path="/caja" element={<ConPermiso seccion="caja"><CajaPage /></ConPermiso>} />
          <Route path="/cartera" element={<ConPermiso seccion="caja"><APestana ruta="/caja" tab="cartera" /></ConPermiso>} />
          <Route path="/trabajadores" element={<ConPermiso seccion="trabajadores"><TrabajadoresPage /></ConPermiso>} />
          <Route path="/trabajadores/:id" element={<ConPermiso seccion="trabajadores"><TrabajadorDetallePage /></ConPermiso>} />
          <Route path="/reportes" element={<ConPermiso seccion="reportes"><ReportesPage /></ConPermiso>} />
          <Route path="/configuracion" element={<ConPermiso seccion="configuracion"><ConfiguracionPage /></ConPermiso>} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
