import dia from './tres/img/ciudad-dia.webp'
import diaAngosta from './tres/img/ciudad-dia-angosta.webp'
import noche from './tres/img/ciudad-noche.webp'
import nocheAngosta from './tres/img/ciudad-noche-angosta.webp'

/** El celular solo alcanza a mostrar las torres: recibe esa franja, igual de nítida y con menos peso. */
export const FRANJA = typeof window !== 'undefined' && window.matchMedia('(max-width: 599px)').matches

export const urlCiudad = (deNoche: boolean) =>
  deNoche ? (FRANJA ? nocheAngosta : noche) : (FRANJA ? diaAngosta : dia)

const pedidas = new Map<boolean, Promise<HTMLImageElement>>()

/** Baja la foto una sola vez. No depende de three: se puede pedir antes de que llegue el motor. */
export function traerCiudad(deNoche: boolean): Promise<HTMLImageElement> {
  let foto = pedidas.get(deNoche)
  if (!foto) {
    const img = new Image()
    img.src = urlCiudad(deNoche)
    foto = img.decode().then(() => img)
    pedidas.set(deNoche, foto)
    // Si falla la red, el próximo intento vuelve a pedirla.
    foto.catch(() => pedidas.delete(deNoche))
  }
  return foto
}
