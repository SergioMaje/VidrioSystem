import { Button, type ButtonProps } from '@/components/ui/button'

/**
 * A dónde llega «Pedir una demostración»: 'https://wa.me/57…' o 'mailto:…'.
 * Mientras esté vacío, el botón no aparece en ninguna parte.
 */
const CONTACTO = ''

export function BotonDemostracion({ variant }: Pick<ButtonProps, 'variant'>) {
  if (!CONTACTO) return null
  return (
    <Button asChild size="lg" variant={variant}>
      <a href={CONTACTO}>Pedir una demostración</a>
    </Button>
  )
}
