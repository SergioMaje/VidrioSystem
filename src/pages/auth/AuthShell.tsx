import type { ReactNode } from 'react'
import { Layers } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Marco de las pantallas sin sesión o previas a la app: logo y una tarjeta centrada. */
export function AuthShell({
  titulo,
  descripcion,
  children,
}: {
  titulo: string
  descripcion?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-8 w-8 text-primary" />
            <span className="text-2xl font-bold">VidrioSystem</span>
          </div>
          <p className="text-sm text-muted-foreground">Sistema de gestión para vidriería</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{titulo}</CardTitle>
            {descripcion && <CardDescription>{descripcion}</CardDescription>}
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </div>
  )
}
