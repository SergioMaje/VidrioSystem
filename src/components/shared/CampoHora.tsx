import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { horaCorta, leerHora } from '@/lib/asistencia'
import { cn } from '@/lib/utils'

/**
 * Hora escrita a mano («712», «6:40 pm», «640p», «1840»): rápida de llenar en fila, como
 * en una hoja de cálculo, y las flechas ←/→ pasan de casilla. Al salir del
 * campo se normaliza a «7:12 a. m.» y avisa con `onCambio('HH:MM' | '')`. Si lo
 * escrito no es una hora, vuelve al valor anterior.
 */
export function CampoHora({
  valor,
  onCambio,
  etiqueta,
  placeholder = '—',
  className,
  disabled,
  tarde,
}: {
  /** HH:MM o HH:MM:SS; '' o null = vacío. */
  valor: string | null
  onCambio: (hhmm: string) => void
  etiqueta: string
  placeholder?: string
  className?: string
  disabled?: boolean
  /** Segunda jornada: una hora sola de la 1 a las 11 se lee de la tarde. */
  tarde?: boolean
}) {
  const [texto, setTexto] = useState(horaCorta(valor))
  const [invalido, setInvalido] = useState(false)

  useEffect(() => {
    setTexto(horaCorta(valor))
    setInvalido(false)
  }, [valor])

  const confirmar = () => {
    const hora = leerHora(texto, tarde)
    if (hora === null) {
      setInvalido(true)
      setTexto(horaCorta(valor))
      return
    }
    setInvalido(false)
    setTexto(horaCorta(hora))
    if (hora !== (valor ?? '').slice(0, 5)) onCambio(hora)
  }

  return (
    <Input
      aria-label={etiqueta}
      title={invalido ? 'Escribe la hora como 7:12 am o 6:40 pm' : etiqueta}
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={texto}
      disabled={disabled}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      className={cn('h-9 w-[6.75rem] text-center tabular-nums', invalido && 'ring-1 ring-apple-rojo', className)}
    />
  )
}
