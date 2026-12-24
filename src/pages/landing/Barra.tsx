import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Marca } from '@/components/shared/FondoApple'
import { HojaDelRiel } from './HojaDelRiel'
import { SECCIONES } from './secciones'

/** Cuál sección ocupa el centro de la pantalla. Se montan unas sobre otras: manda la última. */
function useSeccionActual() {
  const [actual, setActual] = useState('')
  useEffect(() => {
    const visibles = new Set<string>()
    const o = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => (e.isIntersecting ? visibles.add(e.target.id) : visibles.delete(e.target.id)))
      setActual(SECCIONES.filter((s) => visibles.has(s.id)).pop()?.id ?? '')
    }, { rootMargin: '-50% 0px -50% 0px' })
    SECCIONES.forEach(({ id }) => { const el = document.getElementById(id); if (el) o.observe(el) })
    const cierre = document.querySelector('.lp-cierre')
    if (cierre) o.observe(cierre)
    return () => o.disconnect()
  }, [])
  return actual
}

export function Barra() {
  const actual = useSeccionActual()
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const boton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); boton.current?.focus() } }
    const fuera = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false) }
    window.addEventListener('keydown', tecla)
    window.addEventListener('pointerdown', fuera)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('pointerdown', fuera)
    }
  }, [abierto])

  return (
    <header ref={ref} className="lp-barra" data-riel={actual ? 'si' : undefined} data-abierto={abierto || undefined}>
      <span className="lp-reflejo" aria-hidden><i className="lp-cielo" /><i className="lp-brillo" /></span>
      <Marca />
      <nav id="lp-menu" className="lp-menu" aria-label="Secciones">
        {SECCIONES.map(({ id, texto }, i) => (
          <a key={id} href={`#${id}`} style={{ '--i': i } as CSSProperties} aria-current={actual === id ? 'true' : undefined} onClick={() => setAbierto(false)}>{texto}</a>
        ))}
        <HojaDelRiel actual={actual} />
      </nav>
      <div className="lp-barra-fin">
        <Link to="/login" className="lp-entrar">Iniciar sesión</Link>
        <button
          ref={boton} type="button" className="lp-abrir" aria-expanded={abierto} aria-controls="lp-menu"
          aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setAbierto((a) => !a)}
        >
          <span /><span />
        </button>
      </div>
    </header>
  )
}
