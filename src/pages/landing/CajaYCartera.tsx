import type { CSSProperties, ReactNode } from 'react'
import { Escena, type Paso } from './Escena'
import { Cerco, Pieza3D } from './Pieza3D'
import { poner, suavizar, tramo } from './useAvanceScroll'

const PASOS: Paso[] = [
  { titulo: 'Cierra la caja y sabe si cuadra', texto: 'Cuentas el efectivo y el sistema lo compara con las ventas, los gastos y los retiros del turno.' },
  { titulo: 'Quién te debe y desde cuándo', texto: 'La cartera pone primero lo vencido, con los días de mora y su cuenta de cobro.' },
  { titulo: 'Cómo va el negocio de verdad', texto: 'Reportes de ventas, ingresos e inventario, y el resultado del período con los gastos incluidos.' },
]
const INICIO = [0, 0.43, 0.7]
const QUIETOS = [0.36, 0.62, 1]

function pintar(el: HTMLElement, p: number) {
  poner(el, '--levanta', suavizar(tramo(p, 0.06, 0.28)))
  const a = suavizar(tramo(p, 0.4, 0.54))
  const b = suavizar(tramo(p, 0.67, 0.81))
  // Cada tablero se voltea hacia arriba, como la hoja que lo destapó, y entra el siguiente.
  const angulos = [a * 180, (a - 1) * 180 + b * 180, (b - 1) * 180]
  el.querySelectorAll<HTMLElement>('.lp-tablero').forEach((t, i) => {
    t.style.setProperty('--volteo', `${angulos[i].toFixed(2)}deg`)
    t.style.visibility = Math.abs(angulos[i]) < 90 ? 'visible' : 'hidden'
  })
}

function Tablero({ titulo, nota, filas, total }: {
  titulo: string
  nota: ReactNode
  filas: [string, string, string?][]
  total: [string, string]
}) {
  return (
    <div className="lp-tablero">
      <p className="lp-tablero-titulo">{titulo}<span>{nota}</span></p>
      {filas.map(([a, b, c]) => (
        <p key={a} className="lp-tablero-fila"><span>{a}{c && <small>{c}</small>}</span><b>{b}</b></p>
      ))}
      <p className="lp-tablero-fila lp-tablero-total"><span>{total[0]}</span><b>{total[1]}</b></p>
    </div>
  )
}

const Punto = ({ color, children }: { color: string; children: ReactNode }) => (
  <><i className={color} />{children}</>
)

/** Una ventana proyectante se levanta y deja ver el cierre del día, la cartera y el resultado. */
export function CajaYCartera() {
  return (
    <Escena nombre="caja" id="caja" clase="lp-caja" pasos={PASOS} inicio={INICIO} quietos={QUIETOS} pintar={pintar}>
      <div className="lp-proyectante">
        <Tablero
          titulo="Cierre de caja"
          nota={<Punto color="bg-apple-verde">Cuadra</Punto>}
          filas={[['Base inicial', '$ 200.000'], ['Ventas en efectivo', '+ $ 1.120.000'], ['Gastos en efectivo', '− $ 85.000'], ['Retiros de efectivo', '− $ 300.000']]}
          total={['Efectivo contado', '$ 935.000']}
        />
        <Tablero
          titulo="Cartera"
          nota={<Punto color="bg-apple-rojo">1 vencida</Punto>}
          filas={[['Café La Esquina', '$ 790.000', '12 días de mora'], ['Hotel El Mirador', '$ 1.240.000', 'Vence en 8 días'], ['Andrés Molina', '$ 310.000', 'Vence en 15 días']]}
          total={['Por cobrar', '$ 2.340.000']}
        />
        <Tablero
          titulo="Resultado del mes"
          nota="Noviembre"
          filas={[['Ingresos', '$ 18.400.000'], ['Gastos', '− $ 11.250.000'], ['Nómina', '− $ 3.900.000']]}
          total={['Quedó', '$ 3.250.000']}
        />
        <Cerco w={208} h={148} d={14} g={6} />
        <div className="lp-hoja-proyecta" style={{ '--alto': 136 } as CSSProperties}>
          <Cerco w={196} h={136} d={5} g={6} z={7} />
          <Pieza3D w={184} h={124} d={1} z={7} material="esmerilado" />
          <Pieza3D w={22} h={3} d={4} y={64} z={11} material="herraje" />
        </div>
      </div>
      <span className="lp-sombra" />
    </Escena>
  )
}
