import { Button, type ButtonProps } from '@/components/ui/button'
import { enlaceWhatsApp } from './contacto'

export function BotonDemostracion({ variant }: Pick<ButtonProps, 'variant'>) {
  const enlace = enlaceWhatsApp('Hola, quiero una demostración de VidrioSystem para mi vidriería.')
  if (!enlace) return null
  return (
    <Button asChild size="lg" variant={variant}>
      <a href={enlace} target="_blank" rel="noreferrer">Pedir una demostración</a>
    </Button>
  )
}
