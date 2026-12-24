import { cn } from '@/lib/utils'

interface LoadingSpinnerProps {
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

/**
 * Indicador de actividad de Apple: ocho rayitas que se apagan en círculo, en gris, no un
 * aro azul girando. Respeta «reducir movimiento» (se queda quieto, igual se entiende).
 */
export function IndicadorActividad({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('indicador-actividad text-gris-400', className)} role="status" aria-label="Cargando">
      {Array.from({ length: 8 }, (_, i) => (
        <rect
          key={i}
          x="11"
          y="2"
          width="2"
          height="6"
          rx="1"
          fill="currentColor"
          transform={`rotate(${i * 45} 12 12)`}
          style={{ animationDelay: `${(i - 8) * 0.125}s` }}
        />
      ))}
    </svg>
  )
}

export function LoadingSpinner({ className, size = 'md' }: LoadingSpinnerProps) {
  const sizeClasses = { sm: 'h-4 w-4', md: 'h-6 w-6', lg: 'h-9 w-9' }
  return (
    <div className={cn('flex items-center justify-center', className)}>
      <IndicadorActividad className={sizeClasses[size]} />
    </div>
  )
}

export function PageLoader() {
  return (
    <div className="flex h-[100dvh] items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  )
}
