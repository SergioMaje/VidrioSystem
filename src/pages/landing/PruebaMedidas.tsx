import { useState, type CSSProperties } from 'react'
import { enlaceWhatsApp } from './contacto'
import { cambiarAcabado, cambiarMedidas, type Acabado } from './tres/puente'
import { menosMovimiento } from './useAvanceScroll'

const MEDIDAS = [
  { nombre: 'Ancho', min: 100, max: 220 },
  { nombre: 'Alto', min: 60, max: 150 },
] as const

/**
 * Precios inventados, calibrados para que 180 × 120 cm dé los valores de las tres opciones del
 * ejemplo. `tono` es rojo, verde, azul (0 a 1) y al final la opacidad del vidrio o lo metálico del perfil.
 */
const VIDRIOS = [
  { nombre: 'Claro', detalle: 'vidrio claro', valor: 95000, muestra: '#d3e9e6', tono: [0.56, 0.725, 0.714, 0.11] },
  { nombre: 'Bronce', detalle: 'vidrio bronce', valor: 141900, muestra: '#8a5f3d', tono: [0.36, 0.21, 0.11, 0.5] },
  { nombre: 'Templado', detalle: 'vidrio templado', valor: 265030, muestra: '#93c4b8', tono: [0.36, 0.6, 0.54, 0.22] },
] satisfies Opcion[]
const ALUMINIOS = [
  { nombre: 'Natural', detalle: 'aluminio natural', valor: 32000, muestra: '#c9cdd1', tono: [0.875, 0.886, 0.898, 1] },
  { nombre: 'Negro', detalle: 'aluminio negro', valor: 36000, muestra: '#1f2123', tono: [0.1, 0.105, 0.11, 0.55] },
  { nombre: 'Blanco', detalle: 'aluminio blanco', valor: 35000, muestra: '#fbfbfa', tono: [0.93, 0.935, 0.93, 0] },
  { nombre: 'Champaña', detalle: 'aluminio champaña', valor: 37000, muestra: '#c8ae86', tono: [0.8, 0.68, 0.5, 1] },
] satisfies Opcion[]

interface Opcion { nombre: string; detalle: string; valor: number; muestra: string; tono: Acabado }

function valor(ancho: number, alto: number, porMetro: number, porMetro2: number): number {
  const w = ancho / 100
  const h = alto / 100
  const hoja = (w - 0.08) / 2 + 0.04
  const aluminio = 2 * (w + h) + 4 * (hoja + h - 0.08)
  const vidrio = 2 * (hoja - 0.08) * (h - 0.16)
  return Math.round((aluminio * porMetro + vidrio * porMetro2 + 247400) / 1000) * 1000
}

function Muestras({ titulo, opciones, elegida, elegir }: { titulo: string; opciones: Opcion[]; elegida: number; elegir: (i: number) => void }) {
  return (
    <fieldset className="lp-muestras">
      <legend>{titulo}</legend>
      <div>
        {opciones.map((o, i) => (
          <label key={o.nombre} style={{ '--muestra': o.muestra } as CSSProperties}>
            <input type="radio" name={`lp-${titulo}`} aria-label={o.nombre} checked={i === elegida} onChange={() => elegir(i)} />
            <span />
          </label>
        ))}
      </div>
      <output>{opciones[elegida].nombre}</output>
    </fieldset>
  )
}

/** Arma tu ventana: el visitante cambia medidas, vidrio y color, y la ventana y el valor le responden. */
export function PruebaMedidas() {
  const [m, setM] = useState<[number, number]>([180, 120])
  const [v, setV] = useState(0)
  const [a, setA] = useState(0)
  const cambiar = (i: number, n: number) => {
    const nuevas: [number, number] = i ? [m[0], n] : [n, m[1]]
    setM(nuevas)
    cambiarMedidas(...nuevas)
  }
  const total = `$ ${valor(...m, ALUMINIOS[a].valor, VIDRIOS[v].valor).toLocaleString('es-CO')}`
  const enlace = enlaceWhatsApp(
    `Hola, en su página armé una ventana corrediza de ${m[0]} × ${m[1]} cm, ${VIDRIOS[v].detalle} y ${ALUMINIOS[a].detalle} (${total} de ejemplo). Quiero ver VidrioSystem con los productos de mi vidriería.`,
  )
  return (
    <div className="lp-prueba">
      {MEDIDAS.map(({ nombre, min, max }, i) => (
        <label key={nombre} className="lp-regla">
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
      <Muestras titulo="Vidrio" opciones={VIDRIOS} elegida={v} elegir={(i) => { setV(i); cambiarAcabado('vidrio', VIDRIOS[i].tono, menosMovimiento()) }} />
      <Muestras titulo="Aluminio" opciones={ALUMINIOS} elegida={a} elegir={(i) => { setA(i); cambiarAcabado('aluminio', ALUMINIOS[i].tono, menosMovimiento()) }} />
      <p className="lp-prueba-valor">Valor de ejemplo <b>{total}</b></p>
      {enlace && <a className="lp-prueba-enviar" href={enlace} target="_blank" rel="noreferrer">Enviarla por WhatsApp</a>}
    </div>
  )
}
