import type { Usuario } from '@/types/database'

export type Rol = Usuario['rol']

export const ROLES: { valor: Rol; nombre: string; descripcion: string }[] = [
  { valor: 'dueno', nombre: 'Dueño', descripcion: 'Todo, y es el único que maneja a los administradores' },
  { valor: 'admin', nombre: 'Administrador', descripcion: 'Todo, menos manejar a otros administradores' },
  { valor: 'vendedor', nombre: 'Vendedor', descripcion: 'Cotizaciones, clientes y caja' },
  { valor: 'bodega', nombre: 'Bodega', descripcion: 'Inventario y producción' },
]

export function nombreRol(rol: Rol): string {
  return ROLES.find((r) => r.valor === rol)?.nombre ?? rol
}

/**
 * Dueño o administrador: los dos ven y hacen todo lo de la vidriería. Lo único que el
 * dueño tiene de más es manejar las cuentas de administración (ver esRolAdministracion).
 */
export function esAdministrador(rol: Rol | null | undefined): boolean {
  return rol === 'dueno' || rol === 'admin'
}

/** Roles que solo el dueño puede dar, cambiar o quitar. */
export function esRolAdministracion(rol: Rol): boolean {
  return rol === 'dueno' || rol === 'admin'
}
