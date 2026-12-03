import type { ReactNode } from 'react'
import { Layers } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Logo de VidrioSystem: cuadro con degradado azul e ícono, estilo ícono de app de Apple. */
export function Marca({ subtitulo, className }: { subtitulo?: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#2f8cff] to-[#5e5ce6] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_3px_10px_-2px_rgba(0,113,227,0.55)]">
        <Layers className="h-[18px] w-[18px]" strokeWidth={2.25} />
      </span>
      <span className="leading-tight">
        <span className="block text-[17px] font-semibold tracking-[-0.01em] text-[#1d1d1f]">VidrioSystem</span>
        {subtitulo && <span className="block text-xs text-[#6e6e73]">{subtitulo}</span>}
      </span>
    </div>
  )
}

/**
 * Fondo de las pantallas de acceso y del panel: gris de Apple con luces de color muy
 * suaves para que el vidrio de encima se note. Aplica el tema .panel-apple (index.css).
 */
export function FondoApple({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('panel-apple relative min-h-screen overflow-hidden bg-[#f5f5f7]', className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55rem_38rem_at_95%_-8%,rgba(0,113,227,0.14),transparent_70%),radial-gradient(45rem_32rem_at_-5%_105%,rgba(175,82,222,0.11),transparent_70%),radial-gradient(35rem_25rem_at_45%_55%,rgba(52,199,89,0.05),transparent_70%)]"
      />
      <div className="relative">{children}</div>
    </div>
  )
}
