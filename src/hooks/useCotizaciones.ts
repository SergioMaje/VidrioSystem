import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { uuid } from '@/lib/uuid'
import { traerTodo } from '@/lib/traerTodo'
import { hoyBogota } from '@/lib/utils'
import {
  calcularTotales, etiquetaDeIndice, MAX_OPCIONES, siguienteEtiqueta,
  type TipoCategoria,
} from '@/lib/cotizaciones'
import type { Cotizacion, CotizacionItem, EnvioCategoria, OrdenTrabajo, Seccion } from '@/types/database'

/**
 * Marca como 'vencida' toda cotización en borrador/enviada cuya fecha_vencimiento
 * ya pasó. No hay cron en este proyecto, así que se ejecuta de forma oportunista
 * cada vez que se listan o abren cotizaciones — es idempotente y barata (el WHERE
 * no encuentra filas la mayoría de las veces).
 */
export async function expirarCotizacionesVencidas() {
  const hoy = hoyBogota()
  await supabase
    .from('cotizaciones')
    .update({ estado: 'vencida' })
    .in('estado', ['borrador', 'enviada'])
    .lt('fecha_vencimiento', hoy)
}

export function useCotizaciones() {
  return useQuery({
    queryKey: ['cotizaciones'],
    queryFn: async () => {
      await expirarCotizacionesVencidas()
      const data = await traerTodo((desde, hasta) =>
        supabase
          .from('cotizaciones')
          // Solo lo que muestra la lista: con miles de cotizaciones, «*» y el cliente completo
          // pesaban unos 5 MB por visita.
          .select('id, numero, consecutivo, estado, total, fecha_emision, fecha_vencimiento, opcion_etiqueta, opcion_nombre, grupo_id, created_at, cliente:clientes(nombre, apellido)')
          .order('created_at', { ascending: false })
          .order('id')
          .range(desde, hasta),
      )
      return data as unknown as Cotizacion[]
    },
  })
}

/** Carpetas de una cotización, de la vista `cotizaciones_secciones`. */
export interface SeccionesCotizacion {
  secciones: Seccion[]
  /** Tiene algún ítem que no se pudo clasificar. */
  sin_clasificar: boolean
}

/**
 * Carpetas de todas las cotizaciones, por id. Va aparte del listado para no
 * traer los ítems; la clave empieza por 'cotizaciones', así que se refresca
 * cuando el listado se invalida.
 */
export function useSeccionesCotizaciones() {
  return useQuery({
    queryKey: ['cotizaciones', 'secciones'],
    queryFn: async () => {
      const data = await traerTodo((desde, hasta) =>
        supabase
          .from('cotizaciones_secciones')
          .select('cotizacion_id, secciones, sin_clasificar')
          .order('cotizacion_id')
          .range(desde, hasta),
      )
      const filas = data as unknown as (SeccionesCotizacion & { cotizacion_id: string })[]
      return new Map(filas.map(({ cotizacion_id, ...resto }) => [cotizacion_id, resto]))
    },
  })
}

/** Cuántas cotizaciones trae como máximo la búsqueda por producto. */
const LIMITE_BUSQUEDA_PRODUCTOS = 1000

/**
 * Cotizaciones que tienen un producto cuya descripción contiene lo buscado.
 * Se busca en la base (los ítems no vienen en el listado) y solo con 3 letras
 * o más. Devuelve los ids.
 */
export function useBusquedaProductos(busqueda: string) {
  const q = busqueda.trim()
  return useQuery({
    queryKey: ['cotizaciones', 'productos', q],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cotizacion_items')
        .select('cotizacion_id')
        // % y _ son comodines de ilike: se buscan como texto.
        .ilike('descripcion', `%${q.replace(/[\\%_]/g, '\\$&')}%`)
        .limit(LIMITE_BUSQUEDA_PRODUCTOS)
      if (error) throw error
      return new Set((data as { cotizacion_id: string }[]).map((f) => f.cotizacion_id))
    },
    enabled: q.length >= 3,
    staleTime: 30_000,
    placeholderData: (anterior) => anterior,
  })
}

/**
 * Cambia la carpeta de un ítem ya guardado (también de cotizaciones viejas o
 * vendidas: es solo orden, no toca precios). Null = que la base la vuelva a sacar.
 */
export function useCambiarSeccionItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ itemId, seccion }: { itemId: string; cotizacionId: string; seccion: Seccion | null }) => {
      const { data, error } = await supabase
        .from('cotizacion_items')
        .update({ seccion })
        .eq('id', itemId)
        .select('id')
      if (error) throw error
      // Con RLS, un update sin permiso no falla: simplemente no toca filas.
      if (!data || data.length === 0) throw new Error('No se pudo cambiar la sección de este ítem')
    },
    onSuccess: (_, { cotizacionId }) => {
      queryClient.invalidateQueries({ queryKey: ['cotizacion', cotizacionId] })
      queryClient.invalidateQueries({ queryKey: ['cotizaciones', 'secciones'] })
    },
  })
}

export function useCotizacion(id: string) {
  return useQuery({
    queryKey: ['cotizacion', id],
    queryFn: async () => {
      await expirarCotizacionesVencidas()
      const { data, error } = await supabase
        .from('cotizaciones')
        .select(
          '*, cliente:clientes(*), items:cotizacion_items(*), anulado_por_usuario:usuarios!cotizaciones_anulado_por_fkey(nombre, apellido)'
        )
        .eq('id', id)
        .order('posicion', { referencedTable: 'items' })
        .single()
      if (error) throw error
      return data as Cotizacion & {
        items: CotizacionItem[]
        /** Quién anuló la cotización; null si no está anulada. */
        anulado_por_usuario: { nombre: string; apellido: string } | null
      }
    },
    enabled: !!id,
  })
}

/**
 * La orden de trabajo que nació de la cotización al cobrar el anticipo. Es null
 * mientras la cotización no se haya vendido.
 */
export function useOrdenDeCotizacion(cotizacionId: string | undefined) {
  return useQuery({
    queryKey: ['orden_de_cotizacion', cotizacionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ordenes_trabajo')
        .select('id, numero, estado, fecha_entrega_estimada')
        .eq('cotizacion_id', cotizacionId!)
        .maybeSingle()
      if (error) throw error
      return data as Pick<OrdenTrabajo, 'id' | 'numero' | 'estado' | 'fecha_entrega_estimada'> | null
    },
    enabled: !!cotizacionId,
  })
}

/** Lo que cambia entre las opciones de un envío. */
export type OpcionInput = {
  /** Nombre corto para el cliente; solo se guarda si el envío tiene varias opciones. */
  nombre?: string
  descuento_pct: number
  iva_pct: number
  /** Índice en `CotizacionInput.categorias`; solo en un envío por categorías. */
  categoria?: number
  recomendada?: boolean
  items: Omit<CotizacionItem, 'id' | 'cotizacion_id' | 'posicion'>[]
}

/** Una parte del envío (p. ej. "Puerta principal"). */
export type CategoriaInput = {
  nombre: string
  tipo: TipoCategoria
  /** Tipo propio de la vidriería; si viene, se guarda `tipo = 'otro'`. */
  tipoPersonalizadoId?: string | null
}

/**
 * Cliente, vencimiento, notas y anticipo son del envío; ítems, descuento e IVA, de cada
 * opción. Con `categorias`, cada opción indica la suya y el cliente elige una
 * por categoría.
 */
type CotizacionInput = {
  cliente_id: string
  usuario_id: string
  estado?: 'borrador' | 'enviada'
  fecha_vencimiento?: string
  notas?: string
  /** % de anticipo que dice la cotización (50–100); null = sin condiciones de pago. */
  anticipo_solicitado_pct?: number | null
  /** El cliente ve cantidad y precio unitario; sin él, solo el total de cada producto. */
  mostrar_cantidad?: boolean
  categorias?: CategoriaInput[]
  opciones: OpcionInput[]
}

const nombreOpcion = (nombre?: string | null) => nombre?.trim() || null

/**
 * Una sola opción recomendada por categoría (o por envío, si no está dividido):
 * al marcar una, las demás dejan de estarlo.
 */
async function dejarUnicaRecomendada(id: string) {
  const { data, error } = await supabase.from('cotizaciones').select('grupo_id, categoria_id').eq('id', id).single()
  if (error) throw error
  const { grupo_id, categoria_id } = data as Pick<Cotizacion, 'grupo_id' | 'categoria_id'>
  if (!grupo_id) return
  const consulta = supabase.from('cotizaciones').update({ recomendada: false })
    .eq('grupo_id', grupo_id).neq('id', id).eq('recomendada', true)
  const { error: updateError } = categoria_id
    ? await consulta.eq('categoria_id', categoria_id)
    : await consulta.is('categoria_id', null)
  if (updateError) throw updateError
}

/** Inserta los ítems de varias cotizaciones en una sola llamada. */
async function insertarItems(porCotizacion: { cotizacionId: string; items: OpcionInput['items'] }[]) {
  const filas = porCotizacion.flatMap(({ cotizacionId, items }) =>
    items.map((item) => ({ ...item, cotizacion_id: cotizacionId }))
  )
  if (filas.length === 0) return
  const { error } = await supabase.from('cotizacion_items').insert(filas)
  if (error) throw error
}

/**
 * Crea una cotización suelta, o un envío con varias opciones si `opciones`
 * trae más de una. Cada opción es una cotización completa (COT-00018-A, -B…)
 * enlazada por `grupo_id`: al cobrar una, la base descarta las demás.
 *
 * Con `categorias`, las letras van por categoría y el número lleva su posición
 * (COT-00018-1A, -1B, -2A…). El cliente elige una por categoría y la elección
 * se cobra como un pedido aparte (`useConsolidarEleccion`).
 *
 * El número lo asigna la base (trigger trg_zz_asignar_numero_cotizacion,
 * migración 20261113120000): consecutivo por vidriería, compartido por las
 * opciones del envío.
 */
export function useCrearCotizacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CotizacionInput) => {
      if (input.opciones.length === 0) throw new Error('La cotización necesita al menos una opción')
      const categorias = input.categorias ?? []
      const porCategoria = categorias.length > 0

      if (porCategoria) {
        if (input.opciones.some((o) => o.categoria == null || !categorias[o.categoria])) {
          throw new Error('Cada opción debe pertenecer a una categoría')
        }
        const vacia = categorias.findIndex((_, idx) => !input.opciones.some((o) => o.categoria === idx))
        if (vacia !== -1) throw new Error(`La categoría "${categorias[vacia].nombre}" no tiene opciones`)
      }

      // Posición de cada opción: dentro de su categoría, o en todo el envío.
      const contador = new Map<number, number>()
      const posiciones = input.opciones.map((o) => {
        const clave = porCategoria ? o.categoria! : 0
        const n = contador.get(clave) ?? 0
        contador.set(clave, n + 1)
        return n
      })
      if (Math.max(...posiciones) >= MAX_OPCIONES) {
        throw new Error(`Máximo ${MAX_OPCIONES} opciones ${porCategoria ? 'por categoría' : 'por envío'}`)
      }

      const agrupada = porCategoria || input.opciones.length > 1
      const grupoId = agrupada ? uuid() : null

      let idsCategoria: string[] = []
      if (porCategoria) {
        const { data, error } = await supabase
          .from('envio_categorias')
          .insert(categorias.map((c, orden) => ({
            grupo_id: grupoId,
            nombre: c.nombre.trim(),
            tipo: c.tipoPersonalizadoId ? 'otro' : c.tipo,
            tipo_personalizado_id: c.tipoPersonalizadoId ?? null,
            orden,
          })))
          .select('id, orden')
        if (error) throw error
        const porOrden = new Map((data as Pick<EnvioCategoria, 'id' | 'orden'>[]).map((c) => [c.orden, c.id]))
        idsCategoria = categorias.map((_, orden) => porOrden.get(orden)!)
      }

      const filas = input.opciones.map((opcion, idx) => {
        const { subtotal, total } = calcularTotales(opcion.items, opcion.descuento_pct, opcion.iva_pct)
        const etiqueta = agrupada ? etiquetaDeIndice(posiciones[idx]) : null
        // Sin número: la base asigna el consecutivo (COT-00018, -A, -1A…).
        return {
          cliente_id: input.cliente_id,
          usuario_id: input.usuario_id,
          estado: input.estado ?? 'borrador',
          fecha_emision: hoyBogota(),
          fecha_vencimiento: input.fecha_vencimiento ?? null,
          subtotal,
          descuento_pct: opcion.descuento_pct,
          iva_pct: opcion.iva_pct,
          total,
          notas: input.notas ?? null,
          anticipo_solicitado_pct: input.anticipo_solicitado_pct ?? null,
          mostrar_cantidad: input.mostrar_cantidad ?? false,
          grupo_id: grupoId,
          opcion_etiqueta: etiqueta,
          opcion_nombre: agrupada ? nombreOpcion(opcion.nombre) : null,
          categoria_id: porCategoria ? idsCategoria[opcion.categoria!] : null,
          recomendada: agrupada && !!opcion.recomendada,
        }
      })

      const { data: cotizaciones, error } = await supabase.from('cotizaciones').insert(filas).select()
      if (error) throw error

      // Se empareja por categoría y letra, que identifican la opción dentro del
      // envío, y no por posición: el orden de la respuesta no está garantizado.
      // El número no sirve porque lo asigna la base.
      const clave = (c: Pick<Cotizacion, 'categoria_id' | 'opcion_etiqueta'>) => `${c.categoria_id ?? ''}|${c.opcion_etiqueta ?? ''}`
      const porClave = new Map((cotizaciones as Cotizacion[]).map((c) => [clave(c), c]))
      await insertarItems(
        filas.map((fila, idx) => ({ cotizacionId: porClave.get(clave(fila))!.id, items: input.opciones[idx].items }))
      )
      return porClave.get(clave(filas[0]))!
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cotizaciones'] }),
  })
}

/** Las opciones de un envío, con sus ítems, en orden A, B, C… */
export function useOpcionesDelGrupo(grupoId: string | null | undefined) {
  return useQuery({
    queryKey: ['opciones_grupo', grupoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cotizaciones')
        .select('*, items:cotizacion_items(*)')
        .eq('grupo_id', grupoId!)
        .order('opcion_etiqueta')
        .order('posicion', { referencedTable: 'items' })
      if (error) throw error
      return data as (Cotizacion & { items: CotizacionItem[] })[]
    },
    enabled: !!grupoId,
  })
}

/** Las categorías de un envío, en su orden. Vacío si el envío no está dividido. */
export function useCategoriasDelEnvio(grupoId: string | null | undefined) {
  return useQuery({
    queryKey: ['categorias_envio', grupoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('envio_categorias')
        .select('*, tipo_personalizado:tipos_categoria_envio(nombre, color)')
        .eq('grupo_id', grupoId!)
        .order('orden')
      if (error) throw error
      return data as EnvioCategoria[]
    },
    enabled: !!grupoId,
  })
}

export type OpcionElegida = Pick<
  Cotizacion,
  'id' | 'numero' | 'estado' | 'opcion_etiqueta' | 'opcion_nombre' | 'total' | 'categoria_id'
> & { categoria: Pick<EnvioCategoria, 'nombre' | 'tipo' | 'orden' | 'tipo_personalizado'> | null }

/**
 * Las opciones que el cliente eligió y que forman el pedido, con su categoría.
 * Vacío si la cotización no es un pedido armado por elección.
 */
export function useEleccionDelPedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['eleccion_pedido', pedidoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cotizaciones')
        .select('id, numero, estado, opcion_etiqueta, opcion_nombre, total, categoria_id, categoria:envio_categorias(nombre, tipo, orden, tipo_personalizado:tipos_categoria_envio(nombre, color))')
        .eq('pedido_id', pedidoId!)
        .eq('estado', 'aprobada')
      if (error) throw error
      return (data as unknown as OpcionElegida[]).sort(
        (a, b) => (a.categoria?.orden ?? 0) - (b.categoria?.orden ?? 0)
      )
    },
    enabled: !!pedidoId,
  })
}

/**
 * El cliente eligió una opción por categoría (puede omitir categorías). La
 * base arma el pedido con sus ítems, aprueba las elegidas y descarta el resto.
 * Devuelve el pedido, sobre el que se cobra el anticipo.
 */
export function useConsolidarEleccion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ grupoId, opciones }: { grupoId: string; opciones: string[] }) => {
      const { data, error } = await supabase.rpc('consolidar_eleccion_envio', {
        p_grupo_id: grupoId,
        p_opciones: opciones,
      })
      if (error) throw error
      return data as Cotizacion
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cotizaciones'] })
      qc.invalidateQueries({ queryKey: ['cotizacion'] })
      qc.invalidateQueries({ queryKey: ['opciones_grupo'] })
      qc.invalidateQueries({ queryKey: ['eleccion_pedido'] })
    },
  })
}

type AgregarOpcionInput = {
  /** Cualquier cotización del envío; si es suelta, pasa a ser la opción A. */
  origenId: string
  usuario_id: string
  estado: 'borrador' | 'enviada'
  opcion: OpcionInput
}

/**
 * Suma una opción a un envío ya creado. Cliente, vencimiento, notas, anticipo
 * y si se muestra la cantidad se copian del envío. Si el origen era una cotización suelta, se convierte en la opción
 * A sin cambiarle el número, que el cliente ya pudo haber visto.
 */
export function useAgregarOpcion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: AgregarOpcionInput) => {
      const { data: origen, error: origenError } = await supabase
        .from('cotizaciones')
        .select('id, numero, estado, cliente_id, fecha_vencimiento, notas, anticipo_solicitado_pct, mostrar_cantidad, grupo_id, categoria_id, descuento_pct, iva_pct')
        .eq('id', input.origenId)
        .single()
      if (origenError) throw origenError
      const o = origen as unknown as Pick<
        Cotizacion,
        | 'id' | 'numero' | 'estado' | 'cliente_id' | 'fecha_vencimiento' | 'notas' | 'anticipo_solicitado_pct' | 'mostrar_cantidad'
        | 'grupo_id' | 'categoria_id' | 'descuento_pct' | 'iva_pct'
      >
      if (o.estado !== 'borrador' && o.estado !== 'enviada') {
        throw new Error('Solo se agregan opciones a un envío en borrador o enviado')
      }

      let grupoId = o.grupo_id
      if (!grupoId) {
        grupoId = uuid()
        const { error } = await supabase
          .from('cotizaciones')
          .update({ grupo_id: grupoId, opcion_etiqueta: etiquetaDeIndice(0) })
          .eq('id', o.id)
        if (error) throw error
      }

      // En un envío por categorías, la opción nueva entra en la categoría del
      // origen y las letras se cuentan solo dentro de ella.
      const consulta = supabase.from('cotizaciones').select('opcion_etiqueta').eq('grupo_id', grupoId)
      const { data: hermanas, error: hermanasError } = o.categoria_id
        ? await consulta.eq('categoria_id', o.categoria_id)
        : await consulta
      if (hermanasError) throw hermanasError
      const etiqueta = siguienteEtiqueta((hermanas as Pick<Cotizacion, 'opcion_etiqueta'>[]).map((h) => h.opcion_etiqueta))
      // El número lo pone la base con la misma base del envío:
      // COT-00018-A → COT-00018-C, COT-00018-2A → COT-00018-2C.

      // Con categorías, descuento e IVA son del envío: se copian del origen
      // para que el pedido sume bien.
      const descuentoPct = o.categoria_id ? o.descuento_pct : input.opcion.descuento_pct
      const ivaPct = o.categoria_id ? o.iva_pct : input.opcion.iva_pct
      const { subtotal, total } = calcularTotales(input.opcion.items, descuentoPct, ivaPct)
      const { data: cot, error } = await supabase
        .from('cotizaciones')
        .insert({
          cliente_id: o.cliente_id,
          usuario_id: input.usuario_id,
          estado: input.estado,
          fecha_emision: hoyBogota(),
          fecha_vencimiento: o.fecha_vencimiento,
          subtotal,
          descuento_pct: descuentoPct,
          iva_pct: ivaPct,
          total,
          notas: o.notas,
          anticipo_solicitado_pct: o.anticipo_solicitado_pct,
          mostrar_cantidad: o.mostrar_cantidad,
          grupo_id: grupoId,
          opcion_etiqueta: etiqueta,
          opcion_nombre: nombreOpcion(input.opcion.nombre),
          categoria_id: o.categoria_id,
          recomendada: !!input.opcion.recomendada,
        })
        .select()
        .single()
      if (error) throw error

      await insertarItems([{ cotizacionId: cot.id, items: input.opcion.items }])
      if (input.opcion.recomendada) await dejarUnicaRecomendada(cot.id)
      return cot as Cotizacion
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ['cotizaciones'] })
      qc.invalidateQueries({ queryKey: ['cotizacion', variables.origenId] })
      qc.invalidateQueries({ queryKey: ['opciones_grupo'] })
    },
  })
}

/** Lo que manda el formulario al editar un envío completo (ver `actualizar_envio`). */
export type EnvioUpdateInput = {
  /** La cotización desde la que se editó: cualquier opción del envío, o una suelta. */
  cotizacionId: string
  cliente_id: string
  fecha_vencimiento: string
  notas: string | null
  anticipo_solicitado_pct: number | null
  mostrar_cantidad: boolean
  /** Vacío si el envío no está dividido. Sin `id`, la categoría es nueva. */
  categorias: { id: string | null; nombre: string; tipo: EnvioCategoria['tipo']; tipo_personalizado_id: string | null }[]
  /** Sin `id`, la opción es nueva. Las guardadas que no vengan quedan anuladas. */
  opciones: (Omit<OpcionInput, 'categoria'> & { id: string | null; categoria: number | null })[]
}

/**
 * Guarda el envío completo en una sola transacción (RPC `actualizar_envio`,
 * migración 20261123120000): datos comunes, opciones, ítems y categorías. Todo
 * el envío queda en borrador, porque lo que vio el cliente ya no vale; las
 * opciones guardadas que no vengan pasan a 'anulada'. La base también impide
 * dejar un total por debajo de lo ya cobrado.
 *
 * Devuelve la cotización desde la que se editó, o la primera opción viva si
 * esa se quitó.
 */
export function useActualizarEnvio() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ cotizacionId, ...datos }: EnvioUpdateInput) => {
      const { data, error } = await supabase.rpc('actualizar_envio', {
        p_cotizacion_id: cotizacionId,
        p_datos: {
          ...datos,
          opciones: datos.opciones.map((o) => ({ ...o, nombre: nombreOpcion(o.nombre) })),
        },
      })
      if (error) throw error
      return data as Cotizacion
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cotizaciones'] })
      qc.invalidateQueries({ queryKey: ['cotizacion'] })
      qc.invalidateQueries({ queryKey: ['opciones_grupo'] })
      qc.invalidateQueries({ queryKey: ['categorias_envio'] })
    },
  })
}

/**
 * Cambia el estado de una cotización. Con `grupoId`, el cambio aplica a todas
 * las opciones del envío que sigan abiertas (borrador o enviada): el envío se
 * manda o se rechaza completo.
 */
export function useCambiarEstadoCotizacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, estado, grupoId }: { id: string; estado: Cotizacion['estado']; grupoId?: string | null }) => {
      const consulta = supabase.from('cotizaciones').update({ estado })
      const { error } = grupoId
        ? await consulta.eq('grupo_id', grupoId).in('estado', ['borrador', 'enviada'])
        : await consulta.eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cotizaciones'] })
      qc.invalidateQueries({ queryKey: ['cotizacion'] })
      qc.invalidateQueries({ queryKey: ['opciones_grupo'] })
    },
  })
}
