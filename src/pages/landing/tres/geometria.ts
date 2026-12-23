import {
  BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, Path, Shape, ShapeUtils, Vector2,
  type Material,
} from 'three'

/** Todo está en metros. Los perfiles son extrusiones de verdad: sección con cámaras y puntas a 45°. */
export interface Seccion {
  contorno: Vector2[]
  camaras: Vector2[][]
}

const v = (a: number, b: number) => new Vector2(a, b)

/** Rectángulo con las esquinas redondeadas, en el orden que espera la extrusión. */
function rectangulo(x0: number, y0: number, x1: number, y1: number, r: number, pasos = 3): Vector2[] {
  const esquinas: [number, number, number][] = [
    [x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI],
  ]
  return esquinas.flatMap(([cx, cy, desde]) =>
    Array.from({ length: pasos + 1 }, (_, i) => {
      const a = desde + (i / pasos) * (Math.PI / 2)
      return v(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }))
}

/** Sección maciza por fuera y hueca por dentro. `g` es la cara vista y `d` el fondo. */
export function seccionTubo(g: number, d: number, r = 0.0022, camaras = 1): Seccion {
  const pared = Math.min(0.0022, g * 0.12)
  const huecos: Vector2[][] = []
  const ancho = (d - pared * (camaras + 1)) / camaras
  for (let i = 0; i < camaras; i++) {
    const z0 = -d / 2 + pared + i * (ancho + pared)
    huecos.push(rectangulo(-g + pared, z0, -pared, z0 + ancho, 0.0008, 1).reverse())
  }
  return { contorno: rectangulo(-g, -d / 2, 0, d / 2, r), camaras: huecos }
}

/** Mete puntos en la cara del frente (z = +d/2), que se recorre de afuera hacia adentro. */
function enElFrente(contorno: Vector2[], g: number, d: number, puntos: Vector2[]) {
  const i = contorno.findIndex((p) => Math.abs(p.y - d / 2) < 1e-6 && p.x < -g / 2)
  contorno.splice(i, 0, ...puntos)
}

/** Ranura en V: la línea de sombra que separa dos planos del perfil. */
const ranura = (x: number, z: number, ancho: number) => [v(x + ancho / 2, z), v(x + ancho * 0.2, z - ancho), v(x - ancho * 0.2, z - ancho), v(x - ancho / 2, z)]

/** Hoja: labio de afuera, cara lisa y junquillo inclinado que aprieta el vidrio, cada uno con su junta. */
export function seccionHoja(g: number, d: number): Seccion {
  const f = d / 2
  const t = Math.min(0.0022, g * 0.12)
  const r = Math.min(0.0022, g * 0.05)
  const surco = Math.min(g * 0.024, d * 0.08)
  const base = rectangulo(-g, -f, 0, f, r)
  const lado = base.length / 4
  const contorno = [
    ...base.slice(0, lado * 2),
    ...ranura(-g * 0.13, f, surco),
    ...ranura(-g * 0.72, f, surco),
    v(-g * 0.76, f), v(-g * 0.82, f - d * 0.018), v(-g * 0.9, f - d * 0.075), v(-g * 0.965, f - d * 0.16), v(-g, f - d * 0.24),
    ...base.slice(lado * 3),
  ]
  return {
    contorno,
    camaras: [
      rectangulo(-g * 0.7, -f + t, -t, f - surco - t, 0.0008, 1).reverse(),
      rectangulo(-g + t, -f + t, -g * 0.7 - t, f - d * 0.26 - t, 0.0004, 1).reverse(),
    ],
  }
}

/** Marco de corrediza: el tubo con dos rieles hacia adentro, uno por hoja. */
export function seccionRiel(g: number, d: number, rieles: number[]): Seccion {
  const base = seccionTubo(g, d, 0.0025, 3)
  const r = 0.0025
  const salida = 0.006
  const contorno = base.contorno.slice()
  enElFrente(contorno, g, d, ranura(-g * 0.3, d / 2, g * 0.035))
  // La cara de adentro (y = -g) va de +d/2 a -d/2: ahí se insertan los rieles.
  const corte = contorno.findIndex((p, i) => i > 0 && Math.abs(p.x + g) < 1e-6 && p.y > 0) + 1
  const bultos = rieles.slice().sort((a, b) => b - a)
    .flatMap((z) => [v(-g, z + 0.0016), v(-g - salida, z + 0.0012), v(-g - salida, z - 0.0012), v(-g, z - 0.0016)])
    .filter((p) => Math.abs(p.y) < d / 2 - r)
  contorno.splice(corte, 0, ...bultos)
  return { contorno, camaras: base.camaras }
}

/** Lo que queda abierto en cada inglete: el corte nunca cierra perfecto y esa línea es la que se ve. */
const holgura = (s: Seccion) => Math.min(0.0009, Math.abs(Math.min(...s.contorno.map((p) => p.x))) * 0.009)

/**
 * Extruye la sección a lo largo de X. `y` = 0 es la cara de afuera y baja hacia adentro.
 * Con `inglete` las puntas van a 45°, así cuatro perfiles cierran un marco.
 */
export function perfil(seccion: Seccion, largo: number, inglete: boolean): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const junta = inglete ? holgura(seccion) : 0
  const punta = (y: number) => largo / 2 + (inglete ? y - junta : 0)

  const lados = (lazo: Vector2[]) => {
    const n = lazo.length
    const normales = lazo.map((p, i) => {
      const q = lazo[(i + 1) % n]
      return v(q.y - p.y, -(q.x - p.x)).normalize()
    })
    let recorrido = 0
    for (let i = 0; i < n; i++) {
      const a = lazo[i]
      const b = lazo[(i + 1) % n]
      const nn = normales[i]
      // Las aristas suaves (esquinas redondeadas) comparten normal; las vivas no.
      // Junto a una cara larga manda la cara: queda plana de verdad y solo brilla el canto.
      const paso = a.distanceTo(b)
      const mezclar = (j: number) => {
        const otra = normales[j]
        if (nn.dot(otra) <= 0.8) return nn
        const suyo = lazo[j].distanceTo(lazo[(j + 1) % n])
        if (paso > suyo * 3) return nn
        return suyo > paso * 3 ? otra : nn.clone().add(otra).normalize()
      }
      const na = mezclar((i + n - 1) % n)
      const nb = mezclar((i + 1) % n)
      const xa = punta(a.x)
      const xb = punta(b.x)
      const va = recorrido
      const vb = recorrido + paso
      recorrido = vb
      const cuad: [number, Vector2, Vector2, number][] = [
        [-xa, a, na, va], [-xb, b, nb, vb], [xa, a, na, va],
        [xa, a, na, va], [-xb, b, nb, vb], [xb, b, nb, vb],
      ]
      for (const [x, p, m, t] of cuad) {
        pos.push(x, p.x, p.y)
        nor.push(0, m.x, m.y)
        uv.push(x, t)
      }
    }
  }
  lados(seccion.contorno)
  seccion.camaras.forEach(lados)

  const todos = [seccion.contorno, ...seccion.camaras].flat()
  const caras = ShapeUtils.triangulateShape(seccion.contorno.slice(), seccion.camaras.map((c) => c.slice()))
  const k = inglete ? Math.SQRT1_2 : 0
  const nx = inglete ? Math.SQRT1_2 : 1
  for (const lado of [1, -1]) {
    for (const [a, b, c] of caras) {
      const orden = lado === 1 ? [a, b, c] : [a, c, b]
      for (const i of orden) {
        const p = todos[i]
        pos.push(lado * punta(p.x), p.x, p.y)
        nor.push(lado * nx, -k, 0)
        uv.push(p.y, p.x)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  return g
}

export type Lado = 'arriba' | 'derecha' | 'abajo' | 'izquierda'
/** El fondo oscuro que se alcanza a ver por la junta de los ingletes. */
const SOMBRA = new MeshBasicMaterial({ color: '#101214', toneMapped: false })
const LADOS: Lado[] = ['arriba', 'derecha', 'abajo', 'izquierda']

/** Cuatro perfiles a inglete alrededor de un hueco. Se pueden separar y cambiar de medida. */
export class Marco extends Group {
  readonly piezas: Record<Lado, Mesh>
  private juntas = new Mesh(new BufferGeometry(), SOMBRA)

  constructor(private seccion: Seccion, material: Material, w: number, h: number) {
    super()
    this.piezas = Object.fromEntries(LADOS.map((l, i) => {
      const m = new Mesh(new BufferGeometry(), material)
      m.rotation.z = -i * Math.PI / 2
      m.castShadow = m.receiveShadow = true
      this.add(m)
      return [l, m]
    })) as Record<Lado, Mesh>
    this.add(this.juntas)
    this.medir(w, h)
  }

  private w = 0
  private h = 0

  medir(w: number, h: number) {
    if (Math.abs(w - this.w) < 1e-5 && Math.abs(h - this.h) < 1e-5) return
    this.w = w
    this.h = h
    const horizontal = perfil(this.seccion, w, true)
    const vertical = perfil(this.seccion, h, true)
    LADOS.forEach((l, i) => {
      this.piezas[l].geometry.dispose()
      this.piezas[l].geometry = i % 2 ? vertical : horizontal
    })
    const g = Math.abs(Math.min(...this.seccion.contorno.map((p) => p.x)))
    const a = holgura(this.seccion) * 1.5
    const pos: number[] = []
    for (const sx of [1, -1]) for (const sy of [1, -1]) {
      const [x, y, i, j] = [sx * w / 2, sy * h / 2, sx * (w / 2 - g), sy * (h / 2 - g)]
      const q = [[x - sx * a, y], [i - sx * a, j], [i, j - sy * a], [x, y - sy * a]]
      for (const k of sx * sy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(q[k][0], q[k][1], 0)
    }
    this.juntas.geometry.dispose()
    this.juntas.geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    this.abrir(0)
  }

  /** Separa los perfiles entre sí. */
  abrir(cuanto: number) {
    this.juntas.visible = cuanto < 0.001
    this.piezas.arriba.position.y = this.h / 2 + cuanto
    this.piezas.abajo.position.y = -this.h / 2 - cuanto
    this.piezas.derecha.position.x = this.w / 2 + cuanto
    this.piezas.izquierda.position.x = -this.w / 2 - cuanto
  }
}

/** Caja con cantos matados: nada en la vida real tiene una arista perfecta. */
export function caja(w: number, h: number, d: number, r = 0.004): BufferGeometry {
  return losa(w, h, d, r, Math.min(r * 0.6, d * 0.3))
}

/** Placa con esquinas de radio `r` y borde biselado, centrada. Las UV de la cara van de 0 a 1. */
export function losa(w: number, h: number, d: number, r: number, bisel = 0.0015, curva = 6): BufferGeometry {
  const b = Math.min(bisel, d / 2 - 1e-5, r)
  const forma = new Shape(rectangulo(-w / 2 + b, -h / 2 + b, w / 2 - b, h / 2 - b, Math.max(r - b, 1e-4), curva))
  const g = new ExtrudeGeometry(forma, { depth: Math.max(d - b * 2, 1e-5), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 })
  g.translate(0, 0, -(d - b * 2) / 2)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5)
  return g
}

/** Pared con un vano rectangular, de frente a la cámara (cara en z = 0, espesor hacia atrás). */
export function paredConVano(w: number, h: number, vano: { x: number; y: number; w: number; h: number }, espesor: number): BufferGeometry {
  const forma = new Shape([v(-w / 2, -h / 2), v(w / 2, -h / 2), v(w / 2, h / 2), v(-w / 2, h / 2)])
  const { x, y } = vano
  const a = vano.w / 2
  const b = vano.h / 2
  forma.holes.push(new Path([v(x - a, y - b), v(x - a, y + b), v(x + a, y + b), v(x + a, y - b)]))
  const g = new ExtrudeGeometry(forma, { depth: espesor, bevelEnabled: false })
  g.translate(0, 0, -espesor)
  return g
}

/** Vidrio: caras y cantos con materiales distintos, porque el canto es verde y casi no deja pasar. */
export function vidrio(w: number, h: number, d: number, cara: Material, canto: Material): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), [canto, canto, canto, canto, cara, cara])
  m.renderOrder = 2
  return m
}

/** Manija de tirador: barra con dos soportes. */
export function tirador(alto: number, material: Material, fondo = 0.034): Group {
  const g = new Group()
  const barra = new Mesh(losa(0.016, alto, 0.012, 0.006, 0.003), material)
  barra.position.z = fondo
  g.add(barra)
  for (const s of [-1, 1]) {
    const soporte = new Mesh(new BoxGeometry(0.01, 0.014, fondo), material)
    soporte.position.set(0, s * (alto / 2 - 0.025), fondo / 2)
    g.add(soporte)
  }
  g.traverse((o) => { o.castShadow = true })
  return g
}
