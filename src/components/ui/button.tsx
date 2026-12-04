import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// Botones al estilo Apple: cápsulas; el principal en azul de sistema, el de contorno de vidrio.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[background-color,box-shadow,color,opacity,transform] duration-200 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] active:scale-[0.96] active:duration-75 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-apple-azul/25 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-apple-azul text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,113,227,0.35)] hover:bg-apple-azul-oscuro',
        destructive:
          'bg-apple-rojo text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(255,59,48,0.35)] hover:bg-[#e3342b]',
        outline:
          'bg-gradient-to-b from-superficie/95 to-superficie/70 text-gris-900 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.1),0_1px_3px_rgba(0,0,0,0.08)] hover:to-superficie/95',
        secondary: 'bg-gris-900/[0.06] text-gris-900 hover:bg-gris-900/[0.1]',
        ghost: 'text-gris-700 hover:bg-gris-900/[0.05] hover:text-gris-900',
        link: 'text-apple-azul underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3.5 text-[13px]',
        lg: 'h-11 px-7 text-[15px]',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
