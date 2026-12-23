import { Link } from 'react-router-dom'
import { Marca } from '@/components/shared/FondoApple'
import { Button } from '@/components/ui/button'
import { PortadaCorrediza } from './PortadaCorrediza'
import { CotizaPorMedidas } from './CotizaPorMedidas'
import { DelPedidoALaEntrega } from './DelPedidoALaEntrega'
import { InventarioYRecortes } from './InventarioYRecortes'
import { CajaYCartera } from './CajaYCartera'
import { TuEquipo } from './TuEquipo'
import { Cierre, Preguntas } from './PreguntasYCierre'
import './landing.css'
import './medidas.css'
import './secciones.css'

/** Página pública de vidriosystem.co. Quien ya tiene sesión no la ve: entra directo al Inicio. */
export function LandingPage() {
  return (
    <div className="lp panel-apple bg-gris-100">
      <header className="lp-barra">
        <Marca />
        <Button asChild variant="ghost">
          <Link to="/login">Iniciar sesión</Link>
        </Button>
      </header>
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
      <footer className="lp-pie">© {new Date().getFullYear()} VidrioSystem</footer>
    </div>
  )
}
