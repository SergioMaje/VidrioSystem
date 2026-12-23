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
      <div className="lp-pie-legal">
        <p>© {new Date().getFullYear()} VidrioSystem</p>
        <p>
          Fotos de la ciudad, recortadas y ajustadas: <a href="https://commons.wikimedia.org/wiki/File:Downtown_Manhattan_panorama_(4694432882).jpg">Tony Hisgett</a> y{' '}
          <a href="https://commons.wikimedia.org/wiki/File:New_York_City_Panorama_Sunset.jpg">Darren Johnson</a>,{' '}
          <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>
        </p>
      </div>
    </footer>
  )
}
