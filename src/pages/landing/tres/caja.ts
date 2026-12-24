import { BackSide, BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, type PlaneGeometry } from 'three'
import { suavizar, tramo } from '../useAvanceScroll'
import { losa, Marco, paredConVano, seccionTubo } from './geometria'
import { mostrador } from './mostrador'
import { encuadrarEnMarco, type Constructor } from './motor'
import { tablero, type Tablero } from './papeles'
import { bloque, cilindro, Hoja, lamina, sol } from './piezas'
import { banoDeLuz } from './texturas'

const TABLEROS: Tablero[] = [
  {
    titulo: 'Cierre de caja', nota: 'Cuadra', color: 'verde',
    filas: [['Base inicial', '$ 200.000'], ['Ventas en efectivo', '+ $ 1.120.000'], ['Gastos en efectivo', '− $ 85.000'], ['Retiros de efectivo', '− $ 300.000']],
    total: ['Efectivo contado', '$ 935.000'],
  },
  {
    titulo: 'Cartera', nota: '1 vencida', color: 'rojo',
    filas: [['Café La Esquina', '$ 790.000', '12 días de mora'], ['Hotel El Mirador', '$ 1.240.000', 'Vence en 8 días'], ['Andrés Molina', '$ 310.000', 'Vence en 15 días']],
    total: ['Por cobrar', '$ 2.340.000'],
  },
  {
    titulo: 'Resultado del mes', nota: 'Noviembre',
    filas: [['Ingresos', '$ 18.400.000'], ['Gastos', '− $ 11.250.000'], ['Nómina', '− $ 3.900.000']],
    total: ['Quedó', '$ 3.250.000'],
  },
]
/** Plano con un hueco y el dibujo estirado de borde a borde. */
function conVano(w: number, h: number, vano: { x: number; y: number; w: number; h: number }) {
  const g = paredConVano(w, h, vano, 0.0001) as PlaneGeometry
  const { position: p, uv } = g.attributes
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5)
  return g
}

const W = 2.08
const H = 1.48

/** Una proyectante en su muro: se levanta sobre sus brazos y adentro pasan los tableros. */
export const caja3D: Constructor = (kit, pal, ambiente) => {
  const escena = new Scene()
  escena.environment = ambiente
  escena.environmentIntensity = pal.oscuro ? 0.6 : 0.75
  const camara = new PerspectiveCamera(24, 1, 0.5, 40)
  const luz = sol(escena, pal, -2.8, 4.2, 4.2, 2.7, 1.9)
  luz.shadow.radius = 4

  const muro = new Mesh(paredConVano(24, 14, { x: 0, y: 0, w: W - 0.02, h: H - 0.02 }, 0.2), kit.pared(pal.oscuro ? '#54463b' : '#dccbbb', 0.8, 1.3))
  muro.receiveShadow = muro.castShadow = true
  escena.add(muro)
  const nicho = new Mesh(new BoxGeometry(W, H, 1.7), new MeshStandardMaterial({ color: pal.oscuro ? '#141719' : '#5d666b', side: BackSide, roughness: 1 }))
  nicho.position.z = -0.95
  escena.add(nicho)
  // La luz de la pared lleva el mismo hueco del muro: si no, aclararía los tableros.
  const bano = lamina(1, 1, banoDeLuz(pal.oscuro, true))
  bano.geometry.dispose()
  bano.geometry = conVano(18, 5.4, { x: 0, y: 0, w: W, h: H })
  bano.position.z = 0.002
  bano.renderOrder = 1
  escena.add(bano, mostrador(kit, pal, -H / 2 - 0.004))

  const marco = new Marco(seccionTubo(0.06, 0.13, 0.003, 2), kit.aluminio, W, H)
  marco.position.z = -0.03
  escena.add(marco)

  const tableros = TABLEROS.map((d) => {
    const g = new Group()
    const cara = new Mesh(losa(1.93, 1.335, 0.016, 0.012, 0.002), [
      new MeshBasicMaterial({ map: tablero(d, pal), toneMapped: false }), kit.aluminioMate,
    ])
    g.add(cara)
    g.position.z = -0.1
    escena.add(g)
    return g
  })

  const eje = new Group()
  eje.position.set(0, H / 2 - 0.06, 0.055)
  escena.add(eje)
  const esmerilado = kit.esmerilado.clone()
  esmerilado.roughness = 0.42
  const hoja = new Hoja(kit, W - 0.11, H - 0.11, 0.06, 0.045, esmerilado)
  hoja.position.y = -(H - 0.11) / 2
  const cierre = bloque(0.2, 0.026, 0.03, kit.herraje, 0.008)
  cierre.position.set(0, -(H - 0.11) / 2 + 0.03, 0.036)
  hoja.add(cierre)
  eje.add(hoja)

  // Brazos: del marco a la hoja, se estiran mientras sube.
  const brazos = [-1, 1].map((s) => {
    const g = new Group()
    const vara = cilindro(0.009, 1, kit.acero)
    const tubo = cilindro(0.014, 1, kit.aluminioMate)
    g.add(vara, tubo)
    escena.add(g)
    return { s, g, vara, tubo }
  })
  const a = new Vector3()
  const b = new Vector3()
  const arriba = new Vector3(0, 1, 0)

  return {
    escena,
    camara,
    encuadrar(e) { encuadrarEnMarco(camara, e, 7, 2.75) },
    mover(p, raton) {
      const levanta = suavizar(tramo(p, 0.06, 0.28))
      eje.rotation.x = -(0.02 + levanta * 1.62)
      eje.updateMatrixWorld()
      brazos.forEach(({ s, g, vara, tubo }) => {
        a.set(s * (W / 2 - 0.075), H / 2 - 0.62, 0.03)
        b.set(s * (W / 2 - 0.085), -0.56, 0.0).applyMatrix4(eje.matrixWorld)
        const largo = a.distanceTo(b)
        g.visible = levanta > 0.02
        g.position.copy(a)
        g.quaternion.setFromUnitVectors(arriba, b.clone().sub(a).normalize())
        vara.scale.y = largo
        vara.position.y = largo / 2
        tubo.scale.y = Math.min(largo, 0.4)
        tubo.position.y = Math.min(largo, 0.4) / 2
      })
      const x = suavizar(tramo(p, 0.4, 0.54))
      const y = suavizar(tramo(p, 0.67, 0.81))
      const turnos = [x, x - 1 + y, y - 1]
      tableros.forEach((t, i) => {
        // Uno sube detrás del muro mientras el siguiente entra por debajo: el vano nunca queda vacío.
        t.position.y = turnos[i] * (H + 0.02)
        t.visible = Math.abs(turnos[i]) < 1
      })
      const giro = (15 + raton.x * 3.5) * Math.PI / 180
      camara.position.set(Math.sin(giro) * 7, 0.62 + raton.y * -0.25, Math.cos(giro) * 7)
      camara.lookAt(0, -0.06 + 0.1 * levanta, 0)
    },
  }
}
