import { useEffect, useRef } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { apagarRecorrido, pausarRecorrido, seguirRecorrido, useRecorrido } from './guiarRecorrido'

/** Control del recorrido guiado: solo existe mientras corre o está en pausa. */
export function Recorrido() {
  const { estado, nombre } = useRecorrido()
  const boton = useRef<HTMLButtonElement>(null)
  const prendido = estado !== 'apagado'

  useEffect(() => apagarRecorrido, [])
  // Quien arranca con el teclado queda sobre el botón que lo detiene.
  useEffect(() => { if (prendido) boton.current?.focus({ preventScroll: true }) }, [prendido])

  if (!prendido) return null
  const anda = estado === 'andando'
  return (
    <div className="lp-guia" role="group" aria-label="Recorrido guiado">
      <button ref={boton} type="button" onClick={anda ? pausarRecorrido : seguirRecorrido}>
        {anda ? <Pause aria-hidden /> : <Play aria-hidden />}
        {anda ? 'Pausar' : 'Seguir'}
      </button>
      <span>{nombre}</span>
      <button type="button" className="lp-guia-cerrar" onClick={apagarRecorrido} aria-label="Terminar el recorrido"><X aria-hidden /></button>
    </div>
  )
}
