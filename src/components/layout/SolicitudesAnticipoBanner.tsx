import { ShieldAlert } from 'lucide-react'
import { useSolicitudesPendientes } from '@/hooks/useSolicitudesAnticipo'
import { formatCOP } from '@/lib/utils'
import { AccionAviso, AvisoApp } from './AvisoApp'

/**
 * Aviso al admin en todas las pantallas: hay vendedores esperando que autorice
 * un anticipo menor al 50%. Se aprueba o rechaza desde la cotización.
 */
export function SolicitudesAnticipoBanner() {
  // La consulta solo corre para el admin; para los demás queda vacía.
  const { data: pendientes } = useSolicitudesPendientes()

  if (!pendientes?.length) return null

  return (
    <AvisoApp
      icono={ShieldAlert}
      titulo={
        pendientes.length === 1
          ? 'Un anticipo menor al 50% espera tu autorización'
          : `${pendientes.length} anticipos menores al 50% esperan tu autorización`
      }
      accion={pendientes.map((s) => (
        <AccionAviso key={s.id} to={`/cotizaciones/${s.cotizacion_id}`}>
          {s.cotizacion?.numero ?? 'Cotización'} · <span className="ml-1 tabular-nums">{formatCOP(s.monto_minimo)}</span>
        </AccionAviso>
      ))}
    >
      {pendientes.length === 1 ? 'Ábrela para aprobarla o rechazarla.' : 'Ábrelas para aprobarlas o rechazarlas.'}
    </AvisoApp>
  )
}
