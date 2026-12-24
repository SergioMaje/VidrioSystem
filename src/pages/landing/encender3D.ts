/** Con ahorro de datos o sin WebGL 2 la página se queda con las escenas en CSS, que cuentan lo mismo. */
export function puede3D(): boolean {
  const red = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (red?.saveData) return false
  return !!document.createElement('canvas').getContext('webgl2')
}

/** Con una red muy lenta no se espera más: aparecen los dibujos en CSS. */
const PACIENCIA = 12000

/** Carga el motor 3D aparte, cuando la página ya se ve. Devuelve cómo apagarlo. */
export function encender3D(alFallar: () => void): () => void {
  let apagar: (() => void) | undefined
  let vivo = true
  const espera = window.setTimeout(alFallar, PACIENCIA)
  Promise.all([import('./tres/motor'), import('./tres/escenas')])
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
