import type { Usuario } from '@/types/database'

export type Rol = Usuario['rol']

export const ROLES: { valor: Rol; nombre: string; descripcion: string }[] = [
  { valor: 'admin', nombre: 'Administrador', descripcion: 'Todo, incluidos usuarios, trabajadores y configuración' },
  { valor: 'vendedor', nombre: 'Vendedor', descripcion: 'Cotizaciones, clientes y caja' },
  { valor: 'bodega', nombre: 'Bodega', descripcion: 'Inventario y producción' },
]

export function nombreRol(rol: Rol): string {
  return ROLES.find((r) => r.valor === rol)?.nombre ?? rol
}
