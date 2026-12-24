import type { CSSProperties } from 'react'
import { Escena, type Paso } from './Escena'
import { Pieza3D } from './Pieza3D'
import { poner, suavizar, tramo } from './useAvanceScroll'

const EXISTENCIAS = [
  { nombre: 'Vidrio claro de 4 mm', cantidad: '3 láminas' },
  { nombre: 'Recorte de 56 × 130 cm', cantidad: 'Disponible' },
  { nombre: 'Recorte de 164 × 26 cm', cantidad: 'Disponible' },
  { nombre: 'Riel de aluminio', cantidad: 'Quedan pocos', aviso: true },
]

const PASOS: Paso[] = [
  { titulo: 'Sabes qué vidrio tienes antes de cortar', texto: 'Láminas, perfiles, herrajes y sellantes, con lo que hay y lo que cuesta cada uno.' },
  { titulo: 'La orden descuenta el material', texto: 'Lo que se usa en cada trabajo sale del inventario y queda anotado en qué se fue.' },
  {
    titulo: 'El sobrante vuelve al inventario',
    texto: 'Registras el recorte con su medida y queda listo para otro trabajo.',
    extra: (
      <ul className="lp-cortes">
        {EXISTENCIAS.map((e, k) => (
          <li key={e.nombre} style={{ '--k': k } as CSSProperties}>
            <span>{e.nombre}</span>
            <b className={e.aviso ? '!text-[#8a3a00] dark:!text-apple-naranja-texto' : undefined}>{e.cantidad}</b>
          </li>
        ))}
      </ul>
    ),
  },
]
const INICIO = [0, 0.27, 0.6]
const QUIETOS = [0.22, 0.56, 1]

/** Pedazos de la lámina de 220 × 130 cm, con su centro sobre la mesa. */
const PEDAZOS = [
  { nombre: 'a', w: 82, h: 104, x: -69, z: 13, medida: '82 × 104' },
  { nombre: 'b', w: 82, h: 104, x: 13, z: 13, medida: '82 × 104' },
  { nombre: 'c', w: 56, h: 130, x: 82, z: 0, medida: '56 × 130' },
  { nombre: 'd', w: 164, h: 26, x: -28, z: -52, medida: '164 × 26' },
]

function pintar(el: HTMLElement, p: number) {
  poner(el, '--cae', suavizar(tramo(p, 0.02, 0.18)))
  poner(el, '--marca', tramo(p, 0.26, 0.4))
  poner(el, '--corta', suavizar(tramo(p, 0.42, 0.54)))
  poner(el, '--sube', suavizar(tramo(p, 0.62, 0.84)))
  poner(el, '--lista', tramo(p, 0.74, 0.93))
}

/** La lámina se acuesta en la mesa, se marca, se corta, y los sobrantes vuelan al estante. */
export function InventarioYRecortes() {
  return (
    <Escena nombre="inventario" id="inventario" clase="lp-inventario" pasos={PASOS} inicio={INICIO} quietos={QUIETOS} pintar={pintar}>
      <div className="lp-taller">
        <Pieza3D w={236} h={5} d={146} y={4} material="panel" />
        {[-108, 108].flatMap((x) => [-62, 62].map((z) => <Pieza3D key={`${x}${z}`} w={6} h={64} d={6} x={x} y={38} z={z} />))}
        <Pieza3D w={236} h={5} d={16} y={3} z={-94} />
        <Pieza3D w={5} h={150} d={6} x={-115} y={-72} z={-104} />
        <Pieza3D w={5} h={150} d={6} x={115} y={-72} z={-104} />
        <Pieza3D w={225} h={5} d={6} y={-100} z={-104} />

        <div className="lp-lamina">
          {PEDAZOS.map((d) => (
            <div key={d.nombre} className={`lp-pedazo lp-pedazo-${d.nombre}`} style={{ '--px': d.x, '--pz': d.z } as CSSProperties}>
              <Pieza3D w={d.w} h={d.h} d={1.2} material="vidrio" />
              <span className="lp-pedazo-medida">{d.medida}</span>
            </div>
          ))}
          <span className="lp-marca lp-marca-1" />
          <span className="lp-marca lp-marca-2" />
          <span className="lp-marca lp-marca-3" />
        </div>
      </div>
    </Escena>
  )
}
