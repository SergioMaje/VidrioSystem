import { DirectionalLight, LinearToneMapping, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Texture, Vector3, WebGLRenderer, type Mesh, type Object3D } from 'three'
import { CLARO, crearKit, MATE, OSCURO, type Kit, type Paleta } from './materiales'
import { escucharMedidas, escucharTarimas, type NombreEscena, type Tarima } from './puente'

/** Medidas en píxeles de la pantalla: todo el lienzo y el recuadro donde va el objeto. */
export interface Encuadre {
  w: number
  h: number
  marco: { x: number; y: number; w: number; h: number }
  raiz: HTMLElement
}

export interface Escena3D {
  escena: Scene
  camara: PerspectiveCamera
  encuadrar(e: Encuadre): void
  /** `raton` va de -1 a 1 en cada eje. */
  mover(avance: number, raton: { x: number; y: number }): void
  exposicion?: number
  /** Animación de llegada: se llama en cada cuadro y devuelve si todavía hay algo que mover. */
  llegar?(ahora: number, sinAnimar: boolean): boolean
}

export type Constructor = (kit: Kit, paleta: Paleta, ambiente: ReturnType<Kit['ambiente']>) => Escena3D | Promise<Escena3D>

/**
 * Encuadra un objeto de `alcance` metros en el recuadro de la página y deja que la escena siga
 * por todo el lienzo: el objeto queda al lado del texto y el piso y la pared llegan a los bordes.
 */
export function encuadrarEnMarco(camara: PerspectiveCamera, e: Encuadre, distancia: number, alcance: number) {
  const { marco: m } = e
  const vertical = alcance * Math.max(1, m.h / m.w)
  camara.fov = (2 * Math.atan(vertical / 2 / distancia) * 180) / Math.PI
  camara.aspect = m.w / m.h
  camara.setViewOffset(m.w, m.h, -m.x, -m.y, e.w, e.h)
}

/** El texto va arriba y el objeto abajo, como en el celular. */
export const enVertical = ({ marco, w }: Encuadre) => marco.x < w * 0.25

interface Puesta {
  tarima: Tarima
  lienzo: HTMLCanvasElement
  pincel: CanvasRenderingContext2D
  visible: boolean
  sucia: boolean
}

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const ocioso = () => new Promise<void>((r) => (window.requestIdleCallback ? window.requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 30)))

/** Muestras que se suman al quedar quieta la página: como una foto con larga exposición. */
const MUESTRAS = 16
/** Punto `i` de un disco lleno parejo (espiral de Vogel), de radio 1. */
const enDisco = (i: number, n: number) => {
  const r = Math.sqrt((i + 0.5) / n)
  return [Math.cos(i * 2.39996) * r, Math.sin(i * 2.39996) * r]
}

const RATON_FINO = '(hover: hover) and (pointer: fine)'
const QUIETO = '(prefers-reduced-motion: reduce)'

/**
 * Un solo contexto de WebGL para toda la página. Cada escena se dibuja en él y se copia al lienzo
 * de su sección, y solo cuando algo cambió: con la página quieta la gráfica no trabaja.
 */
export function arrancar(constructores: Record<NombreEscena, Constructor>): () => void {
  const render = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false })
  render.outputColorSpace = SRGBColorSpace
  render.shadowMap.enabled = true
  render.shadowMap.type = PCFShadowMap
  render.transmissionResolutionScale = 0.5

  const kit = crearKit(render)
  const ambientes = new Map<boolean, ReturnType<Kit['ambiente']>>()
  const escenas = new Map<string, Escena3D | 'armando'>()
  const puestas = new Map<Tarima, Puesta>()
  const observadas = new Map<Element, Puesta>()
  const quieto = window.matchMedia(QUIETO)
  const conRaton = window.matchMedia(RATON_FINO).matches
  const raton = { x: 0, y: 0 }
  const metaRaton = { x: 0, y: 0 }
  let vivo = true
  let cuadro = 0
  let oscuro = document.documentElement.classList.contains('dark')

  // Calidad: en movimiento baja sola si el equipo no alcanza; al quedar quieta se repasa completa.
  const tope = Math.min(window.devicePixelRatio || 1, window.innerWidth < 900 ? 1.75 : 1.5)
  // En movimiento, hasta 1,7 millones de píxeles por cuadro: lo que una gráfica integrada sostiene.
  let escala = Math.min(tope, Math.sqrt(1.7e6 / (window.innerWidth * window.innerHeight)))
  let lentos = 0
  /** Qué muestra sigue; -1 mientras algo se mueve. */
  let muestra = -1
  let repaso = 0
  let antes = 0

  let ultimoAvance = 0
  /** Espera un momento libre; si el visitante está bajando, espera a que pare, salvo que esa escena ya se vea. */
  const rato = async (n: NombreEscena) => {
    const urgente = () => [...puestas.values()].some((p) => p.visible && p.tarima.nombre === n && !tapada(p.tarima.raiz))
    while (vivo && performance.now() - ultimoAvance < 350 && !urgente()) await pausa(120)
    await ocioso()
  }

  const clave = (n: NombreEscena) => `${n}-${oscuro}`

  /**
   * Sube las texturas de a una y dibuja la escena entera en una esquina que nadie ve. Así el
   * trabajo pesado se reparte antes de llegar a ella y no se siente un tirón al bajar.
   */
  const calentar = async (e: Escena3D, n: NombreEscena) => {
    const texturas = new Set<Texture>()
    const ocultos: Object3D[] = []
    const enteros: Object3D[] = []
    const puesta = [...puestas.values()].find((p) => p.tarima.nombre === n)
    if (puesta) {
      e.encuadrar(medir(puesta))
      e.mover(puesta.tarima.avance, raton)
      e.camara.updateProjectionMatrix()
    }
    e.escena.traverse((o) => {
      for (const m of [(o as Mesh).material ?? []].flat()) {
        for (const v of Object.values(m)) if (v instanceof Texture && !v.isRenderTargetTexture) texturas.add(v)
      }
    })
    await render.compileAsync(e.escena, e.camara)
    for (const t of texturas) {
      if (t.image) render.initTexture(t)
      await rato(n)
      if (!vivo) return
    }
    e.escena.traverse((o) => {
      if (!o.visible) { ocultos.push(o); o.visible = true }
      if (o.frustumCulled) { enteros.push(o); o.frustumCulled = false }
    })
    render.setViewport(0, 0, 64, 36)
    render.render(e.escena, e.camara)
    render.setViewport(0, 0, render.domElement.width, render.domElement.height)
    ocultos.forEach((o) => { o.visible = false })
    enteros.forEach((o) => { o.frustumCulled = true })
    await rato(n)
  }

  const armar = async (n: NombreEscena) => {
    const k = clave(n)
    if (escenas.has(k)) return
    escenas.set(k, 'armando')
    try {
      if (!ambientes.has(oscuro)) ambientes.set(oscuro, kit.ambiente(oscuro))
      const e = await constructores[n](kit, oscuro ? OSCURO : CLARO, ambientes.get(oscuro)!)
      if (!vivo) return
      e.escena.traverse((o) => {
        const m = (o as Mesh).material
        if (m instanceof MeshStandardMaterial && m.name === MATE) m.envMap = e.escena.environment
      })
      // Compila los sombreadores antes de mostrarla, para que el primer cuadro no se trabe.
      render.toneMapping = oscuro ? LinearToneMapping : NeutralToneMapping
      await calentar(e, n)
      if (!vivo) return
      escenas.set(k, e)
      ensuciar(n)
    } catch (error) {
      // Sin 3D la sección sigue con su dibujo en CSS.
      console.warn(`La escena «${n}» no se pudo armar en 3D`, error)
      puestas.forEach((p) => { if (p.tarima.nombre === n) p.tarima.raiz.dataset.sinTres = 'si' })
    }
  }

  const ensuciar = (n?: NombreEscena) => {
    puestas.forEach((p) => { if (!n || p.tarima.nombre === n) p.sucia = true })
    pedir()
  }
  const pedir = () => { if (!cuadro && vivo) cuadro = requestAnimationFrame(pintar) }

  /** La sección siguiente ya la cubrió por completo: no hay para qué dibujarla. */
  const tapada = (raiz: HTMLElement) => !!raiz.dataset.cola && raiz.getBoundingClientRect().bottom <= window.innerHeight + 1

  const medir = ({ lienzo, tarima: { raiz } }: Puesta): Encuadre => {
    const caja = lienzo.getBoundingClientRect()
    const m = raiz.querySelector('.lp-tarima')?.getBoundingClientRect()
    const w = lienzo.clientWidth
    const h = lienzo.clientHeight
    return { w, h, raiz, marco: m ? { x: m.left - caja.left, y: m.top - caja.top, w: m.width, h: m.height } : { x: 0, y: 0, w, h } }
  }

  const lado = new Vector3()
  const alto = new Vector3()
  const fijo = new Vector3()
  /**
   * Corre un poco la cámara (menos de un píxel) y el sol (por su disco). El promedio de las muestras
   * da bordes limpios y sombras que nacen firmes donde algo se apoya y se abren al alejarse. Una de
   * cada cinco viene de otra parte del cielo: eso oscurece los rincones. Devuelve cómo dejar el sol.
   */
  const correr = (e: Escena3D, i: number, pw: number, ph: number) => {
    const [a, b] = enDisco((i * 7) % MUESTRAS, MUESTRAS)
    const m = e.camara.projectionMatrix
    m.elements[8] += (a * 1.1) / pw
    m.elements[9] += (b * 1.1) / ph
    e.camara.projectionMatrixInverse.copy(m).invert()
    const luz = e.escena.children.find((o): o is DirectionalLight => o instanceof DirectionalLight && o.castShadow)
    if (!luz) return () => {}
    fijo.copy(luz.position)
    alto.copy(luz.position).sub(luz.target.position)
    const radio = alto.length() * (i % 5 === 4 ? 0.7 : 0.05)
    alto.normalize()
    lado.set(0, 1, 0).cross(alto).normalize()
    alto.cross(lado)
    const [x, y] = enDisco(i, MUESTRAS)
    luz.position.addScaledVector(lado, x * radio).addScaledVector(alto, y * radio)
    return () => { luz.position.copy(fijo) }
  }

  const dibujar = (p: Puesta, e: Escena3D, i = -1) => {
    const { raiz, avance } = p.tarima
    const w = p.lienzo.clientWidth
    const h = p.lienzo.clientHeight
    if (!w || !h) return false
    const calidad = i >= 0 ? tope : escala
    const pw = Math.round(w * calidad)
    const ph = Math.round(h * calidad)
    const tam = render.domElement
    if (tam.width !== pw || tam.height !== ph) {
      render.setPixelRatio(1)
      render.setSize(pw, ph, false)
    }
    if (p.lienzo.width !== pw || p.lienzo.height !== ph) {
      p.lienzo.width = pw
      p.lienzo.height = ph
    }
    e.encuadrar(medir(p))
    e.mover(avance, raton)
    e.camara.updateProjectionMatrix()
    // El mapeo neutro cuida los blancos de día, pero de noche aplasta los muros a negro.
    render.toneMapping = oscuro ? LinearToneMapping : NeutralToneMapping
    render.toneMappingExposure = e.exposicion ?? 1
    const devolver = i > 0 ? correr(e, i, pw, ph) : null
    render.render(e.escena, e.camara)
    devolver?.()
    p.pincel.globalAlpha = i > 0 ? 1 / (i + 1) : 1
    p.pincel.drawImage(render.domElement, 0, 0)
    raiz.dataset.tres = 'si'
    delete raiz.dataset.sinTres
    return true
  }

  const pintar = (ahora: number) => {
    cuadro = 0
    const dt = Math.min(ahora - antes, 100)
    let sigue = false
    if (conRaton && !quieto.matches) {
      const paso = 1 - Math.exp(-dt / 170)
      const dx = metaRaton.x - raton.x
      const dy = metaRaton.y - raton.y
      if (Math.abs(dx) + Math.abs(dy) > 0.004) {
        raton.x += dx * paso
        raton.y += dy * paso
        puestas.forEach((p) => { if (p.visible) p.sucia = true })
        sigue = true
      }
    }
    let dibujadas = 0
    puestas.forEach((p) => {
      const e = escenas.get(clave(p.tarima.nombre))
      if (!p.visible || !e || e === 'armando' || !e.llegar?.(ahora, quieto.matches)) return
      // Mientras una escena llega, las demás esperan para armarse: así la entrada no se traba.
      ultimoAvance = performance.now()
      p.sucia = sigue = true
    })
    puestas.forEach((p) => {
      if (!p.sucia || !p.visible || tapada(p.tarima.raiz)) return
      const e = escenas.get(clave(p.tarima.nombre))
      if (!e) { armar(p.tarima.nombre); return }
      if (e === 'armando') return
      p.sucia = !dibujar(p, e)
      dibujadas++
    })
    if (dibujadas) {
      muestra = -1
      window.clearTimeout(repaso)
      repaso = window.setTimeout(() => { muestra = 0; pedir() }, 160)
    } else if (muestra >= 0) {
      puestas.forEach((p) => {
        const e = escenas.get(clave(p.tarima.nombre))
        if (p.visible && e && e !== 'armando' && !tapada(p.tarima.raiz)) dibujar(p, e, muestra)
      })
      muestra = muestra + 1 < MUESTRAS ? muestra + 1 : -1
      if (muestra > 0) sigue = true
    }
    // Solo cuentan los cuadros seguidos: una pausa no significa que el equipo sea lento.
    if (dibujadas && ahora - antes < 100) {
      lentos = ahora - antes > 26 ? lentos + 1 : Math.max(0, lentos - 0.34)
      if (lentos > 14 && escala > 0.7) {
        escala = Math.max(0.7, escala * 0.84)
        lentos = 0
        sigue = true
      }
    }
    antes = ahora
    if (sigue) pedir()
  }

  const observador = new IntersectionObserver((cambios) => {
    cambios.forEach((c) => {
      const p = observadas.get(c.target)
      if (!p) return
      p.visible = c.isIntersecting
      if (p.visible) pedir()
    })
  }, { rootMargin: '30% 0px' })

  const dejar = escucharTarimas((t, cambio) => {
    if (cambio === 'avanza') {
      ultimoAvance = performance.now()
      const p = puestas.get(t)
      if (p) { p.sucia = true; pedir() }
      return
    }
    if (cambio === 'sale') {
      const p = puestas.get(t)
      if (p) { observador.unobserve(p.lienzo); observadas.delete(p.lienzo) }
      puestas.delete(t)
      return
    }
    const lienzo = t.raiz.querySelector<HTMLCanvasElement>('canvas.lp-lienzo')
    const pincel = lienzo?.getContext('2d', { alpha: false })
    if (!lienzo || !pincel) return
    const p: Puesta = { tarima: t, lienzo, pincel, visible: false, sucia: true }
    puestas.set(t, p)
    observadas.set(lienzo, p)
    observador.observe(lienzo)
    pedir()
  })
  escucharMedidas(() => ensuciar('medidas'))

  // Las demás escenas se arman de a una en los ratos libres, así están listas antes de llegar a ellas.
  const adelantar = async () => {
    for (const n of Object.keys(constructores) as NombreEscena[]) {
      if (!vivo) return
      await rato(n)
      await armar(n)
    }
  }
  adelantar()

  const alMover = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse') return
    metaRaton.x = (ev.clientX / window.innerWidth) * 2 - 1
    metaRaton.y = (ev.clientY / window.innerHeight) * 2 - 1
    pedir()
  }
  const alRedimensionar = () => ensuciar()
  const apagar = () => { puestas.forEach((p) => { delete p.tarima.raiz.dataset.tres }) }
  const tema = new MutationObserver(() => {
    const nuevo = document.documentElement.classList.contains('dark')
    if (nuevo === oscuro) return
    oscuro = nuevo
    ensuciar()
  })
  const perdido = (ev: Event) => {
    ev.preventDefault()
    apagar()
    puestas.forEach((p) => { p.tarima.raiz.dataset.sinTres = 'si' })
  }
  const recuperado = () => ensuciar()

  if (conRaton) window.addEventListener('pointermove', alMover, { passive: true })
  window.addEventListener('resize', alRedimensionar)
  render.domElement.addEventListener('webglcontextlost', perdido)
  render.domElement.addEventListener('webglcontextrestored', recuperado)
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  return () => {
    vivo = false
    cancelAnimationFrame(cuadro)
    window.clearTimeout(repaso)
    dejar()
    escucharMedidas(null)
    observador.disconnect()
    tema.disconnect()
    window.removeEventListener('pointermove', alMover)
    window.removeEventListener('resize', alRedimensionar)
    apagar()
    render.dispose()
    render.forceContextLoss()
  }
}
