import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { traerTodo } from '@/lib/traerTodo'
import { finDeDia } from '@/lib/utils'
import type { CashRegisterSession, Usuario } from '@/types/database'

export type SesionCajaHistorial = CashRegisterSession & {
  abierta_por: Pick<Usuario, 'nombre' | 'apellido'> | null
  cerrada_por: Pick<Usuario, 'nombre' | 'apellido'> | null
}

export function useCajaActual() {
  return useQuery({
    queryKey: ['caja-actual'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_register_sessions')
        .select('*')
        .eq('status', 'open')
        .maybeSingle()
      if (error) throw error
      return data as CashRegisterSession | null
    },
  })
}

export function useAbrirCaja() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ opening_amount, opened_by }: { opening_amount: number; opened_by: string }) => {
      const { data, error } = await supabase
        .from('cash_register_sessions')
        .insert({ opening_amount, opened_by, status: 'open' })
        .select()
        .single()
      if (error) {
        if (error.code === '23505') throw new Error('Ya hay una caja abierta')
        throw error
      }
      return data as CashRegisterSession
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['caja-actual'] }),
  })
}

export function useCerrarCaja() {
  const qc = useQueryClient()
  return useMutation({
    /**
     * El arqueo lo calcula Postgres (`cerrar_caja`), no el navegador: es la cifra
     * de control de la caja y el cliente no debe poder dictarla. El RPC también
     * resuelve `closed_by` desde `auth.uid()`.
     */
    mutationFn: async ({
      sessionId,
      counted_amount,
      observacion,
    }: {
      sessionId: string
      counted_amount: number
      /** Obligatoria si el descuadre supera TOLERANCIA_CAJA; el RPC la exige. */
      observacion?: string
    }) => {
      const { data, error } = await supabase.rpc('cerrar_caja', {
        p_session_id: sessionId,
        p_counted_amount: counted_amount,
        p_observacion: observacion?.trim() || null,
      })
      if (error) throw error
      return data as unknown as CashRegisterSession
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['caja-actual'] })
      qc.invalidateQueries({ queryKey: ['historial-caja'] })
      qc.invalidateQueries({ queryKey: ['resumen-sesiones'] })
      qc.invalidateQueries({ queryKey: ['sesion-caja'] })
    },
  })
}

/**
 * Turnos cerrados, del más reciente al más viejo. Con `rango` (fechas
 * YYYY-MM-DD locales) solo los que abrieron en ese período; sin él, todos:
 * así lo usa el encabezado del arqueo para su promedio de referencia.
 */
export function useHistorialCaja(rango?: { desde: string; hasta: string }) {
  return useQuery({
    queryKey: ['historial-caja', rango?.desde, rango?.hasta],
    queryFn: async () => {
      let consulta = supabase
        .from('cash_register_sessions')
        .select(`
          *,
          abierta_por:usuarios!cash_register_sessions_opened_by_fkey(nombre, apellido),
          cerrada_por:usuarios!cash_register_sessions_closed_by_fkey(nombre, apellido)
        `)
        .eq('status', 'closed')
      if (rango) {
        // Inicio del día local como instante: sin offset, Postgres leería la fecha en UTC.
        consulta = consulta
          .gte('opened_at', new Date(rango.desde + 'T00:00:00').toISOString())
          .lt('opened_at', finDeDia(rango.hasta))
      }
      const base = consulta
      const data = await traerTodo((desde, hasta) =>
        base.order('closed_at', { ascending: false }).order('id').range(desde, hasta),
      )
      return data as SesionCajaHistorial[]
    },
  })
}

/** Un turno con quién lo abrió y quién lo cerró, para el encabezado del arqueo. */
export function useSesionCaja(sessionId: string | undefined) {
  return useQuery({
    queryKey: ['sesion-caja', sessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_register_sessions')
        .select(`
          *,
          abierta_por:usuarios!cash_register_sessions_opened_by_fkey(nombre, apellido),
          cerrada_por:usuarios!cash_register_sessions_closed_by_fkey(nombre, apellido)
        `)
        .eq('id', sessionId as string)
        .single()
      if (error) throw error
      return data as SesionCajaHistorial
    },
    enabled: !!sessionId,
  })
}

export type ResumenSesion = {
  session_id: string
  total_efectivo: number
  total_transferencia: number
  total_tarjeta: number
  /** Vendido a crédito de financiera: no entra al cajón ni ha llegado al banco. */
  total_financiera: number
  /**
   * Todo lo que entró en el turno, incluidos los cobros anulados después (su
   * reverso los compensa como egreso). Para ventas, restar `total_anulado`.
   */
  total_cobrado: number
  num_pagos: number
  /** Gastos vivos del turno, sin reversos; solo los de efectivo bajan el arqueo. */
  total_gastos_efectivo: number
  total_gastos: number
  num_gastos: number
  /** Lo que debería quedar en el cajón: fondo + cobros en efectivo − egresos en efectivo. */
  neto_efectivo: number
  /** Reversos de anulación registrados en este turno (pueden ser de cobros de otro turno). */
  total_reversos_efectivo: number
  total_reversos: number
  num_reversos: number
  /** Cobros de este turno que se anularon. */
  total_anulado: number
  num_anulados: number
  /**
   * Cobros vigentes (sin anulados) por método: lo que de verdad se cobró. Los
   * `total_*` de arriba incluyen anulados porque así los necesita el arqueo.
   */
  vigente_efectivo: number
  vigente_transferencia: number
  vigente_tarjeta: number
  /** Vendido a crédito de financiera: no es dinero recibido. */
  vigente_financiera: number
}

/**
 * Movimiento completo de cada turno (no solo efectivo). Supabase no infiere la
 * relación con una vista sin FK, así que el cruce con el historial se hace en
 * memoria — mismo patrón que `useSaldos` en useVentasCaja.ts.
 */
export function useResumenSesiones() {
  return useQuery({
    queryKey: ['resumen-sesiones'],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase.from('caja_sesiones_resumen').select('*').order('session_id').range(desde, hasta),
      )
      const porSesion = new Map<string, ResumenSesion>()
      for (const fila of data as unknown as ResumenSesion[]) porSesion.set(fila.session_id, fila)
      return porSesion
    },
  })
}
