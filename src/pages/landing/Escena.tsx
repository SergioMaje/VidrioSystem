import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { menosMovimiento, useAvanceScroll } from './useAvanceScroll'
import { registrarTarima, type NombreEscena } from './tres/puente'

export interface Paso {
  titulo: string
  texto: string
  extra?: ReactNode
}

type Pintar = (el: HTMLElement, avance: number) => void

/** Cuánto tarda la escena en alcanzar al scroll (ms): cada golpe de rueda se mueve sin saltos. */
const INERCIA = 260

interface EscenaProps {
  /** Cuál escena de `tres/` se dibuja aquí cuando carga el 3D. */
  nombre: NombreEscena
  id?: string
  /** Clase de la sección; define su alto, que es el recorrido de la animación. */
  clase: string
  pasos: Paso[]
  /** En qué punto del recorrido empieza cada texto. */
  inicio: number[]
  /** Un momento representativo de cada paso, para quien pide menos movimiento. */
  quietos: number[]
  /** Mueve la escena: escribe variables CSS en el elemento según el avance. */
  pintar: Pintar
  children: ReactNode
}

const seguirPreferencia = (avisar: () => void) => {
  const consulta = window.matchMedia('(prefers-reduced-motion: reduce)')
  consulta.addEventListener('change', avisar)
  return () => consulta.removeEventListener('change', avisar)
}

/** Textos a un lado y una escena en 3D al otro, contados con el scroll. Con menos movimiento, en pasos quietos. */
export function Escena({ nombre, id, clase, pasos, inicio, quietos, pintar, children }: EscenaProps) {
  const quieta = useSyncExternalStore(seguirPreferencia, menosMovimiento)
  const conPaso = useCallback<Pintar>((el, p) => {
    let paso = 0
    inicio.forEach((desde, i) => { if (p >= desde) paso = i })
    el.dataset.paso = String(paso)
    pintar(el, p)
  }, [inicio, pintar])

  if (quieta) {
    return (
      <section id={id}>
        {pasos.map((p, i) => (
          <PasoQuieto key={p.titulo} nombre={nombre} paso={p} i={i} avance={quietos[i]} pintar={conPaso}>{children}</PasoQuieto>
        ))}
      </section>
    )
  }
  return <Animada nombre={nombre} id={id} clase={clase} pasos={pasos} pintar={conPaso}>{children}</Animada>
}

function Animada({ nombre, id, clase, pasos, pintar, children }: Pick<EscenaProps, 'nombre' | 'id' | 'clase' | 'pasos' | 'pintar' | 'children'>) {
  const ref = useRef<HTMLElement>(null)
  useAvanceScroll(ref, pintar, INERCIA)
  useEffect(() => (ref.current ? registrarTarima(ref.current, nombre) : undefined), [nombre])
  return (
    <section ref={ref} id={id} className={cn('lp-recorrido', clase)} data-cola="1">
      <div className="lp-cuadro">
        <canvas className="lp-lienzo" aria-hidden />
        <div className="lp-escena">
          <div className="lp-pasos">{pasos.map((p, i) => <Texto key={p.titulo} paso={p} i={i} />)}</div>
          <Tarima>{children}</Tarima>
        </div>
      </div>
    </section>
  )
}

function PasoQuieto({ nombre, paso, i, avance, pintar, children }: { nombre: NombreEscena; paso: Paso; i: number; avance: number; pintar: Pintar; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ref.current) pintar(ref.current, avance) }, [avance, pintar])
  useEffect(() => (ref.current ? registrarTarima(ref.current, nombre, avance) : undefined), [nombre, avance])
  return (
    <div ref={ref} className="lp-cuadro lp-quieta">
      <canvas className="lp-lienzo" aria-hidden />
      <div className="lp-escena">
        <div className="lp-pasos"><Texto paso={paso} i={i} /></div>
        <Tarima>{children}</Tarima>
      </div>
    </div>
  )
}

function Texto({ paso, i }: { paso: Paso; i: number }) {
  const Titulo = i === 0 ? 'h2' : 'h3'
  return (
    <div className={cn('lp-paso', !!paso.extra && 'lp-paso-lista')} data-i={i}>
      <Titulo className="lp-paso-titulo">{paso.titulo}</Titulo>
      <p className="lp-paso-texto">{paso.texto}</p>
      {paso.extra}
    </div>
  )
}

/** El dibujo es un apoyo: lo que cuenta ya está en los textos. */
function Tarima({ children }: { children: ReactNode }) {
  return (
    <div className="lp-tarima" aria-hidden>
      <div className="lp-mundo">{children}</div>
    </div>
  )
}
