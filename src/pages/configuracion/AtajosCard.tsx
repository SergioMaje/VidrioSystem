import { Keyboard } from 'lucide-react'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/shared/Kbd'
import { abrirAyudaAtajos } from '@/hooks/useAtajosGlobales'
import { ES_MAC } from '@/hooks/useAtajoConfirmar'
import { teclasDeCombo, useAtajos } from '@/lib/atajos'

/** Dónde encontrar los atajos de teclado (también se abren con «?» o desde el menú de la cuenta). */
export function AtajosCard() {
  const { ayuda } = useAtajos()
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <Keyboard className="h-4 w-4 text-muted-foreground" />
            Atajos de teclado
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Para moverse y confirmar sin el mouse, en Windows, Mac{ES_MAC ? '' : ' (con ⌘ y ⌥)'} o una tablet con teclado.
            Puedes cambiarlos a tu gusto y restablecerlos. También se abren con{' '}
            {teclasDeCombo(ayuda).map((t, i) => <Kbd key={i} className="mr-0.5 opacity-100">{t}</Kbd>)} desde cualquier pantalla.
          </p>
        </div>
        <Button variant="outline" size="sm" className="w-full shrink-0 sm:w-auto" onClick={abrirAyudaAtajos}>
          Ver y cambiar atajos
        </Button>
      </CardHeader>
    </Card>
  )
}
