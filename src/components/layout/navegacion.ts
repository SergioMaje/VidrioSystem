import {
  LayoutDashboard, Package, Boxes, FileText, Users,
  BarChart2, DollarSign, Settings, HardHat, Factory,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { puedeVer, type Seccion } from '@/lib/permisos'
import type { Rol } from '@/lib/roles'

export type ItemNavegacion = {
  to: string
  label: string
  icon: LucideIcon
  /** Sin sección: la ven todos (Inicio). */
  seccion?: Seccion
  /** Solo para estos roles aunque puedan abrir la sección (Producción de bodega). */
  soloRoles?: Rol[]
  /** Otras rutas que pertenecen a la sección (los detalles de sus pestañas). */
  prefijos?: string[]
}

/**
 * Secciones del menú lateral. Alt+↑/↓ las recorre en este mismo orden.
 */
export const NAV_ITEMS: ItemNavegacion[] = [
  { to: '/dashboard', label: 'Inicio', icon: LayoutDashboard },
  { to: '/inventario', label: 'Inventario', icon: Boxes, prefijos: ['/proveedores'], seccion: 'inventario' },
  { to: '/productos', label: 'Productos', icon: Package, seccion: 'productos' },
  { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText, prefijos: ['/ordenes'], seccion: 'cotizaciones' },
  // Bodega no ve cotizaciones: las órdenes de producción le salen como sección propia.
  { to: '/ordenes', label: 'Producción', icon: Factory, seccion: 'ordenes', soloRoles: ['bodega'] },
  { to: '/clientes', label: 'Clientes', icon: Users, seccion: 'clientes' },
  { to: '/caja', label: 'Caja', icon: DollarSign, prefijos: ['/cartera'], seccion: 'caja' },
  { to: '/trabajadores', label: 'Trabajadores', icon: HardHat, seccion: 'trabajadores' },
  { to: '/reportes', label: 'Reportes', icon: BarChart2, seccion: 'reportes' },
  { to: '/configuracion', label: 'Configuración', icon: Settings, seccion: 'configuracion' },
]

/** Listados que ahora son una pestaña de otra sección. */
const PADRE_PESTANA: Record<string, string> = {
  ordenes: '/cotizaciones?tab=ordenes',
  proveedores: '/inventario?tab=proveedores',
}

/** Si la ruta pertenece a la sección del menú (ella misma o una de sus pestañas). */
export function enSeccion(pathname: string, { to, prefijos = [] }: ItemNavegacion): boolean {
  return [to, ...prefijos].some((p) => pathname === p || pathname.startsWith(p + '/'))
}

/**
 * A dónde lleva Escape desde una página que no marca su botón `data-volver`:
 * el nivel de arriba. Null en los listados, donde Escape no hace nada.
 */
export function rutaPadre(pathname: string): string | null {
  const editar = pathname.match(/^\/cotizaciones\/([^/]+)\/editar$/)
  if (editar) return `/cotizaciones/${editar[1]}`
  const detalle = pathname.match(/^\/(cotizaciones|ordenes|proveedores|clientes|trabajadores)\/[^/]+$/)
  if (detalle) return PADRE_PESTANA[detalle[1]] ?? `/${detalle[1]}`
  return null
}

/** Las secciones del menú que ve ese rol, en orden. */
export function itemsDelRol(rol: Rol | null | undefined): ItemNavegacion[] {
  return NAV_ITEMS.filter(
    (i) => (!i.seccion || puedeVer(rol, i.seccion)) && (!i.soloRoles || (!!rol && i.soloRoles.includes(rol)))
  )
}
