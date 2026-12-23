import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { FondoApple, Marca } from '@/components/shared/FondoApple'

/**
 * Marco de las pantallas sin sesión o previas a la app (entrar, recuperar, primera
 * contraseña): logo y una hoja de vidrio centrada, estilo Apple.
 */
export function AuthShell({
  titulo,
  descripcion,
  volverAlSitio = false,
  children,
}: {
  titulo: string
  descripcion?: ReactNode
  /** Muestra arriba el enlace a la página pública. */
  volverAlSitio?: boolean
  children: ReactNode
}) {
  return (
    <FondoApple className="auth-apple">
      {volverAlSitio && (
        <Link
          to="/"
          className="absolute left-2 top-2 z-10 inline-flex h-11 items-center gap-1 rounded-full pl-2.5 pr-4 text-[15px] text-gris-600 transition-colors hover:bg-gris-900/[0.05] hover:text-gris-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:left-5 sm:top-4"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
          Volver al sitio
        </Link>
      )}
      <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-8 sm:py-10">
        <Marca subtitulo="Gestión para vidrierías" className="mb-6 sm:mb-8" />
        <div className="w-full max-w-[400px] rounded-[22px] border border-superficie/80 bg-superficie/70 p-6 sm:p-8 shadow-[0_0_0_0.5px_rgba(0,0,0,0.05),0_24px_60px_-20px_rgba(0,0,0,0.22)] backdrop-blur-2xl">
          <h1 className="text-center text-[24px] font-semibold tracking-[-0.02em] text-gris-900">{titulo}</h1>
          {descripcion && <p className="mt-1.5 text-center text-[15px] leading-snug text-gris-500">{descripcion}</p>}
          <div className="mt-7">{children}</div>
        </div>
        <p className="mt-8 text-xs text-gris-400">© {new Date().getFullYear()} VidrioSystem</p>
      </div>
    </FondoApple>
  )
}
