import { useEffect, useRef } from 'react'
import { Barra } from './Barra'
import { Pie } from './Pie'
import { PortadaCorrediza } from './PortadaCorrediza'
import { CotizaPorMedidas } from './CotizaPorMedidas'
import { DelPedidoALaEntrega } from './DelPedidoALaEntrega'
import { InventarioYRecortes } from './InventarioYRecortes'
import { CajaYCartera } from './CajaYCartera'
import { TuEquipo } from './TuEquipo'
import { Cierre, Preguntas } from './PreguntasYCierre'
import { encender3D } from './encender3D'
import './landing.css'
import './medidas.css'
import './secciones.css'

/** Página pública de vidriosystem.co. Quien ya tiene sesión no la ve: entra directo al Inicio. */
export function LandingPage() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => (ref.current ? encender3D(ref.current) : undefined), [])
  return (
    <div ref={ref} className="lp panel-apple bg-gris-100">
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
    </div>
  )
}
