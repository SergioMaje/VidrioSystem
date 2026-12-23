/** Con ahorro de datos o sin WebGL 2 la página se queda con las escenas en CSS, que cuentan lo mismo. */
function puede(): boolean {
  const red = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (red?.saveData) return false
  return !!document.createElement('canvas').getContext('webgl2')
}

/** Carga el motor 3D aparte, cuando la página ya se ve. Devuelve cómo apagarlo. */
export function encender3D(raiz: HTMLElement): () => void {
  let apagar: (() => void) | undefined
  let vivo = true
  if (!puede()) return () => {}
  raiz.dataset.tres3d = 'cargando'
  Promise.all([import('./tres/motor'), import('./tres/escenas')])
    .then(([m, e]) => { if (vivo) apagar = m.arrancar(e.ESCENAS) })
    .catch((error) => console.warn('No cargó el 3D de la página', error))
    .finally(() => { raiz.dataset.tres3d = 'listo' })
  return () => {
    vivo = false
    apagar?.()
  }
}
