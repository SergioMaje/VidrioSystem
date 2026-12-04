import * as React from 'react'
import { CampoFecha } from '@/components/shared/CampoFecha'
import { cn } from '@/lib/utils'

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    // Fechas controladas: calendario de vidrio propio en vez del de Windows (no se puede estilizar).
    if (type === 'date' && typeof props.value === 'string' && props.onChange) {
      const { value, onChange, name, id, min, max, disabled } = props
      return (
        <CampoFecha
          id={id}
          valor={value}
          min={typeof min === 'string' ? min : undefined}
          max={typeof max === 'string' ? max : undefined}
          disabled={disabled}
          etiqueta={props['aria-label']}
          className={className}
          onCambio={(iso) =>
            onChange({ target: { value: iso, name }, currentTarget: { value: iso, name } } as unknown as React.ChangeEvent<HTMLInputElement>)
          }
        />
      )
    }
    return (
      <input
        type={type}
        className={cn(
          'flex h-10 w-full rounded-[10px] border border-transparent bg-gris-900/[0.045] px-3 py-2 text-sm transition-[background-color,box-shadow] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-gris-400 hover:bg-gris-900/[0.065] focus-visible:bg-superficie focus-visible:shadow-[0_0_0_1px_rgba(0,113,227,0.7),0_0_0_4px_rgba(0,113,227,0.18)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = 'Input'

export { Input }
