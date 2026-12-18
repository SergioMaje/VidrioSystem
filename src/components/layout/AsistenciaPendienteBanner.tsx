import { useEffect, useState } from 'react'
import { CalendarClock, ClipboardList } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useAsistenciaPendiente, useFestivo, useHorarios } from '@/hooks/useAsistencia'
import { useConfiguracionEmpresa } from '@/hooks/useConfiguracionEmpresa'
import { describirPendiente, horaBogota, horaCorta, recordatorioDeHoy } from '@/lib/asistencia'
import { esAdministrador } from '@/lib/roles'
import { formatFecha, hoyBogota } from '@/lib/utils'
import { AccionAviso, AvisoApp } from './AvisoApp'

/** «Más tarde» esconde el aviso este rato, en este equipo. */
const MINUTOS_POSPONER = 30
/** Días anteriores que se muestran como píldora; el resto se resume. */
const MAX_DIAS = 3

const clavePospuesto = (empresaId: string, usuarioId: string) => `glazz:recordatorio-asistencia:${empresaId}:${usuarioId}`

function leerPospuesto(clave: string): number {
  try {
    return Number(localStorage.getItem(clave)) || 0
  } catch {
    return 0
  }
}

const planilla = (fecha?: string) => `/trabajadores?tab=asistencia${fecha ? `&dia=${fecha}` : ''}`

/**
 * Recordatorio al admin para completar la planilla de asistencia:
 * - desde X minutos antes de la salida del horario general, anotar las salidas
 *   y las horas extra de hoy;
 * - desde el día siguiente, los días que quedaron incompletos (alguien se quedó
 *   haciendo extras y su salida no se anotó, trabajadores sin anotar, extras
 *   sin pasar a la libreta). No se va hasta completarlos; «Más tarde» lo
 *   esconde un rato.
 */
export function AsistenciaPendienteBanner() {
  const { usuario } = useAuth()
  const esAdmin = esAdministrador(usuario?.rol)

  // Reloj de un minuto: el aviso aparece solo a la hora, y «hoy» cambia a medianoche.
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  const hoy = hoyBogota()

  const { data: pendientes } = useAsistenciaPendiente(esAdmin)
  const { data: horarios } = useHorarios(esAdmin)
  const { data: festivoHoy } = useFestivo(esAdmin ? hoy : '')
  const { data: config } = useConfiguracionEmpresa()

  const clave = usuario ? clavePospuesto(usuario.empresa_id, usuario.id) : ''
  const [pospuestoHasta, setPospuestoHasta] = useState(() => (clave ? leerPospuesto(clave) : 0))
  useEffect(() => {
    if (clave) setPospuestoHasta(leerPospuesto(clave))
  }, [clave])

  if (!esAdmin || !pendientes?.length || ahora.getTime() < pospuestoHasta) return null

  const posponer = () => {
    const hasta = Date.now() + MINUTOS_POSPONER * 60_000
    try {
      localStorage.setItem(clave, String(hasta))
    } catch {
      // Sin localStorage (modo privado): se esconde solo mientras siga abierta la página.
    }
    setPospuestoHasta(hasta)
  }
  const masTarde = <AccionAviso onClick={posponer}>Más tarde</AccionAviso>

  const deHoy = pendientes.find((p) => p.fecha === hoy)
  const recordatorio = recordatorioDeHoy(
    horarios ?? [], hoy, !!festivoHoy, config?.minutos_recordatorio_asistencia ?? 30, horaBogota(ahora),
  )
  const faltanHoy = deHoy ? deHoy.sin_anotar + deHoy.sin_salida : 0
  const avisoHoy = recordatorio?.activo && deHoy && (faltanHoy > 0 || deHoy.extras_por_pasar > 0)

  const anteriores = pendientes.filter((p) => p.fecha < hoy).sort((a, b) => b.fecha.localeCompare(a.fecha))

  return (
    <>
      {avisoHoy && recordatorio && (
        <AvisoApp
          tono="azul"
          icono={CalendarClock}
          titulo={`La jornada termina a las ${horaCorta(recordatorio.salida)}`}
          accion={<><AccionAviso to={planilla()}>Abrir planilla</AccionAviso>{masTarde}</>}
        >
          {faltanHoy > 0
            ? `Anota la salida y las horas extra: ${faltanHoy === 1 ? 'falta 1 trabajador' : `faltan ${faltanHoy} trabajadores`}.`
            : `Pasa a la libreta las horas extra de hoy (${describirPendiente({ ...deHoy, sin_anotar: 0, sin_salida: 0 })}).`}
        </AvisoApp>
      )}
      {anteriores.length > 0 && (
        <AvisoApp
          icono={ClipboardList}
          titulo={anteriores.length === 1 ? 'Quedó un día sin completar en la asistencia' : `Quedaron ${anteriores.length} días sin completar en la asistencia`}
          accion={
            <>
              {anteriores.slice(0, MAX_DIAS).map((p) => (
                <AccionAviso key={p.fecha} to={planilla(p.fecha)}>
                  {formatFecha(p.fecha).replace(/ \d{4}$/, '')} · {describirPendiente(p)}
                </AccionAviso>
              ))}
              {anteriores.length > MAX_DIAS && (
                <AccionAviso to={planilla(anteriores[MAX_DIAS].fecha)}>y {anteriores.length - MAX_DIAS} más</AccionAviso>
              )}
              {masTarde}
            </>
          }
        >
          Anota las salidas de quienes se quedaron haciendo horas extra y pasa las extras a la libreta.
        </AvisoApp>
      )}
    </>
  )
}
