import { Badge } from '@/components/ui/badge'
import type { ClaseInventario } from '@/types/database'

interface StockBadgeProps {
  stockActual: number
  stockMinimo: number
  clase?: ClaseInventario
}

export function StockBadge({ stockActual, stockMinimo, clase }: StockBadgeProps) {
  // En 0 o en negativo (salió más de lo que había) no queda nada: agotado.
  if (stockActual <= 0) {
    // Un sobre pedido nace y vive en 0 hasta que se elige en una orden: no es una alarma.
    if (clase === 'sobre_pedido') {
      return <Badge variant="outline">Sobre pedido</Badge>
    }
    return <Badge variant="destructive">Agotado</Badge>
  }
  if (stockActual <= stockMinimo) {
    return <Badge variant="warning">Por agotarse</Badge>
  }
  return <Badge variant="success">Disponible</Badge>
}
