import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// Etiquetas suaves: el color como tinte claro y el texto en su versión legible.
const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-apple-azul/25',
  {
    variants: {
      variant: {
        default: 'bg-apple-azul/10 text-apple-azul',
        secondary: 'bg-gris-900/[0.06] text-gris-700',
        destructive: 'bg-apple-rojo/10 text-apple-rojo-texto',
        outline: 'text-gris-700 shadow-[inset_0_0_0_1px_rgb(var(--gris-900)/0.12)]',
        success: 'bg-apple-verde/[0.14] text-apple-verde-texto',
        warning: 'bg-apple-naranja/[0.14] text-apple-naranja-texto',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div data-variante={variant ?? 'default'} className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
