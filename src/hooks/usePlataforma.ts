import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { traerTodo } from '@/lib/traerTodo'
import type {
  ActividadPeriodo,
  GrupoActividad,
  ActividadDiaria,
  AuditoriaFila,
  PagoGlobal,
  ComprobantePago,
  UsoModulo,
  UsuarioGlobal,
  ActividadMensual,
  EmpresaResumen,
  EventoEmpresa,
  MotivoSuspension,
  PagoEmpresa,
  PlanEmpresa,
  UsuarioPlataforma,
} from '@/types/database'

const KEY = ['plataforma']

// Las funciones plataforma_* son SECURITY DEFINER: revisan adentro que quien llama sea
// admin de la plataforma con 2FA (aal2), y las delicadas además el modo sudo. Un usuario
// normal recibe un error aunque llame la API a mano.

export function useResumenEmpresas() {
  return useQuery({
    queryKey: [...KEY, 'empresas'],
    queryFn: async () => {
      // El orden se repite aquí: el `.range()` lo aplica PostgREST sobre el resultado de la función.
      const data = await traerTodo((desde, hasta) =>
        supabase.rpc('plataforma_resumen_empresas').order('created_at').order('id').range(desde, hasta),
      )
      // numeric y bigint llegan como número o texto según el tamaño: se normalizan.
      return (data as unknown as EmpresaResumen[]).map((e) => ({
        ...e,
        usuarios_activos: Number(e.usuarios_activos),
        usuarios_total: Number(e.usuarios_total),
        clientes: Number(e.clientes),
        cotizaciones_total: Number(e.cotizaciones_total),
        cotizaciones_30d: Number(e.cotizaciones_30d),
        vendidas_30d: Number(e.vendidas_30d),
        valor_vendido_30d: Number(e.valor_vendido_30d),
        valor_plan: Number(e.valor_plan),
      }))
    },
  })
}

export function useEmpresa(id: string | undefined) {
  const query = useResumenEmpresas()
  return { ...query, data: query.data?.find((e) => e.id === id) }
}

export function useActividadDiaria(dias = 30, empresaId: string | null = null) {
  return useQuery({
    queryKey: [...KEY, 'actividad', dias, empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_actividad_diaria', {
        p_dias: dias,
        p_empresa_id: empresaId,
      })
      if (error) throw error
      return (data as ActividadDiaria[]).map((d) => ({
        ...d,
        cotizaciones: Number(d.cotizaciones),
        vendidas: Number(d.vendidas),
        valor_vendido: Number(d.valor_vendido),
      }))
    },
  })
}

/** Actividad de un rango, agrupada por día, semana o mes. `desde` null = desde la primera cotización. */
export function useActividadRango(
  rango: { desde: string | null; hasta: string; grupo: GrupoActividad } | null,
  empresaId: string | null = null
) {
  return useQuery({
    queryKey: [...KEY, 'rango', rango, empresaId],
    enabled: rango !== null,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_actividad_rango', {
        p_desde: rango!.desde,
        p_hasta: rango!.hasta,
        p_empresa_id: empresaId,
        p_grupo: rango!.grupo,
      })
      if (error) throw error
      return (data as ActividadPeriodo[]).map((d) => ({
        periodo: d.periodo,
        cotizaciones: Number(d.cotizaciones),
        vendidas: Number(d.vendidas),
        valor_vendido: Number(d.valor_vendido),
      }))
    },
  })
}

export function useActividadMensual(meses = 12, empresaId: string | null = null) {
  return useQuery({
    queryKey: [...KEY, 'mensual', meses, empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_actividad_mensual', {
        p_meses: meses,
        p_empresa_id: empresaId,
      })
      if (error) throw error
      return (data as ActividadMensual[]).map((d) => ({
        ...d,
        cotizaciones: Number(d.cotizaciones),
        vendidas: Number(d.vendidas),
        valor_vendido: Number(d.valor_vendido),
      }))
    },
  })
}

export function useUsuariosDeEmpresa(empresaId: string | null) {
  return useQuery({
    queryKey: [...KEY, 'usuarios', empresaId],
    enabled: empresaId !== null,
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .rpc('plataforma_usuarios_empresa', { p_empresa_id: empresaId })
          .order('rol')
          .order('nombre')
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as UsuarioPlataforma[]
    },
  })
}

export function useEventosEmpresa(empresaId: string) {
  return useQuery({
    queryKey: [...KEY, 'eventos', empresaId],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .rpc('plataforma_eventos_empresa', { p_empresa_id: empresaId })
          .order('created_at', { ascending: false })
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as EventoEmpresa[]
    },
  })
}

export function usePagosEmpresa(empresaId: string) {
  return useQuery({
    queryKey: [...KEY, 'pagos', empresaId],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .rpc('plataforma_pagos_empresa', { p_empresa_id: empresaId })
          .order('fecha', { ascending: false })
          .order('id')
          .range(desde, hasta),
      )
      return (data as unknown as PagoEmpresa[]).map((p) => ({ ...p, valor: Number(p.valor) }))
    },
  })
}

export function useAuditoria(empresaId: string | null = null, limite = 300) {
  return useQuery({
    queryKey: [...KEY, 'auditoria', empresaId, limite],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_auditoria_listar', {
        p_limite: limite,
        p_empresa_id: empresaId,
      })
      if (error) throw error
      return data as AuditoriaFila[]
    },
  })
}

export interface FiltrosAuditoria {
  desde: string | null
  actor: string | null
  accion: string | null
  texto: string
}

type FilaAuditoriaConTotal = AuditoriaFila & { total: number }

/** Una página de la auditoría (más reciente primero), desde el registro `antes` hacia atrás. */
export async function buscarAuditoria(f: FiltrosAuditoria, limite: number, antes?: { fecha: string; id: number }) {
  const { data, error } = await supabase.rpc('plataforma_auditoria_buscar', {
    p_desde: f.desde,
    p_actor: f.actor,
    p_accion: f.accion,
    p_texto: f.texto.trim() || null,
    p_antes_fecha: antes?.fecha ?? null,
    p_antes_id: antes?.id ?? null,
    p_limite: limite,
  })
  if (error) throw error
  const filas = data as FilaAuditoriaConTotal[]
  return { filas, total: Number(filas[0]?.total ?? 0) }
}

/** Auditoría paginada: 50 por página; «más antiguos» pide la siguiente con el cursor. */
export function useAuditoriaPaginada(f: FiltrosAuditoria, porPagina = 50) {
  return useInfiniteQuery({
    queryKey: [...KEY, 'auditoria-paginada', f, porPagina],
    initialPageParam: undefined as { fecha: string; id: number } | undefined,
    queryFn: ({ pageParam }) => buscarAuditoria(f, porPagina, pageParam),
    getNextPageParam: (ultima) => {
      if (ultima.filas.length < porPagina) return undefined
      const f = ultima.filas[ultima.filas.length - 1]
      return { fecha: f.created_at, id: f.id }
    },
    placeholderData: (previa) => previa,
  })
}

export function usePersonasAuditoria() {
  return useQuery({
    queryKey: [...KEY, 'auditoria-personas'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_auditoria_personas')
      if (error) throw error
      return (data as { actor_email: string }[]).map((p) => p.actor_email)
    },
  })
}

export function usePagosTodos() {
  return useQuery({
    queryKey: [...KEY, 'pagos-todos'],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .rpc('plataforma_pagos_todos')
          .order('fecha', { ascending: false })
          .order('id')
          .range(desde, hasta),
      )
      return (data as unknown as PagoGlobal[]).map((p) => ({ ...p, valor: Number(p.valor) }))
    },
  })
}

export function useComprobantePago(pagoId: string | null) {
  return useQuery({
    queryKey: [...KEY, 'comprobante', pagoId],
    enabled: !!pagoId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_comprobante_pago', { p_pago_id: pagoId })
      if (error) throw error
      const c = data as ComprobantePago
      return { ...c, valor: Number(c.valor), valor_plan: Number(c.valor_plan), numero: Number(c.numero) }
    },
  })
}

export function useUsuariosTodos(activo = true) {
  return useQuery({
    queryKey: [...KEY, 'usuarios-todos'],
    // El buscador (Ctrl+K) solo los pide al abrirse: son miles y pesan en cada pantalla.
    enabled: activo,
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .rpc('plataforma_usuarios_todos')
          .order('empresa_nombre')
          .order('nombre')
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as UsuarioGlobal[]
    },
  })
}

export function useUsoModulos(empresaId: string) {
  return useQuery({
    queryKey: [...KEY, 'uso', empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_uso_modulos', { p_empresa_id: empresaId, p_dias: 30 })
      if (error) throw error
      return (data as UsoModulo[]).map((m) => ({ ...m, registros: Number(m.registros) }))
    },
  })
}

function useMutacionPlataforma<T>(fn: (vars: T) => Promise<void>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}

async function rpc(nombre: string, args: Record<string, unknown>) {
  const { error } = await supabase.rpc(nombre, args)
  if (error) throw error
}

export function useSuspenderEmpresa() {
  return useMutacionPlataforma(
    (v: { id: string; motivo: MotivoSuspension; nota: string; mensaje: string; confirmacion: string }) =>
      rpc('plataforma_suspender_empresa', {
        p_empresa_id: v.id,
        p_motivo: v.motivo,
        p_nota: v.nota,
        p_mensaje: v.mensaje,
        p_confirmacion: v.confirmacion,
      })
  )
}

export function useReactivarEmpresa() {
  return useMutacionPlataforma((v: { id: string; nota: string }) =>
    rpc('plataforma_reactivar_empresa', { p_empresa_id: v.id, p_nota: v.nota })
  )
}

export function useAgregarNota() {
  return useMutacionPlataforma((v: { id: string; texto: string }) =>
    rpc('plataforma_agregar_nota', { p_empresa_id: v.id, p_texto: v.texto })
  )
}

export function useGuardarPlan() {
  return useMutacionPlataforma(
    (v: { id: string; plan: PlanEmpresa; valor: number; proximoCobro: string | null }) =>
      rpc('plataforma_guardar_plan', {
        p_empresa_id: v.id,
        p_plan: v.plan,
        p_valor: v.valor,
        p_proximo_cobro: v.proximoCobro,
      })
  )
}

export function useRegistrarPago() {
  return useMutacionPlataforma(
    (v: { id: string; fecha: string; valor: number; metodo: string; referencia: string; periodos: number; perdonar: boolean }) =>
      rpc('plataforma_registrar_pago', {
        p_empresa_id: v.id,
        p_fecha: v.fecha,
        p_valor: v.valor,
        p_metodo: v.metodo,
        p_referencia: v.referencia,
        p_periodos: v.periodos,
        p_desde_fecha_pago: v.perdonar,
      })
  )
}

// ── Borrar una vidriería (programado a 30 días) ─────────────────────────────

export interface EstadoBorrado {
  borrar_el: string
  solicitado_email: string | null
  nota: string | null
}

/** El borrado programado de una vidriería, o null si no tiene. */
/** Vidrierías con borrado programado → fecha en que se borran (para el listado). */
export function useBorradosProgramados() {
  return useQuery({
    queryKey: [...KEY, 'borrados-programados'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_borrados_programados')
      if (error) throw error
      return new Map(((data ?? []) as { empresa_id: string; borrar_el: string }[]).map((b) => [b.empresa_id, b.borrar_el]))
    },
  })
}

export function useEstadoBorrado(empresaId: string, activo = true) {
  return useQuery({
    queryKey: [...KEY, 'borrado', empresaId],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_estado_borrado', { p_empresa_id: empresaId })
      if (error) throw error
      return ((data as EstadoBorrado[] | null) ?? [])[0] ?? null
    },
  })
}

/** Primer código: empieza el borrado (la vidriería tiene que estar suspendida). */
export function usePrepararBorrado() {
  return useMutacionPlataforma((v: { id: string }) => rpc('plataforma_preparar_borrado', { p_empresa_id: v.id }))
}

/** Segundo código: lo programa a 30 días. */
export function useProgramarBorrado() {
  return useMutacionPlataforma((v: { id: string; nota: string; nombre: string; frase: string }) =>
    rpc('plataforma_programar_borrado', { p_empresa_id: v.id, p_nota: v.nota, p_nombre: v.nombre, p_frase: v.frase })
  )
}

export function useCancelarBorrado() {
  return useMutacionPlataforma((v: { id: string; nota: string }) =>
    rpc('plataforma_cancelar_borrado', { p_empresa_id: v.id, p_nota: v.nota })
  )
}
