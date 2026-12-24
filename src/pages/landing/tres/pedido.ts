import { Color, DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, type Material } from 'three'
import { suavizar, tramo } from '../useAvanceScroll'
import { Marco, paredConVano, seccionTubo } from './geometria'
import { copiarAluminio, lienzo, MATE, sombraContacto } from './materiales'
import { encuadrarEnMarco, type Constructor } from './motor'
import { vinilo, type Vinilo } from './papeles'
import { bloque, cilindro, Hoja, lamina, sol, VentanaCorrediza } from './piezas'
import { cargarPaisaje } from './portada'
import { tablones } from './texturas'

const PUERTAS: Vinilo[] = [
  { titulo: 'Cotización', numero: 'COT-00128', valor: '$ 860.000', estado: 'Aprobada', color: 'verde' },
  { titulo: 'Anticipo', numero: 'Recibo RC-0042', valor: '$ 430.000', estado: 'Orden creada', color: 'verde' },
  { titulo: 'Taller', numero: 'Ventana corrediza', valor: '180 × 120 cm', estado: 'En producción', color: 'azul' },
  { titulo: 'Entrega', numero: 'Saldo pagado', valor: '$ 430.000', estado: 'Lista', color: 'verde' },
]
const TRAMO = 0.235
const CUARTO = 3.4
const LEJOS = 3.3
const PISO = -1.13
const TECHO = 4.4
/** Pared donde queda instalada la ventana, y lo que avanza la cámara en el último cuarto. */
const FINAL = -CUARTO * 3 - 4.9

/** Manija de barra: tubo de acero separado del marco por dos apoyos, y el cilindro de la llave. */
function manija(acero: Material, negro: Material) {
  const g = new Group()
  const barra = cilindro(0.0125, 0.86, acero, 32)
  barra.position.z = 0.062
  g.add(barra)
  for (const y of [-0.31, 0.31]) {
    const apoyo = cilindro(0.008, 0.062, acero, 20)
    apoyo.rotation.x = Math.PI / 2
    apoyo.position.set(0, y, 0.031)
    const roseta = cilindro(0.017, 0.006, acero, 32)
    roseta.rotation.x = Math.PI / 2
    roseta.position.set(0, y, 0.004)
    g.add(apoyo, roseta)
  }
  const chapa = cilindro(0.015, 0.008, acero, 32)
  chapa.rotation.x = Math.PI / 2
  chapa.position.set(0, -0.5, 0.004)
  const ojo = bloque(0.0035, 0.012, 0.002, negro, 0.0005)
  ojo.position.set(0, -0.5, 0.009)
  g.add(chapa, ojo)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** Bisagra de tres nudos con su pasador. */
function bisagra(acero: Material, negro: Material) {
  const g = new Group()
  g.add(cilindro(0.0065, 0.122, negro, 16))
  for (const y of [-0.04, 0, 0.04]) {
    const nudo = cilindro(0.0095, 0.037, acero, 24)
    nudo.position.y = y
    g.add(nudo)
  }
  return g
}

/** Luz de techo que baña la pared y se apaga hacia el piso y los lados. */
const banoDeLuz = (oscuro: boolean) => lienzo(512, 512, (c) => {
  const s = c.createLinearGradient(0, 0, 0, 512)
  const n = oscuro ? '0,0,0' : '38,46,54'
  s.addColorStop(0, `rgba(${n},.05)`)
  s.addColorStop(0.55, `rgba(${n},.03)`)
  s.addColorStop(0.93, `rgba(${n},.17)`)
  s.addColorStop(1, `rgba(${n},.36)`)
  c.fillStyle = s
  c.fillRect(0, 0, 512, 512)
  const l = c.createRadialGradient(256, 60, 10, 256, 150, 250)
  l.addColorStop(0, `rgba(255,246,230,${oscuro ? 0.17 : 0.6})`)
  l.addColorStop(1, 'rgba(255,246,230,0)')
  c.fillStyle = l
  c.fillRect(0, 0, 512, 512)
})

/** Reflejo de una ventana en el vidrio: dos franjas inclinadas que se desvanecen. */
const destello = () => lienzo(512, 1024, (c) => {
  const g = c.createLinearGradient(0, 0, 0, 1024)
  g.addColorStop(0, 'rgba(255,255,255,.5)')
  g.addColorStop(0.75, 'rgba(255,255,255,0)')
  c.fillStyle = g
  for (const [a, b] of [[250, 420], [446, 482]]) {
    c.beginPath(); c.moveTo(a, 0); c.lineTo(b, 0); c.lineTo(b - 330, 1024); c.lineTo(a - 330, 1024); c.fill()
  }
})

/** Un recorrido de cuartos: cada puerta es un paso y detrás de la última está la ventana instalada. */
export const pedido: Constructor = async (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.55 : 0.72
  // Lo que se ve por el vidrio más allá del cuarto siguiente: nunca un hueco negro.
  escena.background = new Color(pal.oscuro ? '#1b1e21' : '#dfe2e3')
  const camara = new PerspectiveCamera(44, 1, 0.08, 60)

  const madera = tablones(pal.oscuro)
  const piso = new Mesh(new PlaneGeometry(16, 26), new MeshStandardMaterial({ map: madera, roughness: 0.5, bumpMap: madera, bumpScale: 0.35, envMapIntensity: 0.5, name: MATE }))
  piso.rotation.x = -Math.PI / 2
  piso.position.set(0, PISO, -8)
  piso.receiveShadow = true
  const techo = new Mesh(new PlaneGeometry(16, 26), kit.pared(pal.oscuro ? '#1c1f22' : '#eeefef', 4))
  techo.rotation.x = Math.PI / 2
  techo.material.emissive = new Color(pal.oscuro ? '#0c0d0e' : '#5c5e60')
  techo.position.set(0, TECHO, -8)
  escena.add(piso, techo)

  const luz = sol(escena, pal, -2.2, 3.2, 3.4, 5, 1.6)
  luz.shadow.radius = 5
  // Al final el sol queda detrás del muro: esta luz sin sombra hace el rebote de la sala.
  const rebote = new DirectionalLight('#ffffff', 0)
  escena.add(rebote, rebote.target)

  const tonos = pal.oscuro ? ['#31363c', '#2d3339', '#34373a', '#2e3238'] : ['#c9d6dc', '#c8d7cf', '#e0d3c1', '#d3cfd9']
  const muro = (z: number, color: string, vano: { x: number; y: number; w: number; h: number }) => {
    const g = new Group()
    const pared = new Mesh(paredConVano(16, TECHO - PISO, { ...vano, y: vano.y - (TECHO + PISO) / 2 }, 0.14), kit.pared(color, 0.5, 0.6))
    pared.position.y = (TECHO + PISO) / 2
    pared.castShadow = pared.receiveShadow = true
    g.add(pared)
    g.position.z = z
    escena.add(g)
    return g
  }
  const zocalo = (g: Group, x0: number, x1: number) => {
    const z = bloque(x1 - x0, 0.09, 0.014, kit.pared(pal.oscuro ? '#3a3f44' : '#f3f4f4', 1, 0.1), 0.003)
    z.position.set((x0 + x1) / 2, PISO + 0.045, 0.007)
    g.add(z)
  }

  const esmerilado = kit.esmerilado.clone()
  esmerilado.roughness = 0.52
  const velo = new MeshBasicMaterial({ color: pal.oscuro ? '#15191c' : '#ffffff', transparent: true, opacity: pal.oscuro ? 0.42 : 0.4, depthWrite: false, toneMapped: false })
  // Aluminio anodizado grafito: recorta la puerta contra la pared clara. De noche va al natural.
  const anodizado = copiarAluminio(kit.aluminio)
  if (!pal.oscuro) anodizado.color.set('#85827f')
  const kitPuerta = { ...kit, aluminio: anodizado }
  const bano = banoDeLuz(pal.oscuro)
  const brillo = destello()
  const tapete = kit.pared(pal.oscuro ? '#15171a' : '#4d5257', 8, 1.6)
  const puertas = PUERTAS.map((d, i) => {
    const g = muro(-CUARTO * i, tonos[i], { x: 0, y: -0.0, w: 1.13, h: 2.258 })
    zocalo(g, -8, -0.6)
    zocalo(g, 0.6, 8)
    const marco = new Marco(seccionTubo(0.042, 0.16, 0.003, 2), anodizado, 1.16, 2.26)
    marco.position.z = -0.065
    g.add(marco)
    const eje = new Group()
    eje.position.set(0.536, 0, 0)
    const hoja = new Hoja(kitPuerta, 1.068, 2.168, 0.056, 0.045, esmerilado)
    hoja.position.x = -0.536
    const pelicula = new Mesh(new PlaneGeometry(0.956, 2.056), velo)
    pelicula.position.z = 0.005
    const letras = lamina(0.9, 1.1, vinilo(d, pal))
    letras.position.set(0.035, 0.24, 0.008)
    const reflejo = lamina(0.956, 2.056, brillo)
    reflejo.material.opacity = pal.oscuro ? 0.14 : 0.6
    reflejo.position.z = 0.0065
    const barra = manija(kit.acero, kit.herraje)
    barra.position.set(-0.506, -0.08, 0.022)
    hoja.add(pelicula, reflejo, letras, barra)
    eje.add(hoja)
    for (const y of [0.8, 0, -0.8]) {
      const b = bisagra(kit.acero, kit.herraje)
      b.position.set(0.003, y, 0.027)
      eje.add(b)
    }
    g.add(eje)
    const luzPared = lamina(9, TECHO - PISO, bano)
    luzPared.position.set(0, (TECHO + PISO) / 2, 0.003)
    luzPared.renderOrder = 1
    const pie = sombraContacto(kit, 1.7, 0.5, pal.oscuro ? 0.7 : 0.5)
    pie.position.set(0, PISO + 0.003, 0.06)
    const alfombra = bloque(1.02, 0.012, 0.5, tapete, 0.005)
    alfombra.position.set(0, PISO + 0.007, 0.42)
    alfombra.receiveShadow = true
    g.add(luzPared, pie, alfombra)
    // Riel de luz en el techo de cada cuarto.
    const tubo = new Mesh(new PlaneGeometry(2.6, 0.05), new MeshBasicMaterial({ color: pal.oscuro ? '#ffe8c8' : '#ffffff', toneMapped: false }))
    tubo.rotation.x = Math.PI / 2
    tubo.position.set(0, TECHO - 0.004, 1.5)
    g.add(tubo)
    return { g, eje }
  })

  // El último cuarto: la ventana ya instalada y la luz que entra por ella.
  const fin = muro(FINAL, tonos[1], { x: 0, y: 0.17, w: 1.77, h: 1.17 })
  zocalo(fin, -8, 8)
  const instalada = new VentanaCorrediza(kit)
  instalada.position.set(0, 0.17, 0.0)
  const alfeizar = bloque(1.96, 0.035, 0.2, kit.pared(pal.oscuro ? '#4a4f55' : '#f0f0ee', 1, 0.2), 0.006)
  alfeizar.position.set(0, -0.447, 0.06)
  fin.add(instalada, alfeizar)
  const mapa = await cargarPaisaje(pal.oscuro)
  const { razon, horizonte, centro } = mapa.userData
  const afuera = new Mesh(new PlaneGeometry(8.5 * razon, 8.5), new MeshBasicMaterial({ map: mapa, toneMapped: false }))
  if (pal.oscuro) afuera.material.color.setRGB(0.86, 0.86, 0.9)
  afuera.position.set((0.5 - centro) * 8.5 * razon, 0.3 + (0.5 - horizonte) * 8.5, -7)
  fin.add(afuera)
  // Un mueble bajo con una matera: da la escala de una sala.
  const roble = new MeshStandardMaterial({ map: madera, color: pal.oscuro ? '#c9a37d' : '#e4c39d', roughness: 0.55 })
  const banca = bloque(1.5, 0.05, 0.36, roble, 0.01)
  banca.position.set(0.1, PISO + 0.4, 0.3)
  fin.add(banca)
  for (const x of [-0.55, 0.75]) for (const z of [0.18, 0.42]) {
    const pata = bloque(0.03, 0.38, 0.03, kit.herraje, 0.004)
    pata.position.set(x, PISO + 0.19, z)
    fin.add(pata)
  }
  const cojin = bloque(0.62, 0.1, 0.34, kit.pared(pal.oscuro ? '#50606a' : '#8fa8b0', 6, 1.4), 0.045)
  cojin.position.set(-0.28, PISO + 0.475, 0.3)
  fin.add(cojin)
  // La banca tapa la luz de la ventana: sombra ancha bajo el asiento y una corta en cada pata.
  const bajo = sombraContacto(kit, 2, 0.95, pal.oscuro ? 0.7 : 0.42)
  bajo.position.set(0.1, PISO + 0.003, 0.36)
  fin.add(bajo)
  for (const x of [-0.55, 0.75]) for (const z of [0.18, 0.42]) {
    const pie = sombraContacto(kit, 0.13, 0.13, pal.oscuro ? 0.8 : 0.6)
    pie.position.set(x, PISO + 0.004, z + 0.008)
    fin.add(pie)
  }

  return {
    escena,
    camara,
    exposicion: 1,
    encuadrar(e) { encuadrarEnMarco(camara, e, LEJOS, 2.62) },
    mover(p, raton) {
      let avance = 0
      puertas.forEach(({ eje }, k) => {
        const desde = k * TRAMO
        avance += suavizar(tramo(p, desde + 0.12, desde + TRAMO)) * (k < 3 ? CUARTO : -FINAL - CUARTO * 3 - 0.55)
        eje.rotation.y = (suavizar(tramo(p, desde + 0.055, desde + 0.17)) * 104 * Math.PI) / 180
      })
      const z = LEJOS - avance
      // Solo se dibujan el cuarto en que se está y el que se ve por la puerta.
      puertas.forEach(({ g }, k) => { g.visible = z > -CUARTO * k + 0.02 && z < -CUARTO * k + LEJOS + CUARTO * 1.25 })
      fin.visible = z < -CUARTO * 2 + LEJOS + 0.4
      const llega = suavizar(tramo(p, 0.72, 0.9))
      // Al final el sol entra de afuera: la sombra de la ventana cae en el piso.
      luz.position.set(-2.2 + llega * 4.6, 3.2 + llega * 0.2, z + 0.1 - llega * 9)
      luz.target.position.set(llega * -0.4, -0.2 - llega * 0.8, z - LEJOS + llega * 0.7)
      luz.intensity = (1.6 + llega * 2.6) * (pal.oscuro ? 0.6 : 1)
      rebote.intensity = llega * (pal.oscuro ? 0.4 : 1.15)
      rebote.position.set(-1.5, 1.4, z + 1)
      rebote.target.position.set(0, 0, z - LEJOS)
      camara.position.set(raton.x * 0.09, 0.05 - raton.y * 0.05, z)
      camara.rotation.set(raton.y * -0.012, raton.x * -0.022, 0)
    },
  }
}
