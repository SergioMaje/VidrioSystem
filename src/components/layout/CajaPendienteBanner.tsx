import { AlertTriangle } from 'lucide-react'
import { useCajaActual } from '@/hooks/useCajaSesiones'
import { cajaVencida } from '@/lib/caja'
import { formatFecha } from '@/lib/utils'
import { AccionAviso, AvisoApp } from './AvisoApp'

/**
 * Aviso en todas las pantallas cuando la caja quedó abierta de un día anterior:
 * mientras no se cierre, la base rechaza ventas, cobros y gastos.
 */
export function CajaPendienteBanner() {
  const { data: sesion } = useCajaActual()

  if (!sesion || !cajaVencida(sesion.opened_at)) return null

  return (
    <AvisoApp
      icono={AlertTriangle}
      titulo={`La caja quedó abierta desde el ${formatFecha(sesion.opened_at)}`}
      accion={<AccionAviso to="/caja">Ir a Caja</AccionAviso>}
    >
      Ciérrala antes de seguir vendiendo.
    </AvisoApp>
  )
}
