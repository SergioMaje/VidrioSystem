import { useState, type CSSProperties } from 'react'
import { cambiarMedidas } from './tres/puente'

/** Precios inventados, calibrados para que 180 × 120 cm dé los $ 860.000 del ejemplo. */
function valor(ancho: number, alto: number): number {
  const w = ancho / 100
  const h = alto / 100
  const hoja = (w - 0.08) / 2 + 0.04
  const aluminio = 2 * (w + h) + 4 * (hoja + h - 0.08)
  const vidrio = 2 * (hoja - 0.08) * (h - 0.16)
  return Math.round((aluminio * 32000 + vidrio * 95000 + 247400) / 1000) * 1000
}

const MEDIDAS = [
  { nombre: 'Ancho', min: 100, max: 220 },
  { nombre: 'Alto', min: 60, max: 150 },
] as const

/** El visitante cambia el ancho y el alto: la ventana y el valor le responden. */
export function PruebaMedidas() {
  const [m, setM] = useState<[number, number]>([180, 120])
  const cambiar = (i: number, v: number) => {
    const n: [number, number] = i ? [m[0], v] : [v, m[1]]
    setM(n)
    cambiarMedidas(...n)
  }
  return (
    <div className="lp-prueba">
      {MEDIDAS.map(({ nombre, min, max }, i) => (
        <label key={nombre}>
          {nombre}
          <input
            type="range"
            className="bg-transparent"
            min={min}
            max={max}
            step={5}
            value={m[i]}
            onChange={(e) => cambiar(i, Number(e.target.value))}
            style={{ '--va': `${((m[i] - min) / (max - min)) * 100}%` } as CSSProperties}
          />
          <output>{m[i]} cm</output>
        </label>
      ))}
      <p className="lp-prueba-valor">Valor de ejemplo <b>$ {valor(...m).toLocaleString('es-CO')}</b></p>
    </div>
  )
}
