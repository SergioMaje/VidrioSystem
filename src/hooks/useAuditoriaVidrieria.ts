import { useInfiniteQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/** Un registro de la auditoría de la vidriería: quién, qué y cuándo (sin IP). */
export interface RegistroAuditoria {
  id: number
  created_at: string
  usuario_id: string | null
  usuario_nombre: string | null
  accion: string
  detalle: string
  referencia: string | null
  total: number
}

export interface FiltrosAuditoria {
  usuarioId: string | null
  accion: string | null
  desde: string
  hasta: string
  texto: string
}

const POR_PAGINA = 50

/** Lee de a 50, del más nuevo al más viejo. Solo el admin (la base rechaza a los demás). */
export function useAuditoriaVidrieria(f: FiltrosAuditoria) {
  return useInfiniteQuery({
    queryKey: ['auditoria-vidrieria', f],
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('auditoria_vidrieria_buscar', {
        p_usuario_id: f.usuarioId,
        p_accion: f.accion,
        p_desde: f.desde || null,
        p_hasta: f.hasta || null,
        p_texto: f.texto.trim() || null,
        p_limite: POR_PAGINA,
        p_antes_id: pageParam,
      })
      if (error) throw error
      return (data ?? []) as RegistroAuditoria[]
    },
    getNextPageParam: (ultima) => (ultima.length === POR_PAGINA ? ultima[ultima.length - 1].id : null),
  })
}
