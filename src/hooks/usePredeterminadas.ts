import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CotizacionPredeterminada } from '@/types/database'

const CLAVE = ['cotizaciones_predeterminadas'] as const

export type PredeterminadaInput = Pick<
  CotizacionPredeterminada,
  | 'nombre'
  | 'descripcion'
  | 'precio_m2'
  | 'area_minima_m2'
  | 'ancho_sugerido_cm'
  | 'alto_sugerido_cm'
  | 'notas'
  | 'notas_cotizacion'
>

/** El índice único de nombre por vidriería; se traduce a un mensaje claro. */
function errorDePredeterminada(error: { code?: string; message: string }): Error {
  if (error.code === '23505') return new Error('Ya existe una predeterminada activa con ese nombre')
  return new Error(error.message)
}

/** Textos recortados y vacíos como null, para que la base no guarde espacios. */
function limpiar(input: Partial<PredeterminadaInput>): Partial<PredeterminadaInput> {
  const fila: Partial<PredeterminadaInput> = { ...input }
  if (input.nombre !== undefined) fila.nombre = input.nombre.trim()
  if (input.descripcion !== undefined) fila.descripcion = input.descripcion.trim()
  if (input.notas !== undefined) fila.notas = input.notas?.trim() || null
  if (input.notas_cotizacion !== undefined) fila.notas_cotizacion = input.notas_cotizacion?.trim() || null
  return fila
}

/**
 * Predeterminadas de la vidriería, activas y archivadas, por nombre.
 * Al cotizar se ofrecen solo las activas.
 */
export function usePredeterminadas() {
  return useQuery({
    queryKey: CLAVE,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cotizaciones_predeterminadas')
        .select('*')
        .order('nombre')
      if (error) throw error
      return data as CotizacionPredeterminada[]
    },
    staleTime: 5 * 60_000,
  })
}

/** Crea una predeterminada. Solo admin (RLS). */
export function useCrearPredeterminada() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: PredeterminadaInput) => {
      const { data, error } = await supabase
        .from('cotizaciones_predeterminadas')
        .insert(limpiar(input))
        .select()
        .single()
      if (error) throw errorDePredeterminada(error)
      return data as CotizacionPredeterminada
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLAVE }),
  })
}

/** Edita, archiva o reactiva una predeterminada. Solo admin (RLS). */
export function useActualizarPredeterminada() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...cambio }: { id: string } & Partial<PredeterminadaInput & { activa: boolean }>) => {
      const { activa, ...campos } = cambio
      const fila = { ...limpiar(campos), ...(activa !== undefined && { activa }) }
      const { data, error } = await supabase
        .from('cotizaciones_predeterminadas')
        .update(fila)
        .eq('id', id)
        .select()
      if (error) throw errorDePredeterminada(error)
      // Con RLS, un update sin permiso no falla: simplemente no toca filas.
      if (!data || data.length === 0) throw new Error('No tienes permiso para editar esta predeterminada')
      return data[0] as CotizacionPredeterminada
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLAVE }),
  })
}
