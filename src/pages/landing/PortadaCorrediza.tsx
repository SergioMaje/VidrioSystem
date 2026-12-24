import { useCallback, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BotonDemostracion } from './BotonDemostracion'
import { Corrediza } from './Corrediza'
import { seguirRecorrido } from './guiarRecorrido'
import { reflejarEnBarra } from './reflejoBarra'
import { registrarTarima } from './tres/puente'
import { menosMovimiento, suavizar, tramo, useAvanceScroll } from './useAvanceScroll'

/** Hasta aquí del recorrido la ventana ya quedó abierta; el resto es para mirar. */
const ABIERTA = 0.55

/**
 * Portada: una ventana corrediza de dos hojas. La fija lleva el título, como un vinilo sobre el
 * vidrio; al bajar, la otra suelta el seguro y corre por el riel detrás de ella, y deja ver el sistema.
 */
export function PortadaCorrediza() {
  const ref = useRef<HTMLElement>(null)

  useAvanceScroll(
    ref,
    useCallback((el: HTMLElement, p: number) => {
      el.style.setProperty('--seguro', String(tramo(p, 0, 0.1)))
      const abre = suavizar(tramo(p, 0.06, ABIERTA))
      el.style.setProperty('--abre', String(abre))
      reflejarEnBarra(abre)
    }, []),
    180,
  )
  useEffect(() => (ref.current ? registrarTarima(ref.current, 'portada') : undefined), [])

  /** La manija también sirve: lleva el scroll hasta donde la ventana queda abierta (o cerrada). */
  const moverHoja = () => {
    const el = ref.current
    if (!el) return
    const inicio = el.getBoundingClientRect().top + window.scrollY
    const recorrido = el.offsetHeight - window.innerHeight * 2
    const abierta = window.scrollY - inicio > recorrido * (ABIERTA / 2)
    window.scrollTo({ top: inicio + (abierta ? 0 : recorrido * ABIERTA), behavior: menosMovimiento() ? 'auto' : 'smooth' })
  }

  return (
    <section ref={ref} className="lp-portada" data-cola="1" aria-labelledby="lp-titulo">
      <Corrediza alTocarManija={moverHoja}>
        <h1 id="lp-titulo" className="lp-titulo">Tu vidriería, clara de principio a fin</h1>
        <p className="lp-bajada">
          Cotiza por medidas, manda el pedido al taller y cierra la caja del día en un solo lugar.
        </p>
        <div className="lp-botones">
          <Button asChild size="lg">
            <a href="#como-funciona">Ver cómo funciona</a>
          </Button>
          <BotonDemostracion variant="outline" />
          {/* Quien pide menos movimiento no lo ve: es puro movimiento. */}
          <Button type="button" size="lg" variant="outline" className="motion-reduce:hidden" onClick={seguirRecorrido}>
            <Play aria-hidden />Ver recorrido
          </Button>
          <Button asChild size="lg" variant="outline" className="lp-ya-en-barra">
            <Link to="/login">Iniciar sesión</Link>
          </Button>
        </div>
      </Corrediza>
    </section>
  )
}
