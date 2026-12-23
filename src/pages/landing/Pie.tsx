import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Marca } from '@/components/shared/FondoApple'
import { BotonDemostracion } from './BotonDemostracion'
import { SECCIONES } from './secciones'
import noche from './tres/img/ciudad-noche.webp'

/** Un vidrio esmerilado frente a la ciudad de noche: el nombre está recortado y por ahí se ve nítido. */
export function Pie() {
  return (
    <footer className="lp-pie dark" style={{ '--noche': `url(${noche})` } as CSSProperties}>
      <div className="lp-pie-arriba">
        <div className="lp-pie-marca">
          <Marca />
          <p>Cotizaciones, producción, inventario y caja para vidrierías.</p>
          <BotonDemostracion variant="default" />
        </div>
        <nav aria-label="Pie de página">
          {SECCIONES.map(({ id, texto }) => <a key={id} href={`#${id}`}>{texto}</a>)}
          <Link to="/login">Iniciar sesión</Link>
        </nav>
      </div>
      <p className="lp-pie-nombre" aria-hidden>VidrioSystem</p>
      <p className="lp-pie-legal">© {new Date().getFullYear()} VidrioSystem</p>
    </footer>
  )
}
