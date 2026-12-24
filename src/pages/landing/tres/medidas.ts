import { BoxGeometry, Color, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, SRGBColorSpace, Vector2, type Material } from 'three'
import { roble } from './texturas'
import { suavizar, tramo } from '../useAvanceScroll'
import { losa, Marco, seccionHoja, seccionTubo, tirador, vidrio } from './geometria'
import { copiarAluminio, crearEspejo, crearVidrio, lienzo, MATE, sombraContacto, type Kit, type Paleta } from './materiales'
import { encuadrarEnMarco, enVertical, type Constructor, type Encuadre } from './motor'
import { chapaElegida, hojaCotizacion, OPCIONES, pantallaChat, respuestaChat } from './papeles'
import { bloque, ciclorama, cilindro, Cota, lamina, sol, VentanaCorrediza } from './piezas'
import { cargarPaisaje, type Paisaje } from './ciudad'
import { acabado, ACABADO_INICIAL, medidas } from './puente'

const PISO = -1.02
const MESA = PISO + 0.07
const GIROS = [0.17, 0.27, 0.37, 0.47]
const MEDIO_GIRO = 0.036
const REPOSO = -20
/** Color del fondo con cada producto: ventana, puerta, división y espejo. */
const FONDOS = {
  claro: ['#c2d0d8', '#d9cbb9', '#bfd0c8', '#cdc8cf'],
  oscuro: ['#27343d', '#3a3026', '#24362f', '#352c36'],
}
/** Una unidad de la hoja de cotización (84 × 124) en metros. */
const V = 0.0112

function puerta(kit: Kit) {
  const g = new Group()
  g.add(new Marco(seccionTubo(0.05, 0.1, 0.0025, 2), kit.aluminio, 0.95, 2.1))
  const hoja = new Marco(seccionHoja(0.07, 0.045), kit.aluminio, 0.84, 1.99)
  const cristal = vidrio(0.7, 1.18, 0.006, kit.vidrio, kit.canto)
  cristal.position.y = 0.335
  const travesano = bloque(0.7, 0.07, 0.045, kit.aluminio)
  travesano.position.y = -0.285
  g.add(hoja, cristal, travesano)
  // Tablero de lamas en la parte de abajo.
  for (let i = 0; i < 7; i++) {
    const lama = bloque(0.7, 0.083, 0.02, kit.aluminioMate, 0.006)
    lama.position.y = -0.365 - i * 0.087
    g.add(lama)
  }
  const placa = bloque(0.036, 0.2, 0.006, kit.herraje, 0.006)
  placa.position.set(0.385, -0.05, 0.026)
  const eje = cilindro(0.01, 0.05, kit.herraje)
  eje.rotation.x = Math.PI / 2
  eje.position.set(0.385, -0.02, 0.05)
  const manija = bloque(0.13, 0.018, 0.016, kit.herraje, 0.007)
  manija.position.set(0.33, -0.02, 0.075)
  g.add(placa, eje, manija)
  for (const y of [0.75, 0, -0.75]) {
    const bisagra = cilindro(0.011, 0.1, kit.herraje)
    bisagra.position.set(-0.425, y, 0.052)
    g.add(bisagra)
  }
  return g
}

function division(kit: Kit) {
  const g = new Group()
  const arriba = bloque(1.4, 0.04, 0.05, kit.aluminio)
  arriba.position.y = 0.93
  const abajo = bloque(1.4, 0.03, 0.07, kit.aluminio)
  abajo.position.y = -0.935
  g.add(arriba, abajo)
  for (const [x, z] of [[-0.33, -0.018], [0.33, 0.018]]) {
    const hoja = vidrio(0.74, 1.83, 0.008, kit.vidrio, kit.canto)
    hoja.position.set(x, 0.0, z)
    g.add(hoja)
    for (const dx of [-0.24, 0.24]) {
      const rodacho = cilindro(0.024, 0.014, kit.acero)
      rodacho.rotation.x = Math.PI / 2
      rodacho.position.set(x + dx, 0.885, z + 0.014)
      g.add(rodacho)
    }
  }
  const toallero = tirador(0.44, kit.acero, 0.05)
  toallero.position.set(0.06, 0, 0.022)
  g.add(toallero)
  return g
}

function espejo(kit: Kit, luna: Material) {
  const g = new Group()
  const bisel = new MeshStandardMaterial({ color: '#dcebec', metalness: 1, roughness: 0.09 })
  const cuerpo = new Mesh(new BoxGeometry(0.9, 0.7, 0.006), kit.canto)
  cuerpo.castShadow = true
  // El bisel es una cara inclinada de verdad: por eso cambia de brillo al girar.
  const cara = new Mesh(losa(0.9, 0.7, 0.012, 0.002, 0.001), [luna, bisel])
  const borde = new Marco({ contorno: seccionTubo(0.022, 0.0125, 0.0004, 1).contorno.map((p) => { const q = p.clone(); if (q.y > 0 && q.x > -0.011) q.y -= 0.008; return q }), camaras: [] }, bisel, 0.9, 0.7)
  borde.position.z = 0.0008
  g.add(cuerpo, cara, borde)
  for (const x of [-0.3, 0.3]) {
    const pata = bloque(0.03, 0.05, 0.05, kit.acero, 0.006)
    pata.position.set(x, -0.345, 0)
    g.add(pata)
  }
  return g
}

function papel(i: number, pal: Paleta, ciudad: Paisaje) {
  const mapa = hojaCotizacion(OPCIONES[i], ciudad)
  const g = new Group()
  const hoja = new Mesh(losa(84 * V, 124 * V, 0.006, 4 * V, 0.0012, 8), new MeshStandardMaterial({ map: mapa, color: new Color('#f4f4f3'), emissive: new Color('#ffffff'), emissiveMap: mapa, emissiveIntensity: pal.oscuro ? 0.12 : 0.3, roughness: 0.85, envMapIntensity: 0.34, name: MATE }))
  hoja.castShadow = true
  // La misma hoja como imagen en pantalla: brilla sola y no recibe la luz del estudio.
  const imagen = new Mesh(hoja.geometry, new MeshBasicMaterial({ map: mapa, toneMapped: false, transparent: true, opacity: 0 }))
  imagen.position.z = 0.0006
  imagen.renderOrder = 4
  g.add(hoja, imagen)
  return { g, hoja, imagen }
}

function telefono(kit: Kit, pal: Paleta) {
  const g = new Group()
  const cuerpo = new Mesh(losa(104 * V, 200 * V, 0.085, 16 * V, 0.014, 12), new MeshStandardMaterial({ color: pal.oscuro ? '#74797f' : '#34373a', metalness: 1, roughness: 0.3 }))
  cuerpo.castShadow = true
  const borde = new Mesh(losa(102 * V, 198 * V, 0.004, 15 * V, 0.001, 12), new MeshStandardMaterial({ color: '#050506', roughness: 0.18 }))
  borde.position.z = 0.042
  const pantalla = new Mesh(losa(97 * V, 193 * V, 0.002, 12.6 * V, 0.0004, 12), undefined)
  pantalla.material = lamina(1, 1, pantallaChat(pal), false).material
  pantalla.position.z = 0.045
  const isla = new Mesh(losa(24 * V, 6.6 * V, 0.001, 3.2 * V, 0.0002, 8), new MeshStandardMaterial({ color: '#000', roughness: 0.3 }))
  isla.position.set(0, 90 * V, 0.0475)
  const respuesta = lamina(97 * V, 40 * V, respuestaChat(pal))
  respuesta.position.set(0, -70 * V, 0.048)
  // El vidrio de la pantalla: apenas un reflejo que se corre con el teléfono.
  const reflejo = crearVidrio('#ffffff', 0, pal.oscuro ? 0.7 : 0.35)
  reflejo.roughness = 1
  const cristal = new Mesh(losa(97 * V, 193 * V, 0.001, 12.6 * V, 0.0002, 12), reflejo)
  cristal.position.z = 0.082
  cristal.renderOrder = 6
  for (const [y, h] of [[40, 16], [18, 12]]) {
    const boton = bloque(0.01, h * V, 0.026, kit.aluminioMate, 0.004)
    boton.position.set(52 * V, y * V, 0)
    g.add(boton)
  }
  g.add(cuerpo, borde, pantalla, isla, respuesta, cristal)
  return { g, respuesta }
}

/** De las medidas a la cotización en el chat: la ventana crece, gira, se desarma y llega al celular. */
export const medidas3D: Constructor = async (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.7 : 0.8
  const camara = new PerspectiveCamera(24, 1, 0.5, 40)
  const fondo = kit.pared(pal.pared, 1, 0.35)
  escena.add(ciclorama(fondo, PISO, -2.3))
  const neutro = new Color(pal.pared)
  const fondos = FONDOS[pal.oscuro ? 'oscuro' : 'claro'].map((c) => new Color(c))
  sol(escena, pal, -2.6, 3.6, 3.6, 2.6, 1.75)

  // La base: tapa de roble con aro de aluminio, sobre un zócalo negro que la separa del piso.
  const plato = cilindro(1, 0.052, new MeshStandardMaterial({ map: roble(pal.oscuro), roughness: 0.6, envMapIntensity: 0.5, name: MATE }), 128)
  plato.position.y = PISO + 0.044
  plato.rotation.y = 0.5
  const anillo = new Mesh(new LatheGeometry([[0.998, 0.022], [1.022, 0.022], [1.026, 0.026], [1.026, 0.064], [1.022, 0.0685], [1.002, 0.0685], [0.998, 0.066]].map(([x, y]) => new Vector2(x, y)), 128), kit.aluminioMate)
  anillo.position.y = PISO
  anillo.castShadow = anillo.receiveShadow = true
  const aro = cilindro(0.95, 0.022, kit.herraje, 96)
  aro.position.y = PISO + 0.011
  const contacto = sombraContacto(kit, 2.9, 2.9, pal.oscuro ? 0.75 : 0.5)
  contacto.position.y = PISO + 0.004
  const tarima = new Group()
  tarima.add(plato, anillo, aro, contacto)
  escena.add(tarima)

  const giro = new Group()
  giro.position.y = MESA
  escena.add(giro)

  const ciudad = await cargarPaisaje(pal.oscuro)
  // Materiales propios: el color que escoge el visitante no toca las ventanas de las otras escenas.
  const aluminio = copiarAluminio(kit.aluminio)
  const cristal = crearVidrio('#8fb9b6', 0.11, 3)
  const ventana = new VentanaCorrediza({ ...kit, aluminio, vidrio: cristal })
  /** Deja `material` entre el acabado del ejemplo y el que escogió el visitante; devuelve el cuarto valor. */
  const tenir = (que: 'vidrio' | 'aluminio', material: MeshStandardMaterial, parte: number) => {
    const base = ACABADO_INICIAL[que]
    const suyo = acabado[que] ?? base
    const [r, g, b, x] = base.map((n, i) => n + (suyo[i] - n) * parte)
    material.color.setRGB(r, g, b, SRGBColorSpace)
    return x
  }
  const nuevaCota = (vertical: boolean) => new Cota(pal, vertical, (d) => lienzo(512, 128, d))
  const otros = [
    { cuerpo: puerta(kit), w: 0.95, h: 2.1, escala: 0.84 },
    { cuerpo: division(kit), w: 1.4, h: 1.9, escala: 0.9 },
    { cuerpo: espejo(kit, crearEspejo(ciudad, pal.oscuro)), w: 0.9, h: 0.7, escala: 1.75 },
  ]
  const productos = [{ cuerpo: ventana as Group, w: 1.8, h: 1.2, escala: 1.16 }, ...otros].map((p) => {
    const g = new Group()
    g.scale.setScalar(p.escala)
    p.cuerpo.position.y = p.h / 2 + 0.002
    const ancho = nuevaCota(false)
    const alto = nuevaCota(true)
    const cotas = new Group()
    cotas.add(ancho, alto)
    const sombra = sombraContacto(kit, p.w * 1.14, 0.34, 0.75)
    sombra.position.y = 0.003
    g.add(p.cuerpo, cotas, sombra)
    giro.add(g)
    return { ...p, g, ancho, alto, cotas, sombra }
  })

  const papeles = new Group()
  papeles.position.set(0, 0.02, 0.55)
  const [{ g: centro, hoja: elegida, imagen }, { g: izquierda }, { g: derecha }] = [0, 1, 2].map((i) => papel(i, pal, ciudad))
  // Las laterales giran por el canto que las une a la del centro, como un biombo.
  const bisagraI = new Group()
  const bisagraD = new Group()
  izquierda.position.x = -42 * V
  derecha.position.x = 42 * V
  bisagraI.add(izquierda)
  bisagraD.add(derecha)
  const chapa = lamina(13 * V, 13 * V, chapaElegida())
  chapa.position.set(32 * V, 52 * V, 0.008)
  chapa.renderOrder = 5
  centro.add(chapa)
  const cel = telefono(kit, pal)
  papeles.add(centro, bisagraI, bisagraD, cel.g)
  const piso = sombraContacto(kit, 1.7, 0.9, 0)
  piso.position.set(0.05, PISO + 0.005, 0.5)
  escena.add(papeles, piso)

  /** En vertical, píxeles que sube la escena cuando se van los controles del primer paso y queda el hueco. */
  let hueco = 0
  let encuadre: Encuadre

  return {
    escena,
    camara,
    encuadrar(e) {
      encuadre = e
      hueco = enVertical(e) ? e.h * 0.09 : 0
      encuadrarEnMarco(camara, e, 6.6, 2.62)
    },
    mover(p, raton) {
      // 1. Crece hasta la medida escrita (o la que escogió el visitante, mientras sigue en este paso).
      const crece = suavizar(tramo(p, 0.005, 0.06))
      const suya = medidas.tocadas ? 1 - suavizar(tramo(p, 0.12, 0.134)) : 0
      const cmW = 180 * (0.6 + crece * 0.4) * (1 - suya) + medidas.ancho * suya
      const cmH = 120 * (0.65 + crece * 0.35) * (1 - suya) + medidas.alto * suya

      // 2. Un producto se va de canto y el siguiente llega.
      let visible = 0
      let angulo = REPOSO
      GIROS.forEach((c, i) => {
        const t = tramo(p, c - MEDIO_GIRO, c + MEDIO_GIRO)
        if (t <= 0) return
        const s = suavizar(t)
        visible = s < 0.5 ? i : i + 1
        angulo = s < 0.5 ? REPOSO + (90 - REPOSO) * s * 2 : -90 + (90 + REPOSO) * (s - 0.5) * 2
      })
      visible %= 4
      // El fondo cambia mientras el producto está de canto, y vuelve a neutro para las cotizaciones.
      fondo.color.copy(fondos[0])
      GIROS.forEach((c, i) => fondo.color.lerp(fondos[(i + 1) % 4], suavizar(tramo(p, c - MEDIO_GIRO, c + MEDIO_GIRO))))
      fondo.color.lerp(neutro, suavizar(tramo(p, 0.72, 0.79)))

      // 3. Se desarma y se vuelve a armar.
      const separa = suavizar(tramo(p, 0.52, 0.6)) - suavizar(tramo(p, 0.69, 0.745))
      const guarda = suavizar(tramo(p, 0.73, 0.77))
      const quieto = 1 - guarda

      if (visible === 0) {
        ventana.medir(cmW / 100, cmH / 100)
        aluminio.metalness = tenir('aluminio', aluminio, suya)
        cristal.opacity = tenir('vidrio', cristal, suya)
        ventana.separar(separa)
      }
      productos.forEach((q, i) => {
        q.g.visible = i === visible && guarda < 1
        if (!q.g.visible) return
        const w = i ? q.w : cmW / 100
        const h = i ? q.h : cmH / 100
        if (!i) q.cuerpo.position.y = h / 2 + 0.002 + separa * 0.26
        q.cotas.visible = (p < 0.505) && separa === 0
        const t = 1 / q.escala
        q.ancho.poner(w, w * 100, 0, h + 0.13 * t, t * 1.1)
        q.alto.poner(h, h * 100, -w / 2 - 0.13 * t, h / 2, t * 1.1)
        ;(q.sombra.material as { opacity: number }).opacity = 0.75 * (1 - separa) * quieto
      })
      giro.rotation.y = ((angulo - separa * 18) * Math.PI / 180 + raton.x * 0.06) * quieto
      // 4. Encoge hasta caber en el dibujo de la hoja.
      const s = 1 - guarda * (1 - (0.7 * V * 100) / (1.8 * 1.16))
      giro.scale.setScalar(s)
      giro.position.set(0, MESA * quieto + (0.02 + 20.2 * V - 0.6 * 1.16 * s) * guarda, 0.56 * guarda)
      // La plataforma baja al piso y les deja el sitio a las hojas.
      tarima.position.y = -0.12 * suavizar(tramo(p, 0.745, 0.79))
      tarima.visible = p < 0.79

      const hoja = suavizar(tramo(p, 0.752, 0.772))
      const biombo = suavizar(tramo(p, 0.777, 0.825))
      const elige = suavizar(tramo(p, 0.84, 0.885))
      const chat = suavizar(tramo(p, 0.88, 0.95))
      const llega = suavizar(tramo(p, 0.95, 0.975))
      // Abiertas, las tres hojas ocupan más que el recuadro: se alejan un poco mientras tanto.
      papeles.scale.setScalar(0.96 - 0.1 * biombo * (1 - chat) - 0.08 * chat)
      papeles.position.y = 0.02 + 0.07 * chat
      papeles.rotation.y = raton.x * 0.08 - 0.2 * chat
      papeles.rotation.x = raton.y * 0.04
      centro.visible = hoja > 0
      const crecido = (0.6 + hoja * 0.4) * (1 - chat * 0.238) * (1 + 0.06 * elige * (1 - chat))
      centro.scale.setScalar(crecido)
      centro.position.set(chat * 10.1 * V, chat * -2.2 * V, 0.02 + 0.3 * elige * (1 - chat) + 0.055 * chat)
      // Al entrar al chat deja de ser papel bajo la luz del estudio y pasa a ser una imagen en pantalla.
      imagen.material.opacity = chat
      imagen.visible = chat > 0
      elegida.castShadow = chat < 0.9
      piso.visible = chat > 0
      ;(piso.material as { opacity: number }).opacity = chat * (pal.oscuro ? 0.7 : 0.45)
      chapa.scale.setScalar(Math.max(0.001, elige))
      const lados = biombo > 0 && elige < 1
      bisagraI.visible = bisagraD.visible = lados
      if (lados) {
        const a = ((104 - biombo * 78 + elige * 60) * Math.PI) / 180
        bisagraI.position.set(-43 * V, 0, -elige * 0.9)
        bisagraD.position.set(43 * V, 0, -elige * 0.9)
        bisagraI.rotation.y = a
        bisagraD.rotation.y = -a
        bisagraI.scale.setScalar(1 - elige * 0.5)
        bisagraD.scale.setScalar(1 - elige * 0.5)
      }
      cel.g.visible = chat > 0
      cel.g.position.set((1 - chat) * 1.5, (1 - chat) * -0.2, -0.05 - (1 - chat) * 1.4)
      cel.g.rotation.y = (1 - chat) * -1.9
      cel.respuesta.material.opacity = llega
      cel.respuesta.position.y = (-70 - (1 - llega) * 5) * V
      cel.respuesta.visible = llega > 0

      if (hueco) {
        const { marco: m, w, h } = encuadre
        camara.setViewOffset(m.w, m.h, -m.x, -m.y + hueco * suavizar(tramo(p, 0.12, 0.17)), w, h)
      }
      camara.position.set(raton.x * 0.25, 0.5 + separa * 0.5 - raton.y * 0.12, 6.6)
      camara.lookAt(0, -0.06, 0)
    },
  }
}
