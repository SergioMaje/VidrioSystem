import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { menosMovimiento, useAvanceScroll } from './useAvanceScroll'

export interface Paso {
  titulo: string
  texto: string
  extra?: ReactNode
}

type Pintar = (el: HTMLElement, avance: number) => void

/** Cuánto tarda la escena en alcanzar al scroll (ms): cada golpe de rueda se mueve sin saltos. */
const INERCIA = 260

interface EscenaProps {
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
export function Escena({ id, clase, pasos, inicio, quietos, pintar, children }: EscenaProps) {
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
          <PasoQuieto key={p.titulo} paso={p} i={i} avance={quietos[i]} pintar={conPaso}>{children}</PasoQuieto>
        ))}
      </section>
    )
  }
  return <Animada id={id} clase={clase} pasos={pasos} pintar={conPaso}>{children}</Animada>
}

function Animada({ id, clase, pasos, pintar, children }: Pick<EscenaProps, 'id' | 'clase' | 'pasos' | 'pintar' | 'children'>) {
  const ref = useRef<HTMLElement>(null)
  useAvanceScroll(ref, pintar, INERCIA)
  return (
    <section ref={ref} id={id} className={cn('lp-recorrido', clase)}>
      <div className="lp-escena">
        <div className="lp-pasos">{pasos.map((p, i) => <Texto key={p.titulo} paso={p} i={i} />)}</div>
        <Tarima>{children}</Tarima>
      </div>
    </section>
  )
}

function PasoQuieto({ paso, i, avance, pintar, children }: { paso: Paso; i: number; avance: number; pintar: Pintar; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ref.current) pintar(ref.current, avance) }, [avance, pintar])
  return (
    <div ref={ref} className="lp-escena lp-quieta">
      <div className="lp-pasos"><Texto paso={paso} i={i} /></div>
      <Tarima>{children}</Tarima>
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
