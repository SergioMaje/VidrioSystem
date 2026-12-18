import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { cargarAtajosDeUsuario } from '@/lib/atajos'
import { useVigilarSesionPanel } from '@/pages/plataforma/sesionUnica'
import { useCierrePorInactividad } from '@/pages/plataforma/inactividad'
import { useAtajosGlobales } from '@/hooks/useAtajosGlobales'
import { useAuth } from '@/hooks/useAuth'
import { CambiosSinGuardarProvider } from '@/providers/CambiosSinGuardarProvider'
import { Sidebar } from './Sidebar'
import { Navbar } from './Navbar'
import { CajaPendienteBanner } from './CajaPendienteBanner'
import { SolicitudesAnticipoBanner } from './SolicitudesAnticipoBanner'
import { AsistenciaPendienteBanner } from './AsistenciaPendienteBanner'
import { AyudaAtajosDialog } from './AyudaAtajosDialog'
import { VistaPlataformaBanner } from './VistaPlataformaBanner'

export function DashboardLayout() {
  const location = useLocation()
  const contenido = useRef<HTMLElement>(null)
  // Cada página empieza arriba, no a la altura en que quedó la anterior.
  useLayoutEffect(() => {
    contenido.current?.scrollTo({ top: 0 })
  }, [location.pathname])
  const [menuAbierto, setMenuAbierto] = useState(false)
  return (
    <CambiosSinGuardarProvider>
      <div className="relative flex h-[100dvh] overflow-hidden bg-gris-100 text-gris-900">
        {/* Luz de fondo suave, como en el panel, para que se note el vidrio. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(55rem_38rem_at_95%_-8%,rgba(0,113,227,0.11),transparent_70%),radial-gradient(45rem_32rem_at_-5%_105%,rgba(175,82,222,0.08),transparent_70%)]"
        />
        <Sidebar mobileOpen={menuAbierto} setMobileOpen={setMenuAbierto} />
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <VistaPlataformaBanner />
          <Navbar onAbrirMenu={() => setMenuAbierto(true)} />
          <CajaPendienteBanner />
          <SolicitudesAnticipoBanner />
          <AsistenciaPendienteBanner />
          <main ref={contenido} className="flex-1 overflow-y-auto p-4 lg:p-6">
            {/* La clave por ruta reinicia la animación de entrada en cada página. */}
            <div key={location.pathname} className="panel-apple-pagina">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      <AtajosGlobales />
    </CambiosSinGuardarProvider>
  )
}

/** Escucha los atajos de toda la app y monta su ayuda (tecla ?). */
function AtajosGlobales() {
  const { usuario, vista } = useAuth()
  // El superadmin en «ver como» también cae si abrió el panel en otro aparato.
  useVigilarSesionPanel(vista ? (usuario?.id ?? null) : null)
  // Y la sesión del superadmin se cierra igual por inactividad mientras ve una vidriería.
  useCierrePorInactividad(vista !== null)
  // Los atajos personalizados son de cada usuario (y de este aparato).
  const usuarioId = usuario?.id ?? null
  useEffect(() => cargarAtajosDeUsuario(usuarioId), [usuarioId])
  const { ayudaAbierta, setAyudaAbierta } = useAtajosGlobales(usuario?.rol)
  return <AyudaAtajosDialog open={ayudaAbierta} onOpenChange={setAyudaAbierta} />
}
