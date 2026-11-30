import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, DollarSign } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useCajaActual } from '@/hooks/useCajaSesiones'
import { usePestanaUrl } from '@/hooks/usePestanaUrl'
import { CarteraPage } from '@/pages/cartera/CarteraPage'
import { cajaVencida } from '@/lib/caja'
import { formatCOP, formatFecha } from '@/lib/utils'
import { AbrirCajaCard } from './AbrirCajaCard'
import { CerrarCajaDialog } from './CerrarCajaDialog'
import { MovimientosTab } from './MovimientosTab'
import { ResumenVentasSesion } from './ResumenVentasSesion'
import { VenderTab } from './VenderTab'

const TABS = ['vender', 'movimientos', 'turno', 'cartera'] as const

/**
 * Sin turno utilizable solo queda abrir o cerrar la caja, pero la cartera no
 * depende del turno: se ofrece en una segunda pestaña.
 */
function ConCartera({ pestana, cambiarPestana, children }: {
  pestana: string
  cambiarPestana: (t: string) => void
  children: React.ReactNode
}) {
  return (
    <Tabs value={pestana === 'cartera' ? 'cartera' : 'vender'} onValueChange={cambiarPestana}>
      <TabsList data-pestanas-flechas>
        <TabsTrigger value="vender">Caja</TabsTrigger>
        <TabsTrigger value="cartera">Cartera</TabsTrigger>
      </TabsList>
      <TabsContent value="vender" className="mt-4">{children}</TabsContent>
      <TabsContent value="cartera" className="mt-4"><CarteraPage /></TabsContent>
    </Tabs>
  )
}

export function CajaPage() {
  const { data: sesion, isLoading: cargandoSesion } = useCajaActual()
  const [cerrarOpen, setCerrarOpen] = useState(false)
  // La pestaña va en la URL: al volver de una cotización se abre la misma.
  const [tab, cambiarTab] = usePestanaUrl(TABS)

  if (cargandoSesion) return <LoadingSpinner className="py-20" />

  // Sin turno abierto no hay nada que vender ni que arquear: abrir caja es el
  // primer paso obligatorio, así que es lo único que se muestra.
  if (!sesion) {
    return (
      <ConCartera pestana={tab} cambiarPestana={cambiarTab}>
        <div className="space-y-4">
          <h2 className="text-xl font-bold">Caja</h2>
          <AbrirCajaCard />
        </div>
      </ConCartera>
    )
  }

  const cerrarDialog = (
    <CerrarCajaDialog
      sessionId={sesion.id}
      openingAmount={sesion.opening_amount}
      open={cerrarOpen}
      onOpenChange={setCerrarOpen}
    />
  )

  // Turno de un día anterior: la base ya no acepta ventas, cobros ni gastos en
  // él, así que lo único que se ofrece es arquearlo y cerrarlo.
  if (cajaVencida(sesion.opened_at)) {
    return (
      <ConCartera pestana={tab} cambiarPestana={cambiarTab}>
        <div className="space-y-4">
          <h2 className="text-xl font-bold">Caja</h2>
          <Card className="border-amber-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base text-amber-800">
                <AlertTriangle className="h-4 w-4" />
                La caja está abierta desde el {formatFecha(sesion.opened_at)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                La caja debe cerrarse cada día. Haz el arqueo y ciérrala para abrir la de hoy y seguir vendiendo.
              </p>
              <ResumenVentasSesion sessionId={sesion.id} openingAmount={sesion.opening_amount} />
              <Button onClick={() => setCerrarOpen(true)}>
                <DollarSign className="mr-2 h-4 w-4" />
                Cerrar caja
              </Button>
            </CardContent>
          </Card>
          {cerrarDialog}
        </div>
      </ConCartera>
    )
  }

  return (
    <div className="space-y-4">
      {/* El estado del turno y su cierre viven fuera de las pestañas: deben
          estar a la vista tanto vendiendo como revisando. */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Caja</h2>
          <p className="text-sm text-muted-foreground">Fondo inicial: {formatCOP(sesion.opening_amount)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">Abierta</Badge>
          <Button variant="outline" onClick={() => setCerrarOpen(true)}>
            <DollarSign className="mr-2 h-4 w-4" />
            Cerrar caja
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={cambiarTab}>
        <TabsList data-pestanas-flechas>
          <TabsTrigger value="vender">Vender</TabsTrigger>
          <TabsTrigger value="movimientos">Movimientos</TabsTrigger>
          <TabsTrigger value="turno">Turno</TabsTrigger>
          <TabsTrigger value="cartera">Cartera</TabsTrigger>
        </TabsList>

        <TabsContent value="vender" className="mt-4">
          <VenderTab />
        </TabsContent>

        <TabsContent value="movimientos" className="mt-4">
          <MovimientosTab sesion={sesion} />
        </TabsContent>

        <TabsContent value="turno" className="mt-4 space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Ventas del turno</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <ResumenVentasSesion sessionId={sesion.id} openingAmount={sesion.opening_amount} />
              <p className="text-xs text-muted-foreground">
                Aquí entra todo lo cobrado en este turno: las ventas de mostrador de la pestaña{' '}
                <span className="font-medium">Vender</span> y los anticipos y abonos que se registran
                desde el detalle de cada <Link to="/cotizaciones" className="underline">cotización</Link>.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cartera" className="mt-4">
          <CarteraPage />
        </TabsContent>
      </Tabs>

      {cerrarDialog}
    </div>
  )
}
