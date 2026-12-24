import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, RepeatWrapping, RingGeometry, TorusGeometry } from 'three'
import { azar, lienzo, MATE, sombraContacto, type Kit, type Paleta } from './materiales'
import { bloque, cilindro, lamina } from './piezas'
import { mata } from './sala'
import { roble } from './texturas'


/** Terrazo claro con piedritas de varios colores. */
export function terrazo(oscuro: boolean) {
  const t = lienzo(1024, 1024, (c) => {
    const r = azar(77)
    c.fillStyle = oscuro ? '#3b3e3e' : '#bfbab1'
    c.fillRect(0, 0, 1024, 1024)
    const tonos = oscuro ? ['#4a4d4d', '#3a4a45', '#5a4a40', '#1d1f20', '#6a6a66'] : ['#a9aaa5', '#6f8d82', '#c49a7c', '#8b8780', '#e6e2da']
    for (let i = 0; i < 1500; i++) {
      const x = r() * 1024
      const y = r() * 1024
      const a = 2 + r() ** 3 * 15
      const giro = r() * 6
      c.fillStyle = tonos[Math.floor(r() * tonos.length)]
      c.globalAlpha = 0.55 + r() * 0.4
      for (const dx of [0, x < 20 ? 1024 : -1024]) {
        c.beginPath()
        for (let k = 0; k < 6; k++) {
          const b = giro + k * 1.047
          const l = a * (0.6 + ((k * 7 + i) % 5) * 0.1)
          c.lineTo(x + dx + Math.cos(b) * l, y + Math.sin(b) * l * 0.8)
        }
        c.fill()
      }
    }
    c.globalAlpha = 1
  })
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** Regadera, barra y grifería en la pared enchapada. */
function ducha(kit: Kit) {
  const g = new Group()
  const m = kit.acero
  const barra = cilindro(0.013, 1.25, m, 24)
  barra.position.set(0, 0.18, 0.07)
  const brazo = cilindro(0.013, 0.42, m, 24)
  brazo.rotation.x = Math.PI / 2
  brazo.position.set(0, 0.8, 0.27)
  const codo = new Mesh(new TorusGeometry(0.001, 0.0135, 12, 16), m)
  codo.position.set(0, 0.8, 0.07)
  const plato = cilindro(0.16, 0.014, m, 56)
  plato.position.set(0, 0.735, 0.46)
  const cuello = cilindro(0.02, 0.055, m, 24)
  cuello.position.set(0, 0.768, 0.46)
  g.add(barra, brazo, codo, plato, cuello)
  for (const y of [0.62, -0.4]) {
    const s = cilindro(0.016, 0.07, m, 20)
    s.rotation.x = Math.PI / 2
    s.position.set(0, y, 0.035)
    g.add(s)
  }
  const mezclador = cilindro(0.024, 0.3, m, 32)
  mezclador.rotation.z = Math.PI / 2
  mezclador.position.set(0, -0.32, 0.07)
  g.add(mezclador)
  for (const x of [-0.17, 0.17]) {
    const perilla = cilindro(0.031, 0.05, m, 32)
    perilla.rotation.z = Math.PI / 2
    perilla.position.set(x, -0.32, 0.07)
    g.add(perilla)
  }
  return g
}

/** Repisa de vidrio con frascos. */
function repisa(kit: Kit, pal: Paleta) {
  const g = new Group()
  const tabla = bloque(0.62, 0.012, 0.15, kit.canto, 0.003)
  tabla.position.z = 0.075
  g.add(tabla)
  const frascos: [number, number, number, string][] = [[-0.2, 0.034, 0.17, '#7a4a28'], [-0.1, 0.034, 0.17, '#7a4a28'], [0.02, 0.04, 0.1, '#ece7dc'], [0.19, 0.045, 0.06, '#c98f74']]
  for (const [x, r, h, color] of frascos) {
    const f = cilindro(r, h, new MeshStandardMaterial({ color, roughness: 0.25 }), 32)
    f.position.set(x, 0.006 + h / 2, 0.075)
    g.add(f)
    if (h > 0.15) {
      const etiqueta = cilindro(r + 0.0006, h * 0.42, new MeshStandardMaterial({ color: pal.oscuro ? '#b5b1a8' : '#f4f1ea', roughness: 0.9, name: MATE }), 32)
      etiqueta.position.set(x, h * 0.45, 0.075)
      const bomba = cilindro(0.008, 0.045, kit.herraje, 16)
      bomba.position.set(x, h + 0.026, 0.075)
      const pico = bloque(0.014, 0.01, 0.05, kit.herraje, 0.003)
      pico.position.set(x, h + 0.048, 0.09)
      g.add(etiqueta, bomba, pico)
    }
  }
  return g
}

/** Nombre del espejo dentro del grupo, para poder quitarlo donde no cabe. */
export const ESPEJO = 'espejo'

/** Lo que amuebla el baño. `piso` es la altura del suelo y `pared` la profundidad del muro. */
export function bano(kit: Kit, pal: Paleta, piso: number, pared: number): Group {
  const g = new Group()
  const o = pal.oscuro
  const d = ducha(kit)
  d.position.set(2.75, 0.02, pared + 0.06)
  const r = repisa(kit, pal)
  r.position.set(3.55, -0.12, pared + 0.06)
  g.add(d, r)

  // Banco de roble con toallas dobladas, espejo redondo y una mata del lado seco.
  const madera = new MeshStandardMaterial({ map: roble(o), roughness: 0.5, envMapIntensity: 0.5, name: MATE })
  // En las patas la veta corre a lo largo.
  const alLargo = madera.clone()
  alLargo.map = roble(o)
  alLargo.map.center.set(0.5, 0.5)
  alLargo.map.rotation = Math.PI / 2
  alLargo.map.wrapS = alLargo.map.wrapT = RepeatWrapping
  alLargo.map.repeat.set(0.3, 0.1)
  const banco = new Group()
  const asiento = cilindro(0.2, 0.035, madera, 56)
  asiento.position.y = 0.46
  banco.add(asiento)
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5
    const pata = new Mesh(new CylinderGeometry(0.017, 0.012, 0.46, 20), alLargo)
    pata.position.set(Math.cos(a) * 0.145, 0.225, Math.sin(a) * 0.145)
    pata.rotation.set(Math.sin(a) * -0.12, 0, Math.cos(a) * 0.12)
    pata.castShadow = true
    banco.add(pata)
  }
  const toallas = o ? ['#8d877c', '#4f6b62', '#8d877c'] : ['#f3eee4', '#7fa295', '#f3eee4']
  toallas.forEach((color, i) => {
    const m = kit.pared(color, 8, 3)
    const t = bloque(0.27 - i * 0.012, 0.055, 0.2, m, 0.024)
    t.position.set(0, 0.507 + i * 0.056, 0)
    t.rotation.y = i * 0.07 - 0.05
    banco.add(t)
  })
  const sombra = sombraContacto(kit, 0.62, 0.55, o ? 0.8 : 0.55)
  sombra.position.y = 0.004
  banco.add(sombra)
  banco.position.set(-1.3, piso, pared + 0.36)
  g.add(banco)

  const espejo = new Group()
  // La luna refleja una sala clara con su ventana; el aro es de aluminio.
  const luna = lamina(0.72, 0.72, lienzo(512, 512, (c) => {
    c.beginPath(); c.arc(256, 256, 254, 0, 7); c.clip()
    const f = c.createLinearGradient(0, 0, 512, 512)
    f.addColorStop(0, o ? '#3b4144' : '#f2f5f5')
    f.addColorStop(0.55, o ? '#262b2e' : '#cbd6d6')
    f.addColorStop(1, o ? '#1b1f21' : '#aebcbc')
    c.fillStyle = f
    c.fillRect(0, 0, 512, 512)
    c.filter = 'blur(5px)'
    c.fillStyle = o ? 'rgba(255,214,160,.16)' : 'rgba(255,255,255,.75)'
    for (const [x, w] of [[120, 96], [236, 34]]) { c.beginPath(); c.moveTo(x + 90, -10); c.lineTo(x + w + 90, -10); c.lineTo(x + w - 90, 522); c.lineTo(x - 90, 522); c.fill() }
  }))
  luna.position.z = 0.016
  const aro = new Mesh(new TorusGeometry(0.36, 0.012, 20, 96), kit.aluminio)
  aro.position.z = 0.014
  aro.castShadow = true
  const bisel = new Mesh(new RingGeometry(0.335, 0.338, 96), new MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }))
  bisel.position.z = 0.018
  espejo.name = ESPEJO
  espejo.add(luna, aro, bisel)
  espejo.position.set(-1.3, 0.42, pared)
  g.add(espejo)

  const planta = mata(kit, pal)
  planta.scale.setScalar(0.85)
  planta.position.set(-0.8, piso, pared + 0.34)
  const pie = sombraContacto(kit, 0.42, 0.36, o ? 0.8 : 0.55)
  pie.position.set(-0.8, piso + 0.005, pared + 0.35)
  g.add(planta, pie)
  return g
}
