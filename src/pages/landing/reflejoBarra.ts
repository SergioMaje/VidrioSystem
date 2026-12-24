/**
 * La barra es el perfil de arriba de la ventana: refleja lo que pasa abajo. `abre` es cuánto corrió
 * la hoja y `tarde` cuánto atardeció, de 0 a 1.
 */
export function reflejarEnBarra(abre: number, tarde = 0) {
  const luz = document.querySelector<HTMLElement>('.lp-reflejo')
  luz?.style.setProperty('--corre', abre.toFixed(4))
  luz?.style.setProperty('--tarde', `${(tarde * 100).toFixed(1)}%`)
}
