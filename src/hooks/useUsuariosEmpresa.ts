import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { traerTodo } from '@/lib/traerTodo'
import type { Usuario } from '@/types/database'

const KEY = ['usuarios-empresa']

/** Usuarios de la vidriería propia (el RLS ya limita a la empresa). */
export function useUsuariosEmpresa() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .from('usuarios')
          .select('*')
          // Los borrados con historial se quedan en la tabla, pero no en la lista.
          .is('eliminado_at', null)
          .order('activo', { ascending: false })
          .order('nombre')
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as Usuario[]
    },
  })
}

type Accion =
  | { accion: 'crear'; email: string; nombre: string; apellido: string; rol: Usuario['rol'] }
  | { accion: 'actualizar'; id: string; rol?: Usuario['rol']; activo?: boolean }
  | { accion: 'restablecer'; id: string }
  | { accion: 'borrar'; id: string; codigo: string }

/**
 * Llama a la Edge Function `usuarios-empresa`, que tiene la service_role key y
 * verifica que quien llama sea admin de su vidriería.
 */
async function invocar<T>(cuerpo: Accion): Promise<T> {
  const { data, error } = await supabase.functions.invoke('usuarios-empresa', { body: cuerpo })
  if (error) {
    // El mensaje útil viene en el cuerpo JSON de la respuesta de error.
    if (error instanceof FunctionsHttpError) {
      const detalle = await error.context.json().catch(() => null)
      if (detalle?.error) throw new Error(detalle.error)
    }
    throw new Error('No se pudo contactar el servidor. Revisa la conexión e intenta de nuevo.')
  }
  return data as T
}

export function useCrearUsuario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (datos: Omit<Extract<Accion, { accion: 'crear' }>, 'accion'>) =>
      invocar<{ id: string; password: string }>({ accion: 'crear', ...datos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useActualizarUsuario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (datos: Omit<Extract<Accion, { accion: 'actualizar' }>, 'accion'>) =>
      invocar<{ ok: true }>({ accion: 'actualizar', ...datos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useRestablecerPassword() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => invocar<{ password: string }>({ accion: 'restablecer', id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

/**
 * Borra un usuario. `codigo` es el que le llegó al correo al admin (enviarCodigoPassword).
 * Sin registros se borra entero; con registros se conserva por el historial ('conservado').
 */
export function useBorrarUsuario() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (datos: { id: string; codigo: string }) =>
      invocar<{ resultado: 'borrado' | 'conservado' }>({ accion: 'borrar', ...datos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
