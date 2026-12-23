import { lazy, Suspense, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { haySesionGuardada } from '@/lib/sesionGuardada'

const cargarApp = () => import('./App')
const App = lazy(cargarApp)
const LandingPage = lazy(() => import('@/pages/landing/LandingPage').then((m) => ({ default: m.LandingPage })))

/**
 * Decide qué se descarga: un visitante en la raíz recibe solo la página pública; cualquier otra
 * ruta, o quien ya tiene sesión, recibe la app.
 */
export function Entrada() {
  const { pathname } = useLocation()
  const publica = pathname === '/' && !haySesionGuardada()

  // Con la página pública ya lista, se adelanta la app para que «Iniciar sesión» abra enseguida.
  useEffect(() => {
    if (!publica) return
    const espera = window.setTimeout(() => { cargarApp().catch(() => {}) }, 4000)
    return () => window.clearTimeout(espera)
  }, [publica])

  return <Suspense fallback={<PageLoader />}>{publica ? <LandingPage /> : <App />}</Suspense>
}
