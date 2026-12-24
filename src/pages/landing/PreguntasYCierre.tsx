import { useCallback, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BotonDemostracion } from './BotonDemostracion'
import { Corrediza } from './Corrediza'
import { reflejarEnBarra } from './reflejoBarra'
import { registrarTarima } from './tres/puente'
import { poner, suavizar, tramo, useAvanceScroll } from './useAvanceScroll'

const PREGUNTAS = [
  {
    p: '¿Puedo usarlo desde el celular?',
    r: 'Sí. Se abre en el navegador del celular, la tableta o el computador, sin instalar nada. Necesitas conexión a internet.',
  },
  {
    p: '¿Tengo que escribir todos mis materiales a mano?',
    r: 'No. Puedes cargar los productos de tus proveedores y el inventario desde un archivo de Excel.',
  },
  {
    p: '¿Otra vidriería puede ver mis datos?',
    r: 'No. Cada vidriería entra solo a su información, y dentro de la tuya cada persona ve lo que le permite su rol.',
  },
  {
    p: '¿Hace facturación electrónica?',
    r: 'Todavía no. Hoy genera cotizaciones, recibos de pago y cuentas de cobro.',
  },
  {
    p: '¿Puedo poner mis propios datos en los documentos?',
    r: 'Sí. Las cotizaciones y los recibos salen con el nombre y los datos de tu vidriería, tus condiciones y el IVA como lo manejes.',
  },
]

export function Preguntas() {
  return (
    <section id="preguntas" className="lp-preguntas-hoja" aria-labelledby="lp-preguntas">
      <div className="lp-preguntas">
      <div className="lp-preguntas-lado">
        <h2 id="lp-preguntas" className="lp-paso-titulo">Preguntas frecuentes</h2>
        <p>Lo que conviene saber antes de empezar.</p>
        <BotonDemostracion variant="default" />
      </div>
      <div className="lp-placas">
        {PREGUNTAS.map(({ p, r }, i) => (
          <details key={p} name="preguntas" className="lp-placa" open={i === 0}>
            <summary>{p}<ChevronDown aria-hidden /></summary>
            <p>{r}</p>
          </details>
        ))}
      </div>
      </div>
    </section>
  )
}

/** La misma ventana de la portada, que ahora se cierra. */
export function Cierre() {
  const ref = useRef<HTMLElement>(null)
  useAvanceScroll(
    ref,
    useCallback((el: HTMLElement, p: number) => {
      const abre = 1 - suavizar(tramo(p, 0.05, 0.75))
      poner(el, '--abre', abre)
      // En cero todavía no se ha llegado aquí: la barra le pertenece a la portada.
      if (p > 0) reflejarEnBarra(abre, suavizar(tramo(p, 0.04, 0.8)))
      poner(el, '--seguro', 1 - tramo(p, 0.75, 0.85))
    }, []),
    260,
  )
  useEffect(() => (ref.current ? registrarTarima(ref.current, 'cierre') : undefined), [])
  return (
    <section ref={ref} className="lp-portada lp-cierre" aria-labelledby="lp-cierre">
      <Corrediza>
        <h2 id="lp-cierre" className="lp-titulo">Cierra el día con todo en orden</h2>
        <p className="lp-bajada">Lo cotizado, lo que está en el taller y lo que falta por cobrar, siempre a la vista.</p>
        <div className="lp-botones">
          <BotonDemostracion variant="default" />
          <Button asChild size="lg">
            <Link to="/login">Iniciar sesión</Link>
          </Button>
        </div>
      </Corrediza>
    </section>
  )
}
