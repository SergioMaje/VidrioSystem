import type { CSSProperties } from 'react'
import { Escena, type Paso } from './Escena'
import { Pieza3D } from './Pieza3D'
import { poner, suavizar, tramo } from './useAvanceScroll'

const PASOS: Paso[] = [
  { titulo: 'Cada quien ve lo que le toca', texto: 'Le das un rol a cada persona y el sistema le muestra solo sus secciones.' },
  { titulo: 'Quincenas sin cuentas en el cuaderno', texto: 'Asistencia, horas extra y préstamos quedan anotados y se descuentan al pagar.' },
]

const HOJAS = [
  { titulo: 'Dueño', filas: ['Todas las secciones', 'Usuarios y administradores', 'Auditoría de cambios'] },
  { titulo: 'Administrador', filas: ['Ventas, caja y cartera', 'Trabajadores', 'Reportes y configuración'] },
  { titulo: 'Vendedor', filas: ['Cotizaciones y órdenes', 'Clientes', 'Caja'] },
  { titulo: 'Bodega', filas: ['Inventario y proveedores', 'Producción', 'Sin precios ni saldos'] },
  { titulo: 'Quincena', filas: ['Salario  $ 900.000', 'Horas extra  + $ 64.000', 'Préstamo  − $ 100.000'], total: 'A pagar  $ 864.000' },
]
/** Cuándo se corre cada hoja del frente. */
const CORRE = [0.1, 0.31, 0.52, 0.73]
const DURA = 0.15
const INICIO = [0, 0.77]
const QUIETOS = [0.05, 1]

function pintar(el: HTMLElement, p: number) {
  let idas = 0
  const hojas = el.querySelectorAll<HTMLElement>('.lp-division')
  CORRE.forEach((desde, i) => {
    const t = suavizar(tramo(p, desde, desde + DURA))
    idas += t
    hojas[i]?.style.setProperty('--corre', t.toFixed(4))
    if (hojas[i]) hojas[i].style.visibility = t >= 1 ? 'hidden' : 'visible'
  })
  poner(el, '--idas', idas)
}

/** Hojas de una división de baño en fila: la del frente corre por el riel y aparece la siguiente. */
export function TuEquipo() {
  return (
    <Escena nombre="equipo" id="equipo" clase="lp-equipo" pasos={PASOS} inicio={INICIO} quietos={QUIETOS} pintar={pintar}>
      <div className="lp-divisiones">
        {HOJAS.map((h, i) => (
          <div key={h.titulo} className="lp-division" style={{ '--i': i } as CSSProperties}>
            <Pieza3D w={132} h={196} d={2} material="esmerilado" />
            <Pieza3D w={132} h={5} d={6} y={-99} />
            <Pieza3D w={3} h={46} d={5} x={-58} y={8} z={4} material="herraje" />
            <div className="lp-division-texto">
              <p className="lp-division-titulo">{h.titulo}</p>
              {h.filas.map((f) => {
                const [a, b] = f.split('  ')
                return <p key={f}>{a}{b && <b>{b}</b>}</p>
              })}
              {h.total && <p className="lp-division-total">{h.total.split('  ')[0]}<b>{h.total.split('  ')[1]}</b></p>}
            </div>
          </div>
        ))}
      </div>
      <span className="lp-sombra" />
    </Escena>
  )
}
