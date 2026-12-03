import type { ReactNode } from 'react'
import { FondoApple, Marca } from '@/components/shared/FondoApple'

/**
 * Marco de las pantallas sin sesión o previas a la app (entrar, recuperar, primera
 * contraseña): logo y una hoja de vidrio centrada, estilo Apple.
 */
export function AuthShell({
  titulo,
  descripcion,
  children,
}: {
  titulo: string
  descripcion?: ReactNode
  children: ReactNode
}) {
  return (
    <FondoApple className="auth-apple">
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
        <Marca subtitulo="Gestión para vidrierías" className="mb-8" />
        <div className="w-full max-w-[400px] rounded-[22px] border border-white/80 bg-white/70 p-8 shadow-[0_0_0_0.5px_rgba(0,0,0,0.05),0_24px_60px_-20px_rgba(0,0,0,0.22)] backdrop-blur-2xl">
          <h1 className="text-center text-[24px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">{titulo}</h1>
          {descripcion && <p className="mt-1.5 text-center text-[15px] leading-snug text-[#6e6e73]">{descripcion}</p>}
          <div className="mt-7">{children}</div>
        </div>
        <p className="mt-8 text-xs text-[#86868b]">© {new Date().getFullYear()} VidrioSystem</p>
      </div>
    </FondoApple>
  )
}
