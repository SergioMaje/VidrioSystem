import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { ActividadDiaria, EmpresaResumen, UsuarioPlataforma } from '@/types/database'

const KEY = ['plataforma']

// Las funciones plataforma_* son SECURITY DEFINER y revisan es_admin_plataforma()
// adentro: un usuario normal recibe un error aunque llame la API a mano.

export function useResumenEmpresas() {
  return useQuery({
    queryKey: [...KEY, 'empresas'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_resumen_empresas')
      if (error) throw error
      // numeric y bigint llegan como número o texto según el tamaño: se normalizan.
      return (data as EmpresaResumen[]).map((e) => ({
        ...e,
        usuarios_activos: Number(e.usuarios_activos),
        usuarios_total: Number(e.usuarios_total),
        clientes: Number(e.clientes),
        cotizaciones_total: Number(e.cotizaciones_total),
        cotizaciones_30d: Number(e.cotizaciones_30d),
        vendidas_30d: Number(e.vendidas_30d),
        valor_vendido_30d: Number(e.valor_vendido_30d),
      }))
    },
  })
}

export function useActividadDiaria(dias = 30) {
  return useQuery({
    queryKey: [...KEY, 'actividad', dias],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_actividad_diaria', { p_dias: dias })
      if (error) throw error
      return (data as ActividadDiaria[]).map((d) => ({
        ...d,
        cotizaciones: Number(d.cotizaciones),
        vendidas: Number(d.vendidas),
      }))
    },
  })
}

export function useUsuariosDeEmpresa(empresaId: string | null) {
  return useQuery({
    queryKey: [...KEY, 'usuarios', empresaId],
    enabled: empresaId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_usuarios_empresa', { p_empresa_id: empresaId })
      if (error) throw error
      return data as UsuarioPlataforma[]
    },
  })
}

export function useCambiarEstadoEmpresa() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, activa }: { id: string; activa: boolean }) => {
      const { error } = await supabase.rpc('plataforma_set_empresa_activa', { p_empresa_id: id, p_activa: activa })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
