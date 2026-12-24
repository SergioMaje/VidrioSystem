import type { CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { Escena, type Paso } from './Escena'
import { Cerco, Pieza3D, Ventana3D } from './Pieza3D'
import { poner, suavizar, tramo } from './useAvanceScroll'

const PASOS: Paso[] = [
  { titulo: 'Del sí del cliente a la entrega', texto: 'La cotización aprobada es el punto de partida. No hay que volver a escribir nada.' },
  { titulo: 'El anticipo abre la orden', texto: 'Al recibir el pago sale el recibo y la orden de trabajo queda creada.' },
  { titulo: 'El taller sabe qué hacer', texto: 'La orden lleva dibujo, cortes y materiales, y avanza de pendiente a lista.' },
  { titulo: 'Entregas con las cuentas claras', texto: 'Ves el saldo antes de entregar y el trabajo queda en el historial del cliente.' },
]

/** Lo que va pegado en el vidrio de cada puerta. */
const PUERTAS = [
  { titulo: 'Cotización', numero: 'COT-00128', valor: '$ 860.000', estado: 'Aprobada', punto: 'bg-apple-verde' },
  { titulo: 'Anticipo', numero: 'Recibo RC-0042', valor: '$ 430.000', estado: 'Orden creada', punto: 'bg-apple-verde' },
  { titulo: 'Taller', numero: 'Ventana corrediza', valor: '180 × 120 cm', estado: 'En producción', punto: 'bg-apple-azul' },
  { titulo: 'Entrega', numero: 'Saldo pagado', valor: '$ 430.000', estado: 'Lista', punto: 'bg-apple-verde' },
]
/** Cuánto recorrido toma cada puerta y a qué distancia está de la siguiente (cm). */
const TRAMO = 0.235
const FONDO = 300
const INICIO = [0, 0.21, 0.445, 0.68]
const QUIETOS = [0.05, 0.28, 0.515, 1]

function pintar(el: HTMLElement, p: number) {
  let camara = 0
  const abiertas = PUERTAS.map((_, k) => {
    const desde = k * TRAMO
    camara += suavizar(tramo(p, desde + 0.12, desde + TRAMO)) * (k < 3 ? FONDO : 390)
    return suavizar(tramo(p, desde + 0.055, desde + 0.17))
  })
  abiertas.forEach((a, k) => poner(el, `--p${k}`, a))
  poner(el, '--camara', camara)
  // Mientras el marco de la puerta pasa por delante, el texto se quita.
  el.toggleAttribute('data-cruza', PUERTAS.some((_, k) => camara > k * FONDO + 182 && camara < k * FONDO + 262))
  // Solo se ven la puerta que sigue y la que ya se asoma detrás; la que quedó atrás se desvanece.
  el.querySelectorAll<HTMLElement>('.lp-puerta').forEach((puerta, k) => {
    const pasada = tramo(camara - k * FONDO, 130, 270)
    puerta.style.setProperty('--queda', (1 - pasada).toFixed(3))
    puerta.style.visibility = pasada < 1 && (k === 0 || abiertas[k - 1] > 0) ? 'visible' : 'hidden'
  })
  const final = el.querySelector<HTMLElement>('.lp-instalada')
  if (final) final.style.visibility = abiertas[3] > 0 ? 'visible' : 'hidden'
}

/** Un pasillo de puertas batientes: cada una se abre hacia quien mira y deja pasar al siguiente paso. */
export function DelPedidoALaEntrega() {
  return (
    <Escena nombre="pedido" id="pedidos" clase="lp-pedido" pasos={PASOS} inicio={INICIO} quietos={QUIETOS} pintar={pintar}>
      <div className="lp-pasillo">
        <div className="lp-instalada"><Ventana3D /></div>
        {PUERTAS.map((d, k) => (
          <div key={d.titulo} className="lp-puerta" style={{ '--k': k, '--abre': `var(--p${k})` } as CSSProperties}>
            <Cerco w={116} h={226} d={14} g={6} />
            <div className="lp-batiente">
              <Cerco w={104} h={214} d={5} g={7} x={-52} />
              <Pieza3D w={90} h={200} d={1} x={-52} material="esmerilado" />
              <Pieza3D w={3} h={34} d={5} x={-99} y={8} z={4} material="herraje" />
              <div className="lp-vinilo">
                <p className="lp-vinilo-titulo">{d.titulo}</p>
                <p className="lp-vinilo-numero">{d.numero}</p>
                <p className="lp-vinilo-valor">{d.valor}</p>
                <p className="lp-vinilo-estado"><span className={d.punto}><Check strokeWidth={3.5} /></span>{d.estado}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Escena>
  )
}
