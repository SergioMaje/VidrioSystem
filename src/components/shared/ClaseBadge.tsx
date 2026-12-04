import { Badge } from '@/components/ui/badge'
import { CLASE_INVENTARIO_LABELS, CLASE_INVENTARIO_VARIANTS } from '@/lib/materiales'
import type { ClaseInventario } from '@/types/database'

interface ClaseBadgeProps {
  clase: ClaseInventario
}

export function ClaseBadge({ clase }: ClaseBadgeProps) {
  // Lo normal (de bodega) va en texto gris; solo lo distinto lleva etiqueta de color.
  if (clase === 'stock_normal') return <span className="text-[13px] text-gris-500">{CLASE_INVENTARIO_LABELS[clase]}</span>
  return <Badge variant={CLASE_INVENTARIO_VARIANTS[clase]}>{CLASE_INVENTARIO_LABELS[clase]}</Badge>
}
