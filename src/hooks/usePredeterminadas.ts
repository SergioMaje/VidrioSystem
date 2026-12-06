import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CotizacionPredeterminada, Seccion } from '@/types/database'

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
  | 'seccion'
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

/** Un ítem libre ya cotizado, con los datos de su cotización, para el buscador. */
export interface ItemCotizadoParaPredeterminada {
  id: string
  descripcion: string
  ancho_cm: number | null
  alto_cm: number | null
  precio_unitario: number
  notas: string | null
  notas_cotizacion: string | null
  seccion: Seccion | null
  referencia_id: null
  predeterminada_id: null
  cotizacion: {
    id: string
    numero: string
    fecha_emision: string
    cliente: { nombre: string; apellido: string | null } | null
  }
}

/** Cuántos ítems trae el buscador: es para elegir, no para listar todo. */
export const LIMITE_ITEMS_COTIZADOS = 50

/**
 * Ítems libres de cotizaciones anteriores para volverlos predeterminadas: los
 * más recientes primero, sin los de cotizaciones anuladas. La búsqueda es por
 * descripción y se hace en la base; vacía trae los últimos.
 */
export function useItemsCotizadosParaPredeterminada(busqueda: string, habilitado = true) {
  const q = busqueda.trim()
  return useQuery({
    queryKey: ['items_cotizados_para_predeterminada', q],
    queryFn: async () => {
      let consulta = supabase
        .from('cotizacion_items')
        .select(
          'id, descripcion, ancho_cm, alto_cm, precio_unitario, notas, notas_cotizacion, seccion, referencia_id, predeterminada_id, cotizaciones!inner(id, numero, fecha_emision, estado, cliente:clientes(nombre, apellido))'
        )
        .is('referencia_id', null)
        .is('predeterminada_id', null)
        .neq('cotizaciones.estado', 'anulada')
        .order('cotizaciones(fecha_emision)', { ascending: false })
        .limit(LIMITE_ITEMS_COTIZADOS)
      // % y _ son comodines de ilike: se buscan como texto.
      if (q) consulta = consulta.ilike('descripcion', `%${q.replace(/[\\%_]/g, '\\$&')}%`)
      const { data, error } = await consulta
      if (error) throw error
      type Fila = Omit<ItemCotizadoParaPredeterminada, 'cotizacion'> & {
        cotizaciones: ItemCotizadoParaPredeterminada['cotizacion']
      }
      return (data as unknown as Fila[]).map(({ cotizaciones, ...item }) => ({ ...item, cotizacion: cotizaciones }))
    },
    enabled: habilitado && (q.length === 0 || q.length >= 2),
    placeholderData: (anterior) => anterior,
  })
}
