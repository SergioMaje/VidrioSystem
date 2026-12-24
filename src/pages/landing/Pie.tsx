import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Marca } from '@/components/shared/FondoApple'
import { BotonDemostracion } from './BotonDemostracion'
import { SECCIONES } from './secciones'
import { urlCiudad } from './fotosCiudad'

/** Un vidrio esmerilado frente a la ciudad de noche: el nombre está recortado y por ahí se ve nítido. */
export function Pie() {
  const ref = useRef<HTMLElement>(null)
  // La foto se pide unas pantallas antes de llegar: al abrir la página solo le quitaría red al 3D.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const o = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      el.style.setProperty('--noche', `url(${urlCiudad(true)})`)
      o.disconnect()
    }, { rootMargin: '400% 0px' })
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return (
    <footer ref={ref} className="lp-pie dark">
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
