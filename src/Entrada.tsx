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

  // La app pesa más que toda la página pública: se adelanta solo cuando alguien va hacia «Iniciar sesión».
  useEffect(() => {
    if (!publica) return
    const alAcercarse = (e: Event) => {
      if (!(e.target instanceof Element) || !e.target.closest('a[href$="/login"]')) return
      cargarApp().catch(() => {})
      soltar()
    }
    const gestos = ['pointerover', 'pointerdown', 'focusin'] as const
    const soltar = () => gestos.forEach((g) => document.removeEventListener(g, alAcercarse))
    gestos.forEach((g) => document.addEventListener(g, alAcercarse, { passive: true }))
    return soltar
  }, [publica])

  return <Suspense fallback={<PageLoader />}>{publica ? <LandingPage /> : <App />}</Suspense>
}
