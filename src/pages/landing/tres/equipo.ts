import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three'
import { suavizar, tramo } from '../useAvanceScroll'
import { tirador, vidrio } from './geometria'
import { bano, ESPEJO, terrazo } from './bano'
import { MATE } from './materiales'
import { encuadrarEnMarco, enVertical, type Constructor } from './motor'
import { textoRol, type HojaRol } from './papeles'
import { bloque, cilindro, lamina, sol } from './piezas'
import { baldosas, banoDeLuz } from './texturas'

const HOJAS: HojaRol[] = [
  { titulo: 'Dueño', filas: ['Todas las secciones', 'Usuarios y administradores', 'Auditoría de cambios'] },
  { titulo: 'Administrador', filas: ['Ventas, caja y cartera', 'Trabajadores', 'Reportes y configuración'] },
  { titulo: 'Vendedor', filas: ['Cotizaciones y órdenes', 'Clientes', 'Caja'] },
  { titulo: 'Bodega', filas: ['Inventario y proveedores', 'Producción', 'Sin precios ni saldos'] },
  { titulo: 'Quincena', filas: ['Salario  $ 900.000', 'Horas extra  + $ 64.000', 'Préstamo  − $ 100.000'], total: 'A pagar  $ 864.000' },
]
const CORRE = [0.1, 0.31, 0.52, 0.73]
const DURA = 0.15
const PISO = -1.06
const PASO = 0.34

/** Hojas de vidrio colgadas de rieles: la del frente corre y deja ver la siguiente. */
export const equipo: Constructor = (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.6 : 0.8
  const camara = new PerspectiveCamera(26, 1, 0.5, 40)
  const luz = sol(escena, pal, -2.6, 3.8, 3.4, 3, 1.6)
  luz.shadow.radius = 5

  const color = baldosas(pal.oscuro, false)
  const relieve = baldosas(pal.oscuro, true)
  for (const t of [color, relieve]) t.repeat.set(12, 2.05)
  // La zona húmeda va enchapada; del lado del texto sigue el muro liso.
  const muro = new Mesh(new PlaneGeometry(24, 9.6), kit.pared(pal.oscuro ? '#4a4339' : '#e6dccd', 3, 0.5))
  muro.position.set(0, 1.2, -2.76)
  muro.receiveShadow = true
  const remate = bloque(0.02, 2.48, 0.07, kit.aluminio, 0.003)
  remate.position.set(-0.4, PISO + 1.24, -2.72)
  const borde = bloque(14.4, 0.02, 0.07, kit.aluminio, 0.003)
  borde.position.set(6.8, PISO + 2.47, -2.72)
  escena.add(muro, remate, borde)
  const pared = new Mesh(new PlaneGeometry(14.4, 2.46), new MeshStandardMaterial({ map: color, bumpMap: relieve, bumpScale: 1.1, roughness: 0.3, envMapIntensity: 0.6, name: MATE }))
  pared.position.set(6.8, PISO + 1.23, -2.7)
  pared.receiveShadow = true
  const suelo = terrazo(pal.oscuro)
  suelo.repeat.set(12, 8.4)
  const piso = new Mesh(new PlaneGeometry(20, 14), new MeshStandardMaterial({ map: suelo, roughness: 0.32, envMapIntensity: 0.6, name: MATE }))
  piso.rotation.x = -Math.PI / 2
  piso.position.y = PISO
  piso.receiveShadow = true
  const luzMuro = lamina(12, 5, banoDeLuz(pal.oscuro, true))
  luzMuro.position.set(-2.4, 0.9, -2.755)
  luzMuro.renderOrder = 1
  const guarda = bloque(11, 0.09, 0.014, kit.pared(pal.oscuro ? '#45413b' : '#f4f0e8', 1, 0.1), 0.003)
  guarda.position.set(-5.9, PISO + 0.045, -2.753)
  const ducha = bano(kit, pal, PISO, -2.76)
  const espejo = ducha.getObjectByName(ESPEJO)!
  escena.add(pared, piso, luzMuro, guarda, ducha)

  const esmerilado = kit.esmerilado.clone()
  esmerilado.roughness = 0.5
  const velo = new MeshBasicMaterial({ color: pal.oscuro ? '#14181a' : '#ffffff', transparent: true, opacity: pal.oscuro ? 0.45 : 0.42, depthWrite: false, toneMapped: false })
  const fila = new Group()
  escena.add(fila)
  const hojas = HOJAS.map((d, i) => {
    // Cada riel arranca en su paral: del lado del texto la pared queda limpia.
    const riel = bloque(6, 0.045, 0.06, kit.aluminio)
    riel.position.set(2.24, 1.09, 0)
    const guia = bloque(6, 0.018, 0.05, kit.aluminio)
    guia.position.set(2.24, PISO + 0.009, 0)
    const paral = bloque(0.045, 2.18, 0.06, kit.aluminio)
    paral.position.set(-0.74, 0.02, 0)
    const obra = new Group()
    obra.add(riel, guia, paral)
    obra.position.set(0, 0, -i * PASO)
    fila.add(obra)
    const g = new Group()
    const v = vidrio(1.36, 2.0, 0.01, esmerilado, kit.canto)
    const pelicula = new Mesh(new PlaneGeometry(1.36, 2.0), velo)
    pelicula.position.z = 0.0062
    const letras = lamina(1.2, 1.2, textoRol(d, pal))
    letras.position.set(0.03, 0.08, 0.009)
    const barra = tirador(0.46, kit.acero, 0.05)
    barra.position.set(-0.61, -0.05, 0.005)
    g.add(v, pelicula, letras, barra)
    for (const x of [-0.45, 0.45]) {
      const rodacho = cilindro(0.04, 0.022, kit.acero, 32)
      rodacho.rotation.x = Math.PI / 2
      rodacho.position.set(x, 1.075, 0.045)
      const tuerca = cilindro(0.014, 0.03, kit.herraje, 6)
      tuerca.rotation.x = Math.PI / 2
      tuerca.position.set(x, 1.075, 0.048)
      const pinza = bloque(0.05, 0.13, 0.018, kit.acero, 0.006)
      pinza.position.set(x, 0.985, 0.012)
      g.add(rodacho, tuerca, pinza)
    }
    g.position.z = -i * PASO
    fila.add(g)
    return { g, obra }
  })

  return {
    escena,
    camara,
    encuadrar(e) {
      encuadrarEnMarco(camara, e, 6.2, 2.62)
      // En vertical solo asomaría un pedazo por el borde.
      espejo.visible = !enVertical(e)
    },
    mover(p, raton) {
      let idas = 0
      hojas.forEach(({ g, obra }, i) => {
        const t = i < CORRE.length ? suavizar(tramo(p, CORRE[i], CORRE[i] + DURA)) : 0
        idas += t
        g.position.x = t * 4.2
        // Solo la hoja del frente y la que sigue: más atrás serían puro ruido.
        g.visible = t < 1 && i < idas + 1.5
        // El riel de una hoja que ya se fue pasa detrás de quien mira.
        obra.visible = g.visible
      })
      fila.position.set(0, 0, idas * PASO)
      const giro = (22 + raton.x * 3) * Math.PI / 180
      camara.position.set(Math.sin(-giro) * 6.2, 0.12 - raton.y * 0.15, Math.cos(giro) * 6.2)
      camara.lookAt(0, 0, 0)
    },
  }
}
