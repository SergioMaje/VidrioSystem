import type { CSSProperties, ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Escena, type Paso } from './Escena'
import { Cerco, Pieza3D, Ventana3D } from './Pieza3D'
import { PruebaMedidas } from './PruebaMedidas'
import { poner, suavizar, tramo } from './useAvanceScroll'

const VENTANA = { ancho: 180, alto: 120 }

/** Cortes de la ventana de ejemplo, como los calcula el sistema a partir del ancho y el alto. */
const CORTES = [
  { pieza: 'Riel de arriba y de abajo', medida: '180 cm', veces: 2 },
  { pieza: 'Laterales del marco', medida: '120 cm', veces: 2 },
  { pieza: 'Perfil horizontal de hoja', medida: '90 cm', veces: 4 },
  { pieza: 'Perfil vertical de hoja', medida: '112 cm', veces: 4 },
  { pieza: 'Vidrio', medida: '82 × 104 cm', veces: 2 },
]

const OPCIONES = [
  { codigo: 'A', vidrio: 'Vidrio claro de 4 mm', valor: '$ 860.000', tinte: 'claro' },
  { codigo: 'B', vidrio: 'Vidrio bronce de 5 mm', valor: '$ 940.000', tinte: 'bronce' },
  { codigo: 'C', vidrio: 'Templado de 6 mm', valor: '$ 1.150.000', tinte: 'templado' },
]

const PASOS: Paso[] = [
  {
    titulo: 'Escribe las medidas y la cotización se arma sola',
    texto: 'Pones el ancho y el alto, y ves el producto dibujado a escala. Arma tu ventana:',
    extra: <PruebaMedidas />,
  },
  {
    titulo: 'Ventanas, puertas, divisiones y espejos',
    texto: 'Cada producto guarda su propia receta de perfiles, vidrio y herrajes.',
  },
  {
    titulo: 'Cada corte sale con su medida',
    texto: 'El taller recibe la lista completa y no hay que volver a sacar cuentas.',
    extra: (
      <>
        <ul className="lp-cortes">
          {CORTES.map((c, k) => (
            <li key={c.pieza} style={{ '--k': k } as CSSProperties}>
              <span>{c.pieza}</span>
              <span className="tabular-nums"><b>{c.medida}</b> ×{c.veces}</span>
            </li>
          ))}
        </ul>
        <p className="lp-materiales">Materiales: 14,1 m de aluminio y 1,7 m² de vidrio</p>
      </>
    ),
  },
  {
    titulo: 'Un solo envío, varias opciones',
    texto: 'El cliente compara y elige. Al cobrar la elegida, las demás quedan descartadas.',
  },
  {
    titulo: 'Mándala por WhatsApp',
    texto: 'Descargas la cotización como imagen, lista para enviarla al chat de tu cliente.',
  },
]
/** En qué punto del recorrido empieza cada texto. */
const INICIO_PASO = [0, 0.13, 0.51, 0.73, 0.875]
/** Un momento representativo de cada paso, para quien pide menos movimiento. */
const QUIETOS = [0.12, 0.32, 0.68, 0.83, 1]

/** Centro de cada giro y cuánto dura hacia cada lado. */
const GIROS = [0.17, 0.27, 0.37, 0.47]
const MEDIO_GIRO = 0.036
/** Reposo: apenas de lado, para que se note el fondo de los perfiles. */
const REPOSO = -20

function pintar(el: HTMLElement, p: number) {
  // 1. La ventana crece hasta la medida escrita.
  const crece = suavizar(tramo(p, 0.005, 0.06))
  poner(el, '--mide', tramo(p, 0.04, 0.065))
  poner(el, '--gx', 0.5 + crece * 0.5)
  poner(el, '--gy', 0.6 + crece * 0.4)
  const cotaAncho = el.querySelector('[data-cota="ancho"]')
  const cotaAlto = el.querySelector('[data-cota="alto"]')
  if (cotaAncho) cotaAncho.textContent = `${Math.round(VENTANA.ancho * (0.5 + crece * 0.5))} cm`
  if (cotaAlto) cotaAlto.textContent = `${Math.round(VENTANA.alto * (0.6 + crece * 0.4))} cm`

  // 2. Gira como puerta pivotante: un producto se va de canto y el siguiente llega.
  let visible = 0
  let angulo = REPOSO
  GIROS.forEach((centro, i) => {
    const t = tramo(p, centro - MEDIO_GIRO, centro + MEDIO_GIRO)
    if (t <= 0) return
    const s = suavizar(t)
    visible = s < 0.5 ? i : i + 1
    angulo = s < 0.5 ? REPOSO + (90 - REPOSO) * s * 2 : -90 + (90 + REPOSO) * (s - 0.5) * 2
  })
  el.dataset.producto = String(visible % 4)

  // 3. Se desarma y se vuelve a armar.
  const separa = suavizar(tramo(p, 0.52, 0.6)) - suavizar(tramo(p, 0.69, 0.745))
  poner(el, '--sep', separa)
  poner(el, '--giro', angulo - separa * 18)
  poner(el, '--inclina', -7 - separa * 11)
  poner(el, '--lista', tramo(p, 0.56, 0.67))

  // 4. Entra en la hoja de la cotización y las opciones se despliegan como un biombo.
  const guarda = suavizar(tramo(p, 0.73, 0.77))
  poner(el, '--guarda', guarda)
  el.dataset.guardada = guarda >= 1 ? 'si' : 'no'
  poner(el, '--hoja', suavizar(tramo(p, 0.758, 0.775)))
  poner(el, '--biombo', suavizar(tramo(p, 0.777, 0.825)))

  // 5. La elegida pasa al frente y queda en el chat.
  poner(el, '--elige', suavizar(tramo(p, 0.84, 0.885)))
  poner(el, '--chat', suavizar(tramo(p, 0.88, 0.95)))
  poner(el, '--llega', suavizar(tramo(p, 0.95, 0.975)))
}

function Cotas({ ancho, alto, variable }: { ancho: number; alto: number; variable?: boolean }) {
  return (
    <>
      <span className="lp-cota lp-cota-ancho" style={{ '--w': ancho, '--h': alto } as CSSProperties}>
        <b data-cota={variable ? 'ancho' : undefined}>{ancho} cm</b>
      </span>
      <span className="lp-cota lp-cota-alto" style={{ '--w': ancho, '--h': alto } as CSSProperties}>
        <b data-cota={variable ? 'alto' : undefined}>{alto} cm</b>
      </span>
    </>
  )
}

function Producto({ n, escala = 1, crece, cotas, children }: {
  n: number
  escala?: number
  crece?: boolean
  cotas: ReactNode
  children: ReactNode
}) {
  return (
    <div className={cn('lp-producto', crece && 'lp-crece')} data-n={n} style={{ '--escala': escala } as CSSProperties}>
      <div className="lp-cuerpo">{children}</div>
      {cotas}
    </div>
  )
}

function Hoja({ opcion, lado }: { opcion: (typeof OPCIONES)[number]; lado: 'izquierda' | 'centro' | 'derecha' }) {
  return (
    <div className={`lp-cotizacion lp-cotizacion-${lado}`}>
      <p className="lp-cot-titulo">Opción {opcion.codigo}</p>
      <div className={`lp-cot-dibujo lp-tinte-${opcion.tinte}`}><span /><span /></div>
      <p className="lp-cot-nombre">Ventana corrediza</p>
      <p className="lp-cot-detalle">180 × 120 cm</p>
      <p className="lp-cot-detalle">{opcion.vidrio}</p>
      <p className="lp-cot-valor">{opcion.valor}</p>
      {lado === 'centro' && <span className="lp-cot-elegida"><Check strokeWidth={3} /></span>}
    </div>
  )
}

/** El escenario en 3D. Todo se mueve con las variables que escribe `pintar`. */
function Tarima() {
  return (
    <>
        <div className="lp-giro">
          <Producto n={0} crece cotas={<Cotas {...VENTANA} variable />}>
            <Ventana3D />
          </Producto>

          <Producto n={1} escala={0.86} cotas={<Cotas ancho={95} alto={210} />}>
            <Cerco w={95} h={210} d={12} g={5} />
            <Cerco w={84} h={199} d={5} g={7} z={1} />
            <Pieza3D w={70} h={118} d={1} y={-33.5} z={1} material="vidrio" />
            <Pieza3D w={70} h={6} d={5} y={28.5} z={1} />
            <Pieza3D w={70} h={61} d={2} y={62} z={1} material="panel" />
            <Pieza3D w={2.5} h={30} d={3} x={36} y={6} z={8} material="herraje" />
          </Producto>

          <Producto n={2} escala={0.92} cotas={<Cotas ancho={140} alto={190} />}>
            <Pieza3D w={140} h={4} d={5} y={-93} />
            <Pieza3D w={140} h={3} d={7} y={93.5} />
            <Pieza3D w={74} h={183} d={1} x={-33} y={0.5} z={-2.5} material="vidrio" />
            <Pieza3D w={74} h={183} d={1} x={33} y={0.5} z={2.5} material="vidrio" />
            <Pieza3D w={2.5} h={44} d={3} x={6} z={6} material="herraje" />
          </Producto>

          <Producto n={3} escala={1.75} cotas={<Cotas ancho={90} alto={70} />}>
            <Pieza3D w={90} h={70} d={1.6} material="espejo" />
          </Producto>
        </div>
        <span className="lp-sombra" />

        <div className="lp-papeles">
          <div className="lp-telefono">
            <p className="lp-chat-nombre">Laura Restrepo</p>
            <span className="lp-chat-globo"><span className="lp-chat-pie">Tu cotización COT-00128</span></span>
            <p className="lp-chat-respuesta">Perfecto, hagámosla</p>
          </div>
          <Hoja opcion={OPCIONES[1]} lado="izquierda" />
          <Hoja opcion={OPCIONES[2]} lado="derecha" />
          <Hoja opcion={OPCIONES[0]} lado="centro" />
        </div>
    </>
  )
}

/** De la medida al chat del cliente. */
export function CotizaPorMedidas() {
  return (
    <Escena nombre="medidas" id="como-funciona" clase="lp-medidas" pasos={PASOS} inicio={INICIO_PASO} quietos={QUIETOS} pintar={pintar}>
      <Tarima />
    </Escena>
  )
}
