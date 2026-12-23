import {
  BufferGeometry, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  PlaneGeometry, Scene, type CanvasTexture, type Material, type Texture,
} from 'three'
import { losa, Marco, seccionHoja, seccionRiel, seccionTubo, tirador, vidrio, type Seccion } from './geometria'
import type { Kit, Paleta } from './materiales'
import { pintarRotulo } from './papeles'

/** Hoja de ventana o puerta: marco a inglete, burlete de caucho y vidrio. */
export class Hoja extends Group {
  readonly marco: Marco
  private burlete: Marco
  readonly cristal: Mesh

  constructor(kit: Kit, w: number, h: number, private g: number, d: number, cara: Material, metal: Material = kit.aluminio) {
    super()
    this.marco = new Marco(seccionHoja(g, d), metal, w, h)
    this.burlete = new Marco(seccionTubo(0.005, Math.min(d * 0.5, 0.016), 0.001, 1), kit.caucho, w - g * 2, h - g * 2)
    this.cristal = vidrio(1, 1, 0.006, cara, kit.canto)
    this.add(this.marco, this.burlete, this.cristal)
    this.medir(w, h)
  }

  medir(w: number, h: number) {
    this.marco.medir(w, h)
    this.burlete.medir(w - this.g * 2, h - this.g * 2)
    this.cristal.scale.set(w - this.g * 2, h - this.g * 2, 1)
  }

  /** Aparta los perfiles entre sí y saca el vidrio hacia adelante. */
  desarmar(abre: number, saca: number) {
    this.marco.abrir(abre)
    this.burlete.abrir(abre)
    this.cristal.position.z = saca
  }
}

/** Tornillo de estrella, con su cabeza redondeada. */
export function tornillo(r: number, kit: Kit, giro = 0): Group {
  const t = new Group()
  const cabeza = new Mesh(losa(r * 2, r * 2, r * 0.5, r, r * 0.22, 8), kit.acero)
  t.add(cabeza)
  for (const a of [0, Math.PI / 2]) {
    const cruz = new Mesh(new PlaneGeometry(r * 1.15, r * 0.26), kit.herraje)
    cruz.rotation.z = a
    cruz.position.z = r * 0.26
    t.add(cruz)
  }
  t.rotation.z = giro
  return t
}

/** Desagües del riel: las ranuras de abajo por donde sale el agua lluvia. Van pegadas al perfil. */
export function desagues(marco: Marco, kit: Kit, z: number, y: number, x: number, ancho = 0.034): Mesh[] {
  return [-1, 1].map((s) => {
    const m = new Mesh(losa(ancho, ancho * 0.15, 0.0006, ancho * 0.07, 0), kit.caucho)
    m.position.set(s * x, y, z)
    marco.piezas.abajo.add(m)
    return m
  })
}

let riel: Seccion | null = null

/** Ventana corrediza de dos hojas con sus medidas reales; por defecto 180 × 120 cm. */
export class VentanaCorrediza extends Group {
  private marco: Marco
  private izquierda: Hoja
  private derecha: Hoja
  private manija: Group
  private salidas: Mesh[]
  private w = 0
  private h = 0

  constructor(kit: Kit, w = 1.8, h = 1.2) {
    super()
    riel ??= seccionRiel(0.04, 0.1, [0.024, -0.024])
    this.marco = new Marco(riel, kit.aluminio, w, h)
    this.izquierda = new Hoja(kit, 0.9, 1.12, 0.04, 0.03, kit.vidrio)
    this.derecha = new Hoja(kit, 0.9, 1.12, 0.04, 0.03, kit.vidrio)
    this.salidas = desagues(this.marco, kit, 0.0502, -0.027, w * 0.3)
    this.manija = tirador(0.18, kit.herraje, 0.024)
    this.add(this.marco, this.izquierda, this.derecha, this.manija)
    this.medir(w, h)
  }

  medir(w: number, h: number) {
    if (w === this.w && h === this.h) return
    this.w = w
    this.h = h
    // Las hojas se cruzan justo el ancho de un perfil, como en una corrediza de verdad.
    const hw = (w - 0.08) / 2 + 0.04
    this.marco.medir(w, h)
    this.salidas.forEach((m, i) => { m.position.x = (i ? 1 : -1) * w * 0.3 })
    this.izquierda.medir(hw, h - 0.08)
    this.derecha.medir(hw, h - 0.08)
    this.separar(0)
  }

  separar(s: number) {
    const hw = (this.w - 0.08) / 2 + 0.04
    const cx = (this.w - 0.08) / 2 - hw / 2
    this.marco.abrir(s * 0.2)
    this.marco.position.z = s * -0.34
    this.izquierda.position.set(-cx - s * 0.1, 0, -0.024)
    this.izquierda.desarmar(s * 0.07, s * 0.26)
    this.derecha.position.set(cx + s * 0.1, 0, 0.024 + s * 0.44)
    this.derecha.desarmar(s * 0.07, s * 0.28)
    this.manija.position.set(this.w / 2 - 0.06 + s * 0.2, 0, 0.039 + s * 0.44)
  }
}

/** Cota de plano: línea con topes y la medida en una etiqueta que cambia. */
export class Cota extends Group {
  private linea: Mesh
  private topes: Mesh[]
  private etiqueta: Mesh<PlaneGeometry, MeshBasicMaterial>
  private c: CanvasRenderingContext2D
  private t: CanvasTexture
  private escrito = ''

  constructor(private pal: Paleta, vertical: boolean, crear: (dibujar: (c: CanvasRenderingContext2D) => void) => CanvasTexture) {
    super()
    const azul = new MeshBasicMaterial({ color: pal.azul, toneMapped: false })
    this.linea = new Mesh(new PlaneGeometry(1, 1), azul)
    this.topes = [new Mesh(this.linea.geometry, azul), new Mesh(this.linea.geometry, azul)]
    let guardado!: CanvasRenderingContext2D
    this.t = crear((c) => { guardado = c })
    this.c = guardado
    this.etiqueta = new Mesh(new PlaneGeometry(0.4, 0.1), new MeshBasicMaterial({ map: this.t, transparent: true, toneMapped: false }))
    this.etiqueta.position.z = 0.002
    if (vertical) this.rotation.z = Math.PI / 2
    this.add(this.linea, ...this.topes, this.etiqueta)
  }

  /** `largo` es lo que mide en la escena y `cm` lo que dice. */
  poner(largo: number, cm: number, x: number, y: number, escala = 1) {
    this.position.set(x, y, 0.06)
    this.linea.scale.set(largo, 0.006 * escala, 1)
    this.topes.forEach((t, i) => { t.scale.set(0.006 * escala, 0.07 * escala, 1); t.position.x = (i ? 1 : -1) * (largo / 2) })
    this.etiqueta.scale.setScalar(escala)
    const t = `${Math.round(cm)} cm`
    if (t !== this.escrito) {
      this.escrito = t
      pintarRotulo(this.c, t, '#ffffff', this.pal.azul, 512, 128)
      this.t.needsUpdate = true
    }
  }
}

/** Plano con una textura que se ve igual con cualquier luz (pantallas, vinilos y rótulos). */
export function lamina(w: number, h: number, map: Texture, transparente = true): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: transparente, toneMapped: false, depthWrite: !transparente }))
  m.renderOrder = transparente ? 4 : 0
  return m
}

/** Fondo de estudio: piso y pared unidos por una curva, sin esquina. */
export function ciclorama(material: Material, piso: number, fondo: number, r = 1.4): Mesh {
  const puntos: [number, number, number, number][] = [[piso, 9, 1, 0]]
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * (Math.PI / 2)
    puntos.push([piso + r - Math.cos(a) * r, fondo + r - Math.sin(a) * r, Math.cos(a), Math.sin(a)])
  }
  puntos.push([piso + 12, fondo, 0, 1])
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  let largo = 0
  puntos.forEach(([y, z, ny, nz], i) => {
    if (i) largo += Math.hypot(y - puntos[i - 1][0], z - puntos[i - 1][1])
    for (const x of [-16, 16]) { pos.push(x, y, z); nor.push(0, ny, nz); uv.push(x / 3, largo / 3) }
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k) }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  const m = new Mesh(g, material)
  m.receiveShadow = true
  return m
}

/** Luz principal con sombra. El área cubre `radio` metros alrededor del objetivo. */
export function sol(escena: Scene, pal: Paleta, x: number, y: number, z: number, radio: number, fuerza = 2.6, tono = '#fffaf3') {
  const l = new DirectionalLight(pal.oscuro ? '#ffe3c0' : tono, fuerza * (pal.oscuro ? 0.62 : 1.12))
  l.position.set(x, y, z)
  l.castShadow = true
  l.shadow.mapSize.set(1536, 1536)
  l.shadow.radius = 4
  l.shadow.bias = -0.0004
  l.shadow.normalBias = 0.012
  const c = l.shadow.camera
  c.left = c.bottom = -radio
  c.right = c.top = radio
  c.near = 0.1
  c.far = 24
  escena.add(l, l.target)
  escena.add(new HemisphereLight(pal.oscuro ? '#8fa3ba' : '#fbfcff', pal.oscuro ? '#15171a' : '#dcdad6', pal.oscuro ? 0.4 : 1.05))
  return l
}

export const cilindro = (r: number, h: number, m: Material, lados = 24) => {
  const c = new Mesh(new CylinderGeometry(r, r, h, lados), m)
  c.castShadow = c.receiveShadow = true
  return c
}

export const bloque = (w: number, h: number, d: number, m: Material, r = 0.006) => {
  const b = new Mesh(losa(w, h, d, r, Math.min(r * 0.6, d * 0.3)), m)
  b.castShadow = b.receiveShadow = true
  return b
}
