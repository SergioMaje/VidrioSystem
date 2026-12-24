import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { Barra } from './Barra'
import { Pie } from './Pie'
import { PortadaCorrediza } from './PortadaCorrediza'
import { CotizaPorMedidas } from './CotizaPorMedidas'
import { DelPedidoALaEntrega } from './DelPedidoALaEntrega'
import { InventarioYRecortes } from './InventarioYRecortes'
import { CajaYCartera } from './CajaYCartera'
import { TuEquipo } from './TuEquipo'
import { Cierre, Preguntas } from './PreguntasYCierre'
import { Recorrido } from './Recorrido'
import { encender3D, puede3D } from './encender3D'
import './landing.css'
import './medidas.css'
import './secciones.css'

/** Página pública de vidriosystem.co. Quien ya tiene sesión no la ve: entra directo al Inicio. */
export function LandingPage() {
  // Se sabe antes de pintar: si va a haber 3D, los dibujos en CSS no alcanzan a verse.
  const [con3D, setCon3D] = useState(puede3D)
  const [intenta] = useState(con3D)
  useEffect(() => (intenta ? encender3D(() => setCon3D(false)) : undefined), [intenta])
  return (
    <div className={cn('lp panel-apple bg-gris-100', con3D && 'lp-con3d')}>
      <Barra />
      <main>
        <PortadaCorrediza />
        <CotizaPorMedidas />
        <DelPedidoALaEntrega />
        <InventarioYRecortes />
        <CajaYCartera />
        <TuEquipo />
        <Preguntas />
        <Cierre />
      </main>
      <Pie />
      <Recorrido />
    </div>
  )
}
