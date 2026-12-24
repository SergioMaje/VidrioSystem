import { CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, Vector2, type BufferGeometry } from 'three'
import { azar, lienzo, MATE, sombraContacto, type Kit, type Paleta } from './materiales'
import { bloque, cilindro } from './piezas'
import { roble } from './texturas'

/** Tela tejida: hilos cruzados con pequeñas diferencias de grosor. */
const tejido = (rx: number, ry: number) => {
  const t = lienzo(256, 256, (c) => {
    const r = azar(41)
    c.fillStyle = '#e9e9e9'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 128; i++) {
      c.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.16})`
      c.fillRect(i * 2, 0, 1, 256)
      c.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.16})`
      c.fillRect(0, i * 2, 256, 1)
    }
  })
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(rx, ry)
  return t
}

const tela = (color: string, rx: number, ry: number, brillo = 0) => {
  const t = tejido(rx, ry)
  return new MeshStandardMaterial({ color, map: t, bumpMap: t, bumpScale: 0.6, roughness: 0.95, envMapIntensity: 0.45, side: DoubleSide, emissive: color, emissiveIntensity: brillo, name: MATE })
}

/** Mueve cada punto de una malla y rehace sus normales. */
function moldear<G extends BufferGeometry>(g: G, f: (x: number, y: number, z: number) => [number, number, number]): G {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i)))
  g.computeVertexNormals()
  return g
}

/** Cojín relleno: lleno al centro, delgado en la costura y con las puntas salidas. */
function cojin(w: number, h: number, d: number, m: MeshStandardMaterial) {
  const caras = [1, -1].map((s) => {
    const c = new Mesh(moldear(new PlaneGeometry(2, 2, 36, 28), (x, y) => {
      const lleno = ((1 - x ** 4) * (1 - y ** 4)) ** 0.55
      const arruga = Math.sin(x * 9 + y * 5) * 0.012 * lleno
      return [x * (w / 2) * (1 - 0.07 * (1 - y * y)), y * (h / 2) * (1 - 0.09 * (1 - x * x)), s * d * (lleno / 2 + arruga)]
    }), m)
    c.castShadow = c.receiveShadow = true
    return c
  })
  return new Group().add(...caras)
}

/** Cortina recogida: pliegues irregulares que se abren hacia el piso. */
function cortina(w: number, h: number, m: MeshStandardMaterial, semilla: number) {
  const c = new Mesh(moldear(new PlaneGeometry(1, 1, 150, 16), (u, v) => {
    const baja = 0.5 - v
    const pliegue = Math.sin(u * 47 + Math.sin(u * 11 + semilla) * 1.5 + baja * 0.5)
    return [u * w * (0.92 + baja * 0.12) + Math.sin(u * 23 + semilla) * 0.008 * baja, v * h, pliegue * (0.021 + 0.013 * baja)]
  }), m)
  c.castShadow = c.receiveShadow = true
  return c
}

/** Lengua de suegra en su matera. */
export function mata(kit: Kit, pal: Paleta) {
  const r = azar(9)
  const g = new Group()
  const barro = kit.pared(pal.oscuro ? '#8d8a85' : '#f1eee8', 3, 0.5)
  const matera = new Mesh(new LatheGeometry([[0, 0], [0.088, 0], [0.096, 0.008], [0.128, 0.215], [0.128, 0.228], [0.118, 0.228], [0.114, 0.2], [0, 0.2]].map(([x, y]) => new Vector2(x, y)), 64), barro)
  const tierra = cilindro(0.114, 0.01, kit.pared('#3b2c21', 6, 2), 40)
  tierra.position.y = 0.202
  matera.castShadow = matera.receiveShadow = true
  g.add(matera, tierra)
  const hoja = new MeshStandardMaterial({
    map: lienzo(128, 512, (c) => {
      c.fillStyle = '#4c7350'
      c.fillRect(0, 0, 128, 512)
      for (let i = 0; i < 120; i++) {
        const y = r() * 512
        c.strokeStyle = r() > 0.45 ? `rgba(30,60,42,${0.25 + r() * 0.4})` : `rgba(150,180,140,${0.12 + r() * 0.25})`
        c.lineWidth = 1 + r() * 4
        c.beginPath()
        for (let x = 0; x <= 128; x += 16) c.lineTo(x, y + r() * 9)
        c.stroke()
      }
      c.fillStyle = '#c9c277'
      c.fillRect(0, 0, 11, 512)
      c.fillRect(117, 0, 11, 512)
    }),
    roughness: 0.42, envMapIntensity: 0.6, side: DoubleSide, name: MATE,
  })
  for (let i = 0; i < 15; i++) {
    const alto = 0.42 + r() * 0.4
    const ancho = 0.05 + r() * 0.02
    const cae = 0.03 + r() * 0.15
    const vuelta = r() * 1.6 - 0.8
    const m = new Mesh(moldear(new PlaneGeometry(1, 1, 6, 18), (u, v) => {
      const t = v + 0.5
      const x = u * ancho * Math.min(1, 0.62 + t) * Math.sqrt(1 - t ** 5)
      const a = vuelta * t
      const hondo = u * u * 0.05
      return [x * Math.cos(a) - hondo * Math.sin(a), t * alto, x * Math.sin(a) + hondo * Math.cos(a) + cae * t * t]
    }), hoja)
    const giro = i * 2.4
    m.position.set(Math.sin(giro) * 0.055 * r(), 0.2, Math.cos(giro) * 0.055 * r())
    m.rotation.y = giro
    m.castShadow = m.receiveShadow = true
    g.add(m)
  }
  return g
}

/** Lo que rodea la ventana ya instalada: cortinas, banca con cojines, tapete y una mata. `piso` es la altura del suelo. */
export function sala(kit: Kit, pal: Paleta, piso: number): Group {
  const g = new Group()
  const o = pal.oscuro

  const lino = tela(o ? '#8c8880' : '#f3efe7', 5, 24, o ? 0.02 : 0.1)
  const alto = 1.04 - piso
  for (const s of [-1, 1]) {
    const c = cortina(0.46, alto - 0.03, lino, s)
    c.position.set(s * 1.08, piso + 0.012 + (alto - 0.03) / 2, 0.118)
    g.add(c)
    const remate = new Mesh(new SphereGeometry(0.02, 24, 16), kit.herraje)
    remate.position.set(s * 1.42, 1.04, 0.118)
    const soporte = cilindro(0.007, 0.118, kit.herraje, 16)
    soporte.rotation.x = Math.PI / 2
    soporte.position.set(s * 1.36, 1.04, 0.059)
    g.add(remate, soporte)
  }
  const varilla = cilindro(0.0105, 2.84, kit.herraje, 24)
  varilla.rotation.z = Math.PI / 2
  varilla.position.set(0, 1.04, 0.118)
  g.add(varilla)

  const madera = new MeshStandardMaterial({ map: roble(o), roughness: 0.5, envMapIntensity: 0.55, name: MATE })
  madera.map!.wrapS = madera.map!.wrapT = RepeatWrapping
  // En las patas la veta corre a lo largo.
  const deLado = madera.clone()
  deLado.map = roble(o)
  deLado.map.center.set(0.5, 0.5)
  deLado.map.rotation = Math.PI / 2
  deLado.map.wrapS = deLado.map.wrapT = RepeatWrapping
  deLado.map.repeat.set(0.25, 0.12)
  const asiento = bloque(1.42, 0.036, 0.37, madera, 0.012)
  asiento.position.set(0, piso + 0.352, 0.32)
  g.add(asiento)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pata = new Mesh(new CylinderGeometry(0.018, 0.011, 0.34, 24), deLado)
    pata.castShadow = pata.receiveShadow = true
    pata.position.set(sx * 0.6, piso + 0.168, 0.32 + sz * 0.125)
    pata.rotation.set(sz * -0.09, 0, sx * 0.09)
    const pie = sombraContacto(kit, 0.13, 0.12, o ? 0.8 : 0.55)
    pie.position.set(sx * 0.615, piso + 0.009, 0.32 + sz * 0.14)
    g.add(pata, pie)
  }
  const colchon = bloque(1.36, 0.05, 0.345, tela(o ? '#77736b' : '#e6dfd2', 16, 16), 0.022)
  colchon.position.set(0, piso + 0.395, 0.322)
  g.add(colchon)
  const cojines: [number, number, number, string, number][] = [
    [-0.47, 0.4, 0.232, o ? '#7d4f3b' : '#bd7a5c', 0.05],
    [-0.2, 0.33, 0.205, o ? '#84807a' : '#f2ede3', -0.07],
    [0.5, 0.36, 0.22, o ? '#3f5a58' : '#64857f', -0.04],
  ]
  cojines.forEach(([x, w, h, color, gira], i) => {
    const c = cojin(w, h, 0.115, tela(color, 4, 3))
    c.position.set(x, piso + 0.415 + h / 2, 0.245 + (i === 1 ? 0.075 : 0))
    c.rotation.set(-0.24, gira * 2, gira)
    g.add(c)
  })

  const tapete = new Mesh(new PlaneGeometry(2.3, 1.15), new MeshStandardMaterial({
    map: lienzo(1024, 512, (c) => {
      const r = azar(17)
      c.fillStyle = o ? '#4a4742' : '#cfc3ae'
      c.fillRect(0, 0, 1024, 512)
      c.fillStyle = o ? '#6a5a4b' : '#a5765a'
      for (const y of [34, 52, 442, 466]) c.fillRect(0, y, 1024, y === 34 || y === 466 ? 12 : 5)
      for (let y = 0; y < 512; y += 3) {
        c.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.09})`
        c.fillRect(0, y, 1024, 1)
      }
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.09)'
        c.fillRect(r() * 1024, r() * 512, 3 + r() * 5, 1)
      }
    }),
    roughness: 1, envMapIntensity: 0.3, name: MATE,
  }))
  tapete.rotation.x = -Math.PI / 2
  tapete.position.set(0, piso + 0.007, 0.8)
  tapete.receiveShadow = true
  const bajo = sombraContacto(kit, 1.9, 0.75, o ? 0.6 : 0.4)
  bajo.position.set(0, piso + 0.008, 0.34)
  g.add(tapete, bajo)

  const planta = mata(kit, pal)
  planta.position.set(1.17, piso, 0.4)
  planta.scale.setScalar(1.12)
  const pie = sombraContacto(kit, 0.5, 0.42, o ? 0.8 : 0.6)
  pie.position.set(1.17, piso + 0.009, 0.42)
  g.add(planta, pie)
  return g
}
