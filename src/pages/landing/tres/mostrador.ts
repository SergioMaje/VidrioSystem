import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, type BufferGeometry, type Material } from 'three'
import { concreto } from './bodega'
import { lienzo, MATE, sombraContacto, type Kit, type Paleta } from './materiales'
import { bloque, cilindro, lamina } from './piezas'
import { mata } from './sala'
import { roble } from './texturas'

/** Muchas copias de una misma pieza en una sola pasada de dibujo. */
function copias(geometria: BufferGeometry, material: Material, puntos: [number, number, number][]) {
  const m = new InstancedMesh(geometria, material, puntos.length)
  const lugar = new Matrix4()
  puntos.forEach((p, i) => m.setMatrixAt(i, lugar.makeTranslation(...p)))
  m.castShadow = m.receiveShadow = true
  return m
}

/** Fajos de billetes con su banda de papel. */
function fajos(colores: string[], pal: Paleta) {
  const g = new Group()
  const papel = new MeshStandardMaterial({ color: pal.oscuro ? '#b9b4a8' : '#f3efe4', roughness: 0.9, name: MATE })
  colores.forEach((color, i) => {
    const f = new Group()
    const billetes = bloque(0.14, 0.017, 0.066, new MeshStandardMaterial({ color, roughness: 0.85, name: MATE }), 0.002)
    const banda = bloque(0.026, 0.0182, 0.0672, papel, 0.001)
    f.add(billetes, banda)
    f.position.y = 0.009 + i * 0.018
    f.rotation.y = Math.sin(i * 7.3) * 0.09
    g.add(f)
  })
  return g
}

/** Datáfono con el pago aprobado y su tirilla. */
function datafono(kit: Kit, pal: Paleta) {
  const g = new Group()
  const cuerpo = bloque(0.085, 0.165, 0.03, new MeshStandardMaterial({ color: '#23272b', roughness: 0.42 }), 0.01)
  const pantalla = lamina(0.068, 0.06, lienzo(272, 240, (c) => {
    c.fillStyle = pal.azul
    c.fillRect(0, 0, 272, 240)
    c.fillStyle = '#ffffff'
    c.textAlign = 'center'
    c.font = '600 44px "Segoe UI", system-ui, sans-serif'
    c.fillText('Aprobado', 136, 196)
    c.strokeStyle = '#ffffff'
    c.lineWidth = 15
    c.lineCap = c.lineJoin = 'round'
    c.beginPath(); c.moveTo(98, 88); c.lineTo(126, 116); c.lineTo(178, 56); c.stroke()
  }), false)
  pantalla.position.set(0, 0.04, 0.0156)
  g.add(cuerpo, pantalla)
  const teclas: [number, number, number][] = []
  for (let f = 0; f < 4; f++) for (let k = -1; k <= 1; k++) teclas.push([k * 0.023, -0.008 - f * 0.018, 0.016])
  g.add(copias(new BoxGeometry(0.017, 0.012, 0.004), new MeshStandardMaterial({ color: '#d9dcde', roughness: 0.6 }), teclas))
  const tirilla = new Mesh(new PlaneGeometry(0.056, 0.09, 1, 12), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: 2, name: MATE }))
  const p = tirilla.geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + 0.045) / 0.09
    p.setZ(i, -t * t * 0.035)
  }
  tirilla.geometry.computeVertexNormals()
  tirilla.position.set(0, 0.122, -0.002)
  g.add(tirilla)
  const base = bloque(0.095, 0.02, 0.11, kit.herraje, 0.008)
  base.position.set(0, -0.082, -0.022)
  g.add(base)
  g.rotation.x = -0.42
  g.position.y = 0.092
  return new Group().add(g)
}

/** Aplique de pared con luz hacia arriba y hacia abajo. */
function aplique(kit: Kit, pal: Paleta) {
  const g = new Group()
  const cuerpo = cilindro(0.045, 0.22, kit.herraje, 40)
  cuerpo.position.z = 0.09
  const brazo = bloque(0.05, 0.07, 0.05, kit.herraje, 0.006)
  brazo.position.z = 0.025
  const halo = lamina(0.95, 1.9, lienzo(256, 512, (c) => {
    for (const s of [-1, 1]) {
      const y = 256 + s * 30
      const luz = c.createRadialGradient(128, y, 4, 128, y + s * 80, 175)
      luz.addColorStop(0, 'rgba(255,226,178,.95)')
      luz.addColorStop(0.35, 'rgba(255,220,168,.32)')
      luz.addColorStop(1, 'rgba(255,214,160,0)')
      c.save()
      c.beginPath(); c.moveTo(108, y); c.lineTo(148, y); c.lineTo(256, y + s * 226); c.lineTo(0, y + s * 226); c.clip()
      c.filter = 'blur(7px)'
      c.fillStyle = luz
      c.fillRect(0, 0, 256, 512)
      c.restore()
    }
  }))
  halo.material.opacity = pal.oscuro ? 0.62 : 0.75
  halo.position.z = 0.004
  halo.renderOrder = 1
  g.add(halo, cuerpo, brazo)
  return g
}

/** Mostrador de la ventanilla: tapa y listones de roble, la plata contada, el datáfono y una mata. */
export function mostrador(kit: Kit, pal: Paleta, alto: number): Group {
  const g = new Group()
  const o = pal.oscuro
  const madera = new MeshStandardMaterial({ map: roble(o), roughness: 0.5, envMapIntensity: 0.5, name: MATE })
  madera.map!.wrapS = madera.map!.wrapT = RepeatWrapping
  const fondo = 0.44
  const tapa = bloque(2.94, 0.05, fondo, madera, 0.01)
  tapa.position.set(0, alto - 0.025, fondo / 2)
  const PISO = alto - 1.15
  const respaldo = bloque(2.8, 1.1, 0.3, new MeshStandardMaterial({ color: o ? '#17130f' : '#4b3725', roughness: 0.9, name: MATE }), 0.004)
  respaldo.position.set(0, PISO + 0.55, 0.16)
  const vertical = madera.clone()
  vertical.map = roble(o)
  vertical.map.wrapS = vertical.map.wrapT = RepeatWrapping
  vertical.map.center.set(0.5, 0.5)
  vertical.map.rotation = Math.PI / 2
  vertical.map.repeat.set(0.5, 0.06)
  const listones: [number, number, number][] = []
  for (let x = -1.375; x <= 1.376; x += 0.055) listones.push([x, PISO + 0.575, 0.325])
  g.add(tapa, respaldo, copias(new BoxGeometry(0.034, 1.05, 0.03), vertical, listones))

  const textura = concreto(o)
  textura.repeat.set(9, 5)
  const piso = new Mesh(new PlaneGeometry(22, 10), new MeshStandardMaterial({ map: textura, roughness: 0.55, envMapIntensity: 0.5, name: MATE }))
  piso.rotation.x = -Math.PI / 2
  piso.position.set(0, PISO, 5)
  piso.receiveShadow = true
  const pie = sombraContacto(kit, 3.6, 1, o ? 0.7 : 0.5)
  pie.position.set(0, PISO + 0.003, 0.3)
  g.add(piso, pie)

  /** Los objetos van a escala de la ventanilla, que mide un metro de ancho. */
  const poner = (x: Group | Mesh, px: number, pz: number, giro = 0, escala = 1.9, sombra = 0.3) => {
    const c = new Group().add(x)
    c.scale.setScalar(escala)
    c.position.set(px, alto, pz)
    c.rotation.y = giro
    g.add(c)
    if (!sombra) return
    const s = sombraContacto(kit, sombra * 1.5, sombra, o ? 0.7 : 0.5)
    s.position.set(px, alto + 0.002, pz + 0.01)
    g.add(s)
  }
  const [verde, morado, azul, cafe] = o ? ['#4d6b52', '#5d4d6b', '#465f78', '#76583f'] : ['#7fa886', '#9a84ad', '#7a9dbd', '#c09672']
  poner(fajos([verde, verde, verde], pal), -0.78, 0.25, 0.12)
  poner(fajos([morado, morado], pal), -0.46, 0.29, -0.08)
  poner(fajos([azul], pal), -0.6, 0.37, 0.3, 1.9, 0.2)
  poner(fajos([cafe], pal), -0.16, 0.27, 0.05, 1.9, 0.2)
  const plata = kit.acero
  const oro = new MeshStandardMaterial({ color: '#d3ac5a', metalness: 1, roughness: 0.3 })
  const moneda = new CylinderGeometry(0.0125, 0.0125, 0.0019, 28)
  const pila = (x: number, z: number, n: number): [number, number, number][] => Array.from({ length: n }, (_, i) => [x + Math.sin(i * 5 + x * 90) * 0.0006, 0.0011 + i * 0.0023, z])
  const monedas = new Group().add(
    copias(moneda, oro, [...pila(-0.03, 0, 15), ...pila(0, 0.008, 9), ...pila(0.046, 0.022, 1)]),
    copias(moneda, plata, [...pila(0.03, -0.004, 12), ...pila(0.012, 0.034, 5)]),
  )
  poner(monedas, 0.16, 0.29, 0, 2, 0.17)
  poner(datafono(kit, pal), 1.2, 0.25, -0.3, 1.9, 0.26)
  poner(mata(kit, pal), -1.24, 0.2, 0.4, 0.62, 0.26)

  const luz = aplique(kit, pal)
  luz.position.set(1.36, 0.42, 0)
  g.add(luz)
  return g
}
