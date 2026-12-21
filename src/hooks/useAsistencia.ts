import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { traerTodo } from '@/lib/traerTodo'
import { invalidar } from '@/hooks/useTrabajadores'
import { quincenaSiguiente } from '@/lib/quincenas'
import { sumarDias } from '@/lib/utils'
import type { AsistenciaConMovimiento } from '@/lib/asistencia'
import type { DiaHorario } from '@/lib/horario'
import type { EstadoAsistencia, HorarioTrabajo } from '@/types/database'

const SELECT_ASISTENCIA = '*, movimiento:empleado_movimientos!asistencias_movimiento_id_fkey(anulado_at)'

/** Un día con algo por completar en la planilla (asistencia_pendiente). */
export interface DiaPendiente {
  fecha: string
  sin_anotar: number
  sin_salida: number
  extras_por_pasar: number
}

/**
 * Días con asistencia por completar, para el recordatorio. Vive bajo
 * ['asistencias'] para refrescarse al guardar en la planilla.
 */
export function useAsistenciaPendiente(habilitado: boolean) {
  return useQuery({
    queryKey: ['asistencias', 'pendiente'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('asistencia_pendiente')
      if (error) throw error
      return ((data ?? []) as DiaPendiente[]).map((d) => ({ ...d, extras_por_pasar: Number(d.extras_por_pasar) }))
    },
    enabled: habilitado,
    refetchInterval: 5 * 60_000,
  })
}

/** Todas las filas de horario: las de la empresa (empleado_id null) y las propias. */
export function useHorarios(habilitado = true) {
  return useQuery({
    enabled: habilitado,
    queryKey: ['horarios_trabajo'],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase.from('horarios_trabajo').select('*').order('dia_semana').order('id').range(desde, hasta),
      )
      return data as unknown as HorarioTrabajo[]
    },
  })
}

export function useAsistenciasDia(fecha: string) {
  return useQuery({
    queryKey: ['asistencias', 'dia', fecha],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase.from('asistencias').select(SELECT_ASISTENCIA).eq('fecha', fecha).order('id').range(desde, hasta),
      )
      return data as unknown as AsistenciaConMovimiento[]
    },
    enabled: !!fecha,
  })
}

/** Los días anotados de un trabajador en una quincena. */
export function useAsistenciasQuincena(quincena: string, empleadoId: string | undefined) {
  return useQuery({
    queryKey: ['asistencias', 'quincena', quincena, empleadoId],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .from('asistencias')
          .select(SELECT_ASISTENCIA)
          .eq('empleado_id', empleadoId!)
          .gte('fecha', quincena)
          .lte('fecha', sumarDias(quincenaSiguiente(quincena), -1))
          .order('fecha')
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as AsistenciaConMovimiento[]
    },
    enabled: !!empleadoId,
  })
}

export function useFestivo(fecha: string) {
  return useQuery({
    queryKey: ['asistencias', 'festivo', fecha],
    queryFn: async () => {
      const { data, error } = await supabase.from('dias_festivos').select('id').eq('fecha', fecha).maybeSingle()
      if (error) throw error
      return !!data
    },
    enabled: !!fecha,
  })
}

export interface DatosAsistencia {
  empleadoId: string
  fecha: string
  /** null = borra la anotación del día. */
  estado: EstadoAsistencia | null
  llegada: string | null
  salida: string | null
  /** Segunda jornada del día. */
  llegada2: string | null
  salida2: string | null
  observaciones: string | null
}

export function useGuardarAsistencia() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: DatosAsistencia) => {
      const { error } = await supabase.rpc('guardar_asistencia', {
        p_empleado_id: v.empleadoId,
        p_fecha: v.fecha,
        p_estado: v.estado,
        p_llegada: v.llegada || null,
        p_salida: v.salida || null,
        p_observaciones: v.observaciones,
        p_llegada_2: v.llegada2 || null,
        p_salida_2: v.salida2 || null,
      })
      if (error) throw error
    },
    // Anotar no mueve la libreta: basta con la planilla.
    onSettled: () => qc.invalidateQueries({ queryKey: ['asistencias'] }),
  })
}

export function useMarcarFestivo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ fecha, festivo }: { fecha: string; festivo: boolean }) => {
      const { error } = await supabase.rpc('marcar_festivo', { p_fecha: fecha, p_festivo: festivo })
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['asistencias'] }),
  })
}

export function usePasarHorasExtra() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { asistenciaId: string; horas: number | null; tarifa: number | null }) => {
      const { error } = await supabase.rpc('pasar_horas_extra', {
        p_asistencia_id: v.asistenciaId,
        p_horas: v.horas,
        p_tarifa: v.tarifa,
      })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

export function usePasarPendientes() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { empleadoId: string; quincena: string }) => {
      const { data, error } = await supabase.rpc('pasar_horas_extra_pendientes', {
        p_empleado_id: v.empleadoId,
        p_quincena: v.quincena,
      })
      if (error) throw error
      return data as number
    },
    onSettled: () => invalidar(qc),
  })
}

/**
 * Guarda la semana completa. empleadoId null = horario de la empresa. Para un
 * trabajador, dias null = vuelve a usar el horario de la empresa.
 */
export function useGuardarHorario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ empleadoId, dias }: { empleadoId: string | null; dias: DiaHorario[] | null }) => {
      const { error } = await supabase.rpc('guardar_horario', { p_empleado_id: empleadoId, p_dias: dias })
      if (error) throw error
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['horarios_trabajo'] })
      qc.invalidateQueries({ queryKey: ['empleados'] })
      qc.invalidateQueries({ queryKey: ['empleado'] })
    },
  })
}
