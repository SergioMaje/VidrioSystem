import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Los 6 dígitos de la app de autenticación, en casillas separadas. Por debajo es un solo
 * input (invisible, encima de las casillas): así funcionan pegar, el autocompletado de
 * códigos del celular y los lectores de pantalla. Al completar el sexto dígito llama
 * `onCompleto`.
 */
export function CodigoInput({
  value,
  onChange,
  onCompleto,
  id,
  disabled,
  error,
}: {
  value: string
  onChange: (v: string) => void
  onCompleto?: (v: string) => void
  id?: string
  disabled?: boolean
  error?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [enfocado, setEnfocado] = useState(false)

  useEffect(() => {
    if (!disabled) ref.current?.focus()
  }, [disabled])

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, '').slice(0, 6)
          onChange(v)
          if (v.length === 6) onCompleto?.(v)
        }}
        onFocus={() => setEnfocado(true)}
        onBlur={() => setEnfocado(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="Código de 6 dígitos"
        className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const actual = enfocado && !disabled && i === Math.min(value.length, 5)
          return (
            <div
              key={i}
              className={cn(
                'flex h-14 items-center justify-center rounded-md border bg-white font-mono text-2xl font-medium text-stone-900 transition-colors',
                i === 2 && 'mr-2',
                error ? 'border-red-300 bg-red-50/40' : actual ? 'border-stone-900 ring-1 ring-stone-900' : 'border-stone-300',
                disabled && 'opacity-60'
              )}
            >
              {value[i] ?? (actual ? <span className="h-6 w-px animate-pulse bg-stone-900" /> : null)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Cuánto le queda al código actual de la app (cambian cada 30 s, a la par en todo el mundo). */
export function VidaCodigo() {
  const [restante, setRestante] = useState(() => 30 - (Math.floor(Date.now() / 1000) % 30))
  useEffect(() => {
    const t = setInterval(() => setRestante(30 - (Math.floor(Date.now() / 1000) % 30)), 250)
    return () => clearInterval(t)
  }, [])
  const poco = restante <= 5
  return (
    <div className="flex items-center gap-3 text-xs text-stone-500">
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-stone-200">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 ease-linear', poco ? 'bg-amber-500' : 'bg-stone-800')}
          style={{ width: `${(restante / 30) * 100}%` }}
        />
      </div>
      <span className={cn('w-36 text-right tabular-nums', poco && 'text-amber-700')}>
        {poco ? 'Mejor espera el siguiente' : `El código cambia en ${restante} s`}
      </span>
    </div>
  )
}
