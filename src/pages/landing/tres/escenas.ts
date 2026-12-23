import type { Constructor } from './motor'
import type { NombreEscena } from './puente'
import { portada } from './portada'
import { medidas3D } from './medidas'
import { pedido } from './pedido'
import { inventario } from './inventario'
import { caja3D } from './caja'
import { equipo } from './equipo'

/** En el orden en que aparecen al bajar: así se van armando. */
export const ESCENAS: Record<NombreEscena, Constructor> = {
  portada: portada(false),
  medidas: medidas3D,
  pedido,
  inventario,
  caja: caja3D,
  equipo,
  cierre: portada(true),
}
