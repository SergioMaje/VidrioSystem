import type { Rol } from './roles'

/**
 * Qué secciones ve cada rol. Es la única lista: el menú, las rutas y el Inicio la usan.
 *
 *   Dueño y administrador: todo (el dueño además maneja a los administradores).
 *   Vendedor: cotizaciones y órdenes, clientes, caja y productos para cotizar.
 *   Bodega: inventario y proveedores, productos y la producción, sin plata.
 *
 * La pantalla esconde lo que no le toca; la base protege lo delicado (trabajadores,
 * auditoría, usuarios) con sus propias reglas.
 */
export type Seccion =
  | 'inventario'
  | 'productos'
  | 'cotizaciones'
  | 'ordenes'
  | 'clientes'
  | 'caja'
  | 'trabajadores'
  | 'reportes'
  | 'configuracion'

const ACCESO: Record<Seccion, readonly Rol[]> = {
  inventario: ['dueno', 'admin', 'bodega'],
  productos: ['dueno', 'admin', 'vendedor', 'bodega'],
  cotizaciones: ['dueno', 'admin', 'vendedor'],
  ordenes: ['dueno', 'admin', 'vendedor', 'bodega'],
  clientes: ['dueno', 'admin', 'vendedor'],
  caja: ['dueno', 'admin', 'vendedor'],
  trabajadores: ['dueno', 'admin'],
  reportes: ['dueno', 'admin'],
  configuracion: ['dueno', 'admin'],
}

export function puedeVer(rol: Rol | null | undefined, seccion: Seccion): boolean {
  return !!rol && ACCESO[seccion].includes(rol)
}

/** Bodega ve la producción, pero no precios, abonos ni saldos. */
export function veDinero(rol: Rol | null | undefined): boolean {
  return !!rol && rol !== 'bodega'
}

const PREFIJOS: [string, Seccion][] = [
  ['/inventario', 'inventario'],
  ['/proveedores', 'inventario'],
  ['/productos', 'productos'],
  ['/cotizaciones', 'cotizaciones'],
  ['/ordenes', 'ordenes'],
  ['/clientes', 'clientes'],
  ['/caja', 'caja'],
  ['/cartera', 'caja'],
  ['/ventas', 'caja'],
  ['/trabajadores', 'trabajadores'],
  ['/reportes', 'reportes'],
  ['/configuracion', 'configuracion'],
]

/** La sección de una ruta ('/cotizaciones?estado=x' → 'cotizaciones'); null si es libre (Inicio). */
export function seccionDeRuta(ruta: string): Seccion | null {
  const path = ruta.split(/[?#]/)[0]
  return PREFIJOS.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? null
}

/** Si el rol puede abrir esa ruta. */
export function puedeAbrir(rol: Rol | null | undefined, ruta: string): boolean {
  const seccion = seccionDeRuta(ruta)
  return seccion === null || puedeVer(rol, seccion)
}
