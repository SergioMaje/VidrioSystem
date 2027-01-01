import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { traerTodo } from '@/lib/traerTodo'
import { finDeDia } from '@/lib/utils'
import type {
  Empleado,
  EmpleadoLiquidacion,
  EmpleadoMovimiento,
  FormaPagoLiquidacion,
  TipoMovimientoEmpleado,
} from '@/types/database'
import type { FrecuenciaPrestamo } from '@/lib/quincenas'

export function useEmpleados() {
  return useQuery({
    queryKey: ['empleados'],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase.from('empleados').select('*').order('nombre').order('id').range(desde, hasta),
      )
      return data as unknown as Empleado[]
    },
  })
}

export function useEmpleado(id: string | undefined) {
  return useQuery({
    queryKey: ['empleado', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('empleados').select('*').eq('id', id!).maybeSingle()
      if (error) throw error
      return data as Empleado | null
    },
    enabled: !!id,
  })
}

/** Movimientos de una quincena: de un trabajador, o de todos (para la lista). */
export function useMovimientosQuincena(quincena: string, empleadoId?: string) {
  return useQuery({
    queryKey: ['empleado_movimientos', quincena, empleadoId ?? 'todos'],
    queryFn: async () => {
      let q = supabase.from('empleado_movimientos').select('*').eq('quincena', quincena)
      if (empleadoId) q = q.eq('empleado_id', empleadoId)
      const base = q
      const data = await traerTodo((desde, hasta) =>
        base.order('created_at').order('id').range(desde, hasta),
      )
      return data as unknown as EmpleadoMovimiento[]
    },
  })
}

/** Liquidaciones vivas: de un trabajador, o de todos en una quincena. */
export function useLiquidaciones({ empleadoId, quincena }: { empleadoId?: string; quincena?: string }) {
  return useQuery({
    queryKey: ['empleado_liquidaciones', empleadoId ?? 'todos', quincena ?? 'todas'],
    queryFn: async () => {
      let q = supabase.from('empleado_liquidaciones').select('*').is('anulado_at', null)
      if (empleadoId) q = q.eq('empleado_id', empleadoId)
      if (quincena) q = q.eq('quincena', quincena)
      const base = q
      const data = await traerTodo((desde, hasta) =>
        base.order('quincena', { ascending: false }).order('id').range(desde, hasta),
      )
      return data as unknown as EmpleadoLiquidacion[]
    },
  })
}

export function invalidar(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['empleados'] })
  qc.invalidateQueries({ queryKey: ['empleado'] })
  qc.invalidateQueries({ queryKey: ['empleado_movimientos'] })
  qc.invalidateQueries({ queryKey: ['empleado_liquidaciones'] })
  // Anular unas horas extra en la libreta deja su día pendiente en la planilla.
  qc.invalidateQueries({ queryKey: ['asistencias'] })
  qc.invalidateQueries({ queryKey: ['horarios_trabajo'] })
  // El préstamo, el pago de la quincena y sus anulaciones mueven la caja.
  qc.invalidateQueries({ queryKey: ['gastos-sesion'] })
  qc.invalidateQueries({ queryKey: ['gastos-periodo'] })
  qc.invalidateQueries({ queryKey: ['resumen-sesiones'] })
  qc.invalidateQueries({ queryKey: ['caja-actual'] })
}

export type DatosEmpleado = Pick<
  Empleado,
  | 'nombre' | 'documento' | 'cargo' | 'telefono' | 'salario_quincenal' | 'tarifa_hora_extra' | 'activo'
  | 'fecha_nacimiento' | 'tipo_sangre' | 'eps' | 'direccion' | 'observaciones'
  | 'contacto1_nombre' | 'contacto1_parentesco' | 'contacto1_telefono'
  | 'contacto2_nombre' | 'contacto2_parentesco' | 'contacto2_telefono'
>

export function useGuardarEmpleado() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, datos }: { id?: string; datos: DatosEmpleado }) => {
      const consulta = id
        ? supabase.from('empleados').update(datos).eq('id', id)
        : supabase.from('empleados').insert(datos)
      const { data, error } = await consulta.select().single()
      if (error) throw error
      return data as Empleado
    },
    onSettled: () => invalidar(qc),
  })
}

export function useRegistrarHoraExtra() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { empleadoId: string; quincena: string; horas: number; tarifa: number | null; concepto: string }) => {
      const { error } = await supabase.rpc('registrar_hora_extra', {
        p_empleado_id: v.empleadoId,
        p_quincena: v.quincena,
        p_horas: v.horas,
        p_concepto: v.concepto || null,
        p_tarifa: v.tarifa,
      })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

export function useRegistrarMovimientoEmpleado() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      empleadoId: string
      quincena: string
      tipo: TipoMovimientoEmpleado
      concepto: string
      monto: number
    }) => {
      const { error } = await supabase.rpc('registrar_movimiento_empleado', {
        p_empleado_id: v.empleadoId,
        p_quincena: v.quincena,
        p_tipo: v.tipo,
        p_concepto: v.concepto,
        p_monto: v.monto,
      })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

export function useAnularMovimientoEmpleado() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, motivo }: { id: string; motivo: string }) => {
      const { error } = await supabase.rpc('anular_movimiento_empleado', { p_movimiento_id: id, p_motivo: motivo })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

export function useLiquidarQuincena() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      empleadoId: string
      quincena: string
      salario: number | null
      formaPago: FormaPagoLiquidacion
    }) => {
      const { data, error } = await supabase.rpc('liquidar_quincena', {
        p_empleado_id: v.empleadoId,
        p_quincena: v.quincena,
        p_salario: v.salario,
        p_forma_pago: v.formaPago,
      })
      if (error) throw error
      return data as unknown as EmpleadoLiquidacion
    },
    onSettled: () => invalidar(qc),
  })
}

export function useReabrirQuincena() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ liquidacionId, motivo }: { liquidacionId: string; motivo: string }) => {
      const { error } = await supabase.rpc('reabrir_quincena', { p_liquidacion_id: liquidacionId, p_motivo: motivo })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

/**
 * Préstamo desde la libreta: el RPC registra el gasto en la caja abierta y
 * reparte el descuento en cuotas, cada quincena o cada mes, desde la que se elija.
 */
export function usePrestarAEmpleado() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      empleadoId: string
      monto: number
      concepto: string
      cuotas: number
      metodoPago: 'efectivo' | 'transferencia'
      frecuencia: FrecuenciaPrestamo
      desde: string
    }) => {
      const { error } = await supabase.rpc('prestar_a_empleado', {
        p_empleado_id: v.empleadoId,
        p_monto: v.monto,
        p_concepto: v.concepto,
        p_cuotas: v.cuotas,
        p_metodo_pago: v.metodoPago,
        p_frecuencia: v.frecuencia,
        p_desde: v.desde,
      })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

/** Cuotas vivas de un préstamo (todas apuntan al mismo gasto de caja). */
export function useCuotasPrestamo(cajaMovimientoId: string | null) {
  return useQuery({
    queryKey: ['empleado_movimientos', 'prestamo', cajaMovimientoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('empleado_movimientos')
        .select('*')
        .eq('caja_movimiento_id', cajaMovimientoId!)
        .is('anulado_at', null)
        .order('quincena')
      if (error) throw error
      return data as unknown as EmpleadoMovimiento[]
    },
    enabled: !!cajaMovimientoId,
  })
}

/** Reparte de nuevo las cuotas pendientes de un préstamo. No toca la caja. */
export function useReprogramarPrestamo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: {
      movimientoId: string
      cuotas: number
      frecuencia: FrecuenciaPrestamo
      desde: string
      motivo: string
    }) => {
      const { error } = await supabase.rpc('reprogramar_prestamo', {
        p_movimiento_id: v.movimientoId,
        p_cuotas: v.cuotas,
        p_frecuencia: v.frecuencia,
        p_desde: v.desde,
        p_motivo: v.motivo,
      })
      if (error) throw error
    },
    onSettled: () => invalidar(qc),
  })
}

export type LiquidacionPeriodo = EmpleadoLiquidacion & {
  empleado: Pick<Empleado, 'nombre'> | null
  movimientos: Pick<EmpleadoMovimiento, 'tipo' | 'monto' | 'anulado_at'>[]
}

/**
 * Liquidaciones vivas hechas en un rango de fechas (por el día en que se
 * liquidaron, que es cuando se paga), con sus movimientos para desglosar
 * salario, extras y descuentos. Solo admin: a los demás la base no les
 * devuelve nada.
 */
export function useLiquidacionesPeriodo(desde: string, hasta: string, habilitado = true) {
  return useQuery({
    queryKey: ['empleado_liquidaciones', 'periodo', desde, hasta],
    queryFn: async () => {
      const data = await traerTodo((d, h) =>
        supabase
          .from('empleado_liquidaciones')
          .select(`
          *,
          empleado:empleados!empleado_liquidaciones_empleado_fkey(nombre),
          movimientos:empleado_movimientos!empleado_movimientos_liquidacion_fkey(tipo, monto, anulado_at)
        `)
          .is('anulado_at', null)
          .gte('created_at', desde)
          .lt('created_at', finDeDia(hasta))
          .order('created_at')
          .order('id')
          .range(d, h),
      )
      return data as unknown as LiquidacionPeriodo[]
    },
    enabled: habilitado && !!desde && !!hasta,
  })
}
