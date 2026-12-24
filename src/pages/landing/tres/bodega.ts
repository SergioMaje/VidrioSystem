import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, TorusGeometry, type Material } from 'three'
import { vidrio } from './geometria'
import { azar, crearVidrio, lienzo, MATE, sombraContacto, type Kit, type Paleta } from './materiales'
import { rotulo } from './papeles'
import { bloque, cilindro, lamina } from './piezas'
import { roble } from './texturas'

/** Piso de concreto pulido: manchas suaves, poros y juntas de corte. */
export function concreto(oscuro: boolean) {
  const t = lienzo(1024, 1024, (c) => {
    const r = azar(61)
    c.fillStyle = oscuro ? '#3a3d40' : '#b3b2ae'
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 170; i++) {
      const x = r() * 1024
      const y = r() * 1024
      const a = 40 + r() * 150
      const tono = r() > 0.5 ? '255,255,252' : '70,72,74'
      const fuerza = (0.03 + r() * 0.06) * (oscuro ? 0.3 : 1)
      // Se repite en los bordes para que la baldosa no muestre costura.
      for (const dx of [-1024, 0, 1024]) for (const dy of [-1024, 0, 1024]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, a)
        g.addColorStop(0, `rgba(${tono},${fuerza})`)
        g.addColorStop(1, `rgba(${tono},0)`)
        c.fillStyle = g
        c.fillRect(x + dx - a, y + dy - a, a * 2, a * 2)
      }
    }
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = r() > 0.4 ? `rgba(40,42,44,${r() * 0.17})` : `rgba(255,255,255,${r() * 0.25})`
      c.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2)
    }
    c.fillStyle = oscuro ? 'rgba(0,0,0,.5)' : 'rgba(60,62,64,.42)'
    c.fillRect(0, 0, 1024, 3)
    c.fillRect(0, 0, 3, 1024)
  })
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** Fieltro gris de la mesa de corte, con su cuadrícula de medidas. */
export const fieltro = (oscuro: boolean) => lienzo(2048, 1267, (c) => {
  const r = azar(12)
  c.fillStyle = oscuro ? '#33383d' : '#67727a'
  c.fillRect(0, 0, 2048, 1267)
  for (let i = 0; i < 42000; i++) {
    c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.075)'
    c.fillRect(r() * 2048, r() * 1267, 2 + r() * 5, 1.4)
  }
  const cm = 2048 / 236
  for (let k = -11; k <= 11; k++) {
    c.fillStyle = `rgba(255,255,255,${k % 5 ? 0.13 : 0.34})`
    c.fillRect(1024 + k * 10 * cm - 1, 0, 2, 1267)
    if (Math.abs(k) < 8) c.fillRect(0, 633 + k * 10 * cm - 1, 2048, 2)
  }
})

/** Caja de cartón con cinta y etiqueta. */
function caja(w: number, h: number, d: number, texto: string, pal: Paleta) {
  const g = new Group()
  const carton = new MeshStandardMaterial({ color: pal.oscuro ? '#7d6245' : '#c39a6c', roughness: 0.92, envMapIntensity: 0.35, name: MATE })
  const cuerpo = bloque(w, h, d, carton, 0.004)
  const cinta = new MeshStandardMaterial({ color: pal.oscuro ? '#94795a' : '#dcbd93', roughness: 0.35, name: MATE })
  const arriba = bloque(0.05, 0.001, d + 0.001, cinta, 0.0004)
  arriba.position.y = h / 2 + 0.001
  const frente = bloque(0.05, h * 0.3, 0.001, cinta, 0.0004)
  frente.position.set(0, h * 0.35, d / 2 + 0.001)
  const rotuloCaja = lamina(w * 0.62, w * 0.2, lienzo(620, 200, (c) => {
    c.fillStyle = '#f6f5f2'
    c.fillRect(0, 0, 620, 200)
    c.fillStyle = '#1d1d1f'
    c.font = '600 82px "Segoe UI", system-ui, sans-serif'
    c.fillText(texto, 36, 96)
    for (let i = 0; i < 44; i++) c.fillRect(36 + i * 12, 128, i % 3 ? 4 : 8, 44)
  }), false)
  rotuloCaja.position.set(0, -h * 0.12, d / 2 + 0.002)
  if (pal.oscuro) rotuloCaja.material.color.set('#8b8b8b')
  g.add(cuerpo, arriba, frente, rotuloCaja)
  return g
}

/** Cartucho de silicona con su boquilla. */
function cartucho(color: string, kit: Kit) {
  const g = new Group()
  const plastico = new MeshStandardMaterial({ color: '#eceae5', roughness: 0.35 })
  const tubo = cilindro(0.025, 0.2, plastico, 32)
  tubo.position.y = 0.1
  const franja = cilindro(0.0254, 0.09, new MeshStandardMaterial({ color, roughness: 0.4 }), 32)
  franja.position.y = 0.085
  const rosca = cilindro(0.011, 0.02, plastico)
  rosca.position.y = 0.21
  const boquilla = cilindro(0.006, 0.075, plastico, 16)
  boquilla.position.y = 0.255
  const base = cilindro(0.0246, 0.004, kit.herraje, 32)
  base.position.y = 0.002
  g.add(tubo, franja, rosca, boquilla, base)
  return g
}

/** Ventosa doble para cargar láminas. */
function ventosa(kit: Kit, color: string) {
  const g = new Group()
  for (const x of [-0.085, 0.085]) {
    const copa = cilindro(0.055, 0.02, kit.caucho, 40)
    copa.rotation.x = Math.PI / 2
    copa.position.set(x, 0, 0.012)
    const cuello = cilindro(0.024, 0.04, kit.herraje, 24)
    cuello.rotation.x = Math.PI / 2
    cuello.position.set(x, 0, 0.035)
    g.add(copa, cuello)
  }
  const mango = cilindro(0.015, 0.23, new MeshStandardMaterial({ color, roughness: 0.4 }), 24)
  mango.rotation.z = Math.PI / 2
  mango.position.z = 0.06
  g.add(mango)
  return g
}

/** Tablero de herramientas colgado en la pared: ventosas, escuadra, regla y nivel. */
function herramientas(kit: Kit, pal: Paleta) {
  const g = new Group()
  const madera = new MeshStandardMaterial({ map: roble(pal.oscuro), color: '#dcdfe0', roughness: 0.65, envMapIntensity: 0.45, name: MATE })
  const tablero = bloque(1.5, 0.62, 0.02, madera, 0.006)
  g.add(tablero)
  const colgar = (o: Group | Mesh, x: number, y: number, giro = 0) => {
    o.position.set(x, y, 0.014)
    o.rotation.z = giro
    g.add(o)
  }
  colgar(ventosa(kit, '#d9662b'), -0.54, 0.17)
  colgar(ventosa(kit, '#d9662b'), -0.54, -0.02)
  const escuadra = new Group()
  const largo = bloque(0.035, 0.4, 0.004, kit.acero, 0.001)
  const corto = bloque(0.24, 0.035, 0.004, kit.acero, 0.001)
  corto.position.set(0.1025, -0.1825, 0)
  escuadra.add(largo, corto)
  colgar(escuadra, -0.22, 0.02)
  colgar(bloque(0.62, 0.05, 0.022, new MeshStandardMaterial({ color: '#e2b32c', roughness: 0.4 }), 0.006), 0.34, 0.2)
  colgar(bloque(0.78, 0.038, 0.005, kit.aluminioMate, 0.001), 0.32, 0.08)
  // Alicates de marquetero: dos brazos cruzados.
  for (const [x, color] of [[0.08, '#b5332e'], [0.26, '#2b6ea3']] as const) {
    const alicate = new Group()
    for (const s of [-1, 1]) {
      const mango = bloque(0.018, 0.15, 0.014, new MeshStandardMaterial({ color, roughness: 0.5 }), 0.006)
      mango.position.set(s * 0.022, -0.075, 0)
      mango.rotation.z = s * 0.16
      const boca = bloque(0.016, 0.07, 0.012, kit.acero, 0.003)
      boca.position.set(s * 0.009, 0.034, 0)
      alicate.add(mango, boca)
    }
    colgar(alicate, x, -0.09)
  }
  const cinta = new Mesh(new TorusGeometry(0.055, 0.017, 16, 48), new MeshStandardMaterial({ color: '#3f7f73', roughness: 0.5 }))
  cinta.castShadow = true
  colgar(cinta, 0.58, -0.12)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** Láminas en existencia, paradas en el estante, cada una con su etiqueta de calibre. */
function existencias(kit: Kit, pal: Paleta) {
  const g = new Group()
  const material = crearVidrio(pal.oscuro ? '#7fb8aa' : '#8fc4b8', 0.13, 3)
  const laminas: [number, number, number, number, string][] = [
    [2.12, 1.24, -0.02, -1.028, '4 mm'],
    [1.7, 1.06, -0.24, -1.008, '4 mm'],
    [1.16, 0.84, -0.5, -0.988, '4 mm'],
  ]
  for (const [w, h, x, z, calibre] of laminas) {
    const v = vidrio(w, h, 0.008, material, kit.canto)
    v.castShadow = false
    v.position.set(x, 0.001 + h / 2, z)
    const e = lamina(0.16, 0.05, rotulo(calibre, '#1d1d1f', '#f7f7f5', 256, 80))
    e.position.set(x + w / 2 - 0.13, h - 0.07, z + 0.006)
    if (pal.oscuro) e.material.color.set('#a8a8a8')
    g.add(v, e)
  }
  return g
}

/** Todo lo que surte el taller. `piso` es la altura del suelo y `pared` la profundidad del muro. */
export function bodega(kit: Kit, pal: Paleta, piso: number, pared: number, estructura: Material): Group {
  const g = new Group()
  g.add(existencias(kit, pal))

  const tablero = herramientas(kit, pal)
  tablero.position.set(-0.3, 0.86, pared + 0.012)
  g.add(tablero)

  // Entrepaño bajo la mesa, con cajas de herrajes, sellantes y rollos de burlete.
  const triplex = new MeshStandardMaterial({ map: roble(pal.oscuro), color: '#d5d8da', roughness: 0.7, envMapIntensity: 0.4, name: MATE })
  const entrepano = bloque(2.14, 0.024, 1.26, triplex, 0.004)
  entrepano.position.set(0, -0.583, 0)
  g.add(entrepano)
  for (const x of [-1.1, 1.1]) {
    const lado = bloque(0.04, 0.05, 1.24, estructura)
    lado.position.set(x, -0.62, 0)
    g.add(lado)
  }
  const arriba = -0.571
  const poner = (o: Group | Mesh, x: number, z: number, giro = 0) => {
    o.position.x = x
    o.position.z = z
    o.position.y += arriba
    o.rotation.y = giro
    g.add(o)
  }
  const cajas: [number, number, number, number, number, number, string][] = [
    [0.44, 0.26, 0.34, -0.72, 0.36, 0.05, 'Rodachinas'],
    [0.36, 0.2, 0.3, -0.22, 0.4, -0.07, 'Cierres'],
    [0.4, 0.3, 0.32, 0.86, 0.34, -0.04, 'Bisagras'],
    [0.5, 0.32, 0.36, -0.5, -0.28, 0.02, 'Felpa'],
  ]
  for (const [w, h, d, x, z, giro, texto] of cajas) {
    const c = caja(w, h, d, texto, pal)
    c.position.y = h / 2
    poner(c, x, z, giro)
  }
  const colores = ['#2f6fb0', '#2f6fb0', '#8b9096', '#2f6fb0', '#8b9096', '#2b2d30']
  colores.forEach((color, i) => poner(cartucho(color, kit), 0.13 + i * 0.062, 0.42 + (i % 2) * 0.045, i))
  for (let i = 0; i < 3; i++) {
    const rollo = new Mesh(new TorusGeometry(0.1, 0.024, 16, 56), kit.caucho)
    rollo.rotation.x = Math.PI / 2
    rollo.position.y = 0.024 + i * 0.045
    rollo.castShadow = rollo.receiveShadow = true
    const x = 0.36 + i * 0.008
    rollo.position.x = x
    rollo.position.z = 0.12
    rollo.position.y += arriba
    g.add(rollo)
  }

  // Sombra donde el piso toca la pared y bajo los perfiles recostados.
  const rincon = sombraContacto(kit, 16, 0.7, pal.oscuro ? 0.55 : 0.3)
  rincon.position.set(0, piso + 0.003, pared + 0.08)
  const perfiles = sombraContacto(kit, 0.9, 0.4, pal.oscuro ? 0.7 : 0.5)
  perfiles.position.set(1.7, piso + 0.005, pared + 0.3)
  g.add(rincon, perfiles)
  return g
}

/** Muro pintado y piso de concreto, con su guardaescoba. */
export function local(kit: Kit, pal: Paleta, piso: number, pared: number, luz: ReturnType<typeof lienzo>): Group {
  const g = new Group()
  const muro = new Mesh(new PlaneGeometry(18, 14), kit.pared(pal.oscuro ? '#2b3338' : '#cfdadd', 9, 0.6))
  muro.position.set(0, piso + 7, pared)
  muro.receiveShadow = true
  const bano = lamina(18, 4.6, luz)
  bano.position.set(0.3, piso + 2.3, pared + 0.003)
  bano.renderOrder = 1
  const textura = concreto(pal.oscuro)
  textura.repeat.set(18 / 2.4, 12 / 2.4)
  textura.offset.set(0.12, 0.3)
  const suelo = new Mesh(new PlaneGeometry(18, 12), new MeshStandardMaterial({ map: textura, roughness: 0.5, envMapIntensity: 0.55, name: MATE }))
  suelo.rotation.x = -Math.PI / 2
  suelo.position.set(0, piso, pared + 6)
  suelo.receiveShadow = true
  const guarda = bloque(18, 0.09, 0.014, kit.pared(pal.oscuro ? '#3a3f44' : '#eef0f0', 1, 0.1), 0.003)
  guarda.position.set(0, piso + 0.045, pared + 0.007)
  g.add(muro, bano, suelo, guarda)
  return g
}
