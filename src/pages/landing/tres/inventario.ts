import { Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three'
import { suavizar, tramo } from '../useAvanceScroll'
import { losa, perfil, seccionTubo, vidrio } from './geometria'
import { copiarAluminio, crearVidrio, sombraContacto } from './materiales'
import { encuadrarEnMarco, type Constructor } from './motor'
import { rotulo } from './papeles'
import { bodega, fieltro, local } from './bodega'
import { bloque, cilindro, lamina, sol } from './piezas'
import { banoDeLuz } from './texturas'

/** Pedazos de la lámina de 220 × 130 cm, con su centro sobre la mesa. */
const PEDAZOS = [
  { n: 'a', w: 0.82, h: 1.04, x: -0.69, z: 0.13, medida: '82 × 104' },
  { n: 'b', w: 0.82, h: 1.04, x: 0.13, z: 0.13, medida: '82 × 104' },
  { n: 'c', w: 0.56, h: 1.3, x: 0.82, z: 0, medida: '56 × 130' },
  { n: 'd', w: 1.64, h: 0.26, x: -0.28, z: -0.52, medida: '164 × 26' },
]
/** Los tres cortes, en el orden en que un vidriero los haría: de borde a borde. */
const CORTES = [
  { x0: 0.54, z0: 0.65, x1: 0.54, z1: -0.65 },
  { x0: -1.1, z0: -0.39, x1: 0.54, z1: -0.39 },
  { x0: -0.28, z0: 0.65, x1: -0.28, z1: -0.39 },
]
const PISO = -0.86
const MESA = 0.03
const PARED = -1.75

export const inventario: Constructor = (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.6 : 0.75
  const camara = new PerspectiveCamera(24, 1, 0.5, 40)
  const taller = new Group()
  escena.add(taller)
  taller.add(local(kit, pal, PISO, PARED, banoDeLuz(pal.oscuro, true)))
  const luz = sol(escena, pal, -2.4, 4.4, 2.8, 2.9, 1.9)
  luz.shadow.radius = 4

  // Mesa: estructura de aluminio, tapa y paño con cuadrícula.
  const pintura = new MeshStandardMaterial({ color: pal.oscuro ? '#454b51' : '#59636b', metalness: 0.35, roughness: 0.48 })
  const tapa = bloque(2.4, 0.045, 1.5, pintura, 0.008)
  tapa.position.y = -0.03
  const tela = new Mesh(losa(2.36, 1.46, 0.006, 0.006, 0.002), new MeshStandardMaterial({ map: fieltro(pal.oscuro), roughness: 0.96 }))
  tela.rotation.x = -Math.PI / 2
  tela.position.y = -0.004
  tela.receiveShadow = true
  taller.add(tapa, tela)
  for (const x of [-1.1, 1.1]) for (const z of [-0.65, 0.65]) {
    const pata = bloque(0.065, 0.8, 0.065, pintura)
    pata.position.set(x, -0.45, z)
    const nivel = cilindro(0.045, 0.02, kit.caucho)
    nivel.position.set(x, PISO + 0.01, z)
    taller.add(pata, nivel)
  }
  for (const z of [-0.65, 0.65]) {
    const larguero = bloque(2.14, 0.05, 0.04, pintura)
    larguero.position.set(0, -0.62, z)
    taller.add(larguero)
  }
  const sombra = sombraContacto(kit, 3.3, 2.3, pal.oscuro ? 0.6 : 0.26)
  sombra.position.y = PISO + 0.004
  taller.add(sombra)

  taller.add(bodega(kit, pal, PISO, PARED, pintura))

  // Estante de recortes: repisa con caucho y dos parales.
  const repisa = bloque(2.4, 0.045, 0.2, pintura)
  repisa.position.set(0, -0.03, -0.95)
  const caucho = bloque(2.36, 0.008, 0.15, kit.caucho, 0.002)
  caucho.position.set(0, -0.003, -0.95)
  taller.add(repisa, caucho)
  for (const x of [-1.17, 1.17]) {
    const paral = new Mesh(perfil(seccionTubo(0.05, 0.05, 0.003, 1), 1.55, false), kit.aluminio)
    paral.rotation.z = Math.PI / 2
    paral.position.set(x - 0.025, 0.72, -1.06)
    paral.castShadow = true
    taller.add(paral)
  }
  for (const y of [0.52, 1.02]) {
    const barra = bloque(2.3, 0.04, 0.035, kit.aluminioMate)
    barra.position.set(0, y, -1.07)
    taller.add(barra)
  }
  // Perfiles de aluminio recostados contra la pared, y láminas de vidrio en su caballete.
  const tonos = ['#e6e8ea', '#85827f', '#d8b98f', '#e6e8ea', '#85827f', '#f4f4f2']
  tonos.forEach((t, i) => {
    const m = copiarAluminio(kit.aluminio)
    m.color = new Color(t)
    const barra = new Mesh(perfil(seccionTubo(0.045, 0.06, 0.003, 2), 1.72 + (i % 3) * 0.1, false), m)
    barra.castShadow = barra.receiveShadow = true
    barra.rotation.set(0, 0, Math.PI / 2)
    const g = new Group()
    g.add(barra)
    g.rotation.x = -0.13
    g.position.set(1.5 + i * 0.085, PISO + 0.87 + (i % 3) * 0.05, -1.55)
    taller.add(g)
  })

  // La lámina llega parada y se acuesta sobre el paño.
  const material = crearVidrio(pal.oscuro ? '#7fb8aa' : '#8fbdb4', 0.2, 3)
  const bisagra = new Group()
  bisagra.position.set(0, MESA - 0.018, -0.65)
  taller.add(bisagra)
  const lamina3 = new Group()
  lamina3.position.z = 0.65
  bisagra.add(lamina3)
  // Mientras no se corta es una sola lámina, sin divisiones.
  const entera = vidrio(2.2, 1.3, 0.012, material, kit.canto)
  entera.castShadow = false
  entera.rotation.x = -Math.PI / 2
  lamina3.add(entera)
  const pedazos = PEDAZOS.map((d) => {
    const g = new Group()
    const v = vidrio(d.w - 0.002, d.h - 0.002, 0.012, material, kit.canto)
    v.castShadow = false
    const t = lamina(0.5, 0.125, rotulo(d.medida, '#ffffff', 'rgba(14,30,28,.72)'))
    t.position.z = 0.012
    g.add(v, t)
    lamina3.add(g)
    return { ...d, g, t }
  })
  const trazos = CORTES.map(() => {
    const m = bloque(1, 0.003, 0.008, new MeshStandardMaterial({ color: '#ffffff', emissive: new Color(pal.azul), emissiveIntensity: 1.6 }), 0.001)
    m.castShadow = false
    lamina3.add(m)
    return m
  })

  // Cortavidrio: rueda, cabeza de latón y mango. Va marcando cada línea.
  const cortador = new Group()
  const laton = new MeshStandardMaterial({ color: '#caa35a', metalness: 1, roughness: 0.28 })
  const rueda = cilindro(0.012, 0.004, kit.acero)
  rueda.rotation.x = Math.PI / 2
  rueda.position.y = 0.012
  const cabeza = bloque(0.024, 0.07, 0.02, laton, 0.005)
  cabeza.position.y = 0.052
  const mango = cilindro(0.017, 0.2, new MeshStandardMaterial({ color: '#0f5f9e', roughness: 0.35 }))
  mango.position.y = 0.185
  const tapon = cilindro(0.0175, 0.03, laton)
  tapon.position.y = 0.298
  cortador.add(rueda, cabeza, mango, tapon)
  const inclinado = new Group()
  inclinado.add(cortador)
  cortador.rotation.z = -0.42
  taller.add(inclinado)

  return {
    escena,
    camara,
    encuadrar(e) { encuadrarEnMarco(camara, e, 8, 3.25) },
    mover(p, raton) {
      const cae = suavizar(tramo(p, 0.02, 0.18))
      const marca = tramo(p, 0.24, 0.42)
      const corta = suavizar(tramo(p, 0.44, 0.54))
      const sube = suavizar(tramo(p, 0.62, 0.84))
      bisagra.rotation.x = -(1 - cae) * 1.36

      // Arco de los sobrantes: suben, se paran y quedan en la repisa.
      const arco = sube * (1 - sube)
      entera.visible = corta === 0
      pedazos.forEach(({ n, g, t, x, z, h }) => {
        const alza = n === 'c' || n === 'd' ? sube : 0
        let dx = 0
        let dy = 0
        let dz = 0
        if (n === 'a') { dx = corta * -0.05; dz = corta * 0.05 }
        if (n === 'b') { dx = corta * 0.02; dz = corta * 0.05 }
        if (n === 'c') { dx = corta * 0.09 - sube * 0.07; dy = sube * (h / 2 - 0.004) + arco * 1.5; dz = sube * -0.95 }
        if (n === 'd') { dx = corta * -0.03; dy = sube * (h / 2 - 0.004) + arco * 1.1; dz = corta * -0.05 + sube * -0.38 }
        g.position.set(x + dx, dy, z + dz)
        g.rotation.x = -Math.PI / 2 * (1 - alza) - alza * 0.1
        g.visible = corta > 0
        t.material.opacity = corta
        t.visible = corta > 0
      })

      const paso = Math.min(2, Math.floor(marca * 3))
      trazos.forEach((m, i) => {
        const c = CORTES[i]
        const hecho = tramo(marca, i / 3, (i + 0.82) / 3)
        m.visible = hecho > 0 && corta < 1
        const largo = Math.hypot(c.x1 - c.x0, c.z1 - c.z0) * hecho
        m.scale.set(Math.max(largo, 1e-3), 1, 1)
        m.rotation.y = c.x0 === c.x1 ? Math.PI / 2 : 0
        m.position.set(c.x0 + ((c.x1 - c.x0) * hecho) / 2, 0.008, c.z0 + ((c.z1 - c.z0) * hecho) / 2)
        ;(m.material as MeshStandardMaterial).emissiveIntensity = 1.6 * (1 - corta)
      })
      const c = CORTES[paso]
      const a = tramo(marca, paso / 3, (paso + 0.82) / 3)
      // Entre un corte y otro levanta la herramienta y la lleva al siguiente inicio.
      const vuela = paso < 2 ? suavizar(tramo(marca, (paso + 0.82) / 3, (paso + 1) / 3)) : 0
      const sig = CORTES[Math.min(2, paso + 1)]
      const entra = suavizar(tramo(p, 0.18, 0.24))
      const sale = suavizar(tramo(p, 0.42, 0.48))
      inclinado.visible = entra > 0 && sale < 1
      const cx = c.x0 + (c.x1 - c.x0) * a
      const cz = c.z0 + (c.z1 - c.z0) * a
      const lejos = (1 - entra) + sale
      inclinado.position.set(cx + (sig.x0 - cx) * vuela - lejos * 0.6, MESA - 0.012 + Math.sin(vuela * Math.PI) * 0.16 + lejos * 1.3, cz + (sig.z0 - cz) * vuela + lejos * 0.8)
      const rumbo = c.x0 === c.x1 ? Math.PI / 2 : 0
      const rumboSig = sig.x0 === sig.x1 ? Math.PI / 2 : 0
      inclinado.rotation.y = rumbo + (rumboSig - rumbo) * vuela + Math.PI

      // Vista de tres cuartos; al final se acerca un poco al estante.
      const giro = (-27 + raton.x * 3 + sube * 5) * Math.PI / 180
      const alza = (31 - sube * 8 - raton.y * 2) * Math.PI / 180
      camara.position.set(Math.sin(giro) * Math.cos(alza) * 8, Math.sin(alza) * 8, Math.cos(giro) * Math.cos(alza) * 8)
      camara.position.y += sube * 0.12
      camara.lookAt(0.06, 0.12 + sube * 0.14, -0.12)
    },
  }
}
