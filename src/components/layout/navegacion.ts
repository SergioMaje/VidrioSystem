import {
  LayoutDashboard, Package, Boxes, FileText, Users,
  BarChart2, DollarSign, Settings, HardHat,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type ItemNavegacion = {
  to: string
  label: string
  icon: LucideIcon
  soloAdmin?: boolean
  /** Otras rutas que pertenecen a la sección (los detalles de sus pestañas). */
  prefijos?: string[]
}

/**
 * Secciones del menú lateral. Alt+↑/↓ las recorre en este mismo orden.
 */
export const NAV_ITEMS: ItemNavegacion[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/inventario', label: 'Inventario', icon: Boxes, prefijos: ['/proveedores'] },
  { to: '/productos', label: 'Productos', icon: Package },
  { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText, prefijos: ['/ordenes'] },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/caja', label: 'Caja', icon: DollarSign, prefijos: ['/cartera'] },
  { to: '/trabajadores', label: 'Trabajadores', icon: HardHat, soloAdmin: true },
  { to: '/reportes', label: 'Reportes', icon: BarChart2 },
  { to: '/configuracion', label: 'Configuración', icon: Settings, soloAdmin: true },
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
