import { traerCiudad } from './fotosCiudad'

let alcanza: boolean | undefined

/** Con ahorro de datos o sin WebGL 2 la página se queda con las escenas en CSS, que cuentan lo mismo. */
export function puede3D(): boolean {
  if (alcanza !== undefined) return alcanza
  const red = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (red?.saveData) return (alcanza = false)
  const prueba = document.createElement('canvas').getContext('webgl2')
  // Se suelta enseguida: el navegador solo permite unos pocos contextos a la vez.
  prueba?.getExtension('WEBGL_lose_context')?.loseContext()
  return (alcanza = !!prueba)
}

const traerMotor = () => Promise.all([import('./tres/motor'), import('./tres/escenas')])

/** Pide el motor y la foto de la portada a la vez, sin esperar a que React pinte la página. */
export function adelantar3D() {
  if (!puede3D()) return
  // Si algo falla aquí no importa: `encender3D` lo vuelve a pedir y se encarga del error.
  traerMotor().catch(() => {})
  traerCiudad(document.documentElement.classList.contains('dark')).catch(() => {})
}

/** Con una red muy lenta no se espera más: aparecen los dibujos en CSS. */
const PACIENCIA = 12000

/** Enciende el motor 3D cuando la página ya se ve. Devuelve cómo apagarlo. */
export function encender3D(alFallar: () => void): () => void {
  let apagar: (() => void) | undefined
  let vivo = true
  const espera = window.setTimeout(alFallar, PACIENCIA)
  traerMotor()
    .then(([m, e]) => { if (vivo) apagar = m.arrancar(e.ESCENAS) })
    .catch((error) => {
      console.warn('No cargó el 3D de la página', error)
      if (vivo) alFallar()
    })
    .finally(() => window.clearTimeout(espera))
  return () => {
    vivo = false
    window.clearTimeout(espera)
    apagar?.()
  }
}
