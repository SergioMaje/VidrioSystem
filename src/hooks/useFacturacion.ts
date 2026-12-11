import { FunctionsHttpError } from '@supabase/supabase-js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/**
 * Facturación electrónica con DB Factus. Todo pasa por la Edge Function `facturacion`:
 * la llave de DB Factus vive en Vault y nunca llega al navegador. Aquí solo se leen los
 * documentos (RLS: los de mi vidriería) y se piden acciones por id.
 */

export type EstadoFE = 'enviando' | 'aprobado' | 'rechazado' | 'incierto'
export type TipoFE = 'factura' | 'nota_credito' | 'nota_debito' | 'documento_soporte' | 'nota_ajuste'

export interface DocumentoFE {
  id: string
  empresa_id: string
  tipo: TipoFE
  estado: EstadoFE
  ambiente: 'sandbox' | 'produccion'
  numero: string | null
  numero_solicitado: string | null
  cotizacion_id: string | null
  referencia_id: string | null
  motivo: string | null
  total: number | null
  cufe: string | null
  consulta_dian: string | null
  fecha_dian: string | null
  mensaje: string | null
  errores: string[]
  error_codigo: string | null
  anulada: boolean
  created_at: string
}

export const NOMBRE_TIPO_FE: Record<TipoFE, string> = {
  factura: 'Factura electrónica',
  nota_credito: 'Nota crédito',
  nota_debito: 'Nota débito',
  documento_soporte: 'Documento soporte',
  nota_ajuste: 'Nota de ajuste',
}

export const NOMBRE_ESTADO_FE: Record<EstadoFE, string> = {
  enviando: 'Enviando',
  aprobado: 'Aprobada por la DIAN',
  rechazado: 'Rechazada',
  incierto: 'En verificación',
}

const COLUMNAS = 'id, empresa_id, tipo, estado, ambiente, numero, numero_solicitado, cotizacion_id, referencia_id, motivo, total, cufe, consulta_dian, fecha_dian, mensaje, errores, error_codigo, anulada, created_at'

/** Llama a la Edge Function y convierte su error JSON en un Error con mensaje claro. */
export async function invocarFacturacion<T>(cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('facturacion', { body: cuerpo })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const detalle = await error.context.json().catch(() => null)
      if (detalle?.error) throw new Error(detalle.error)
    }
    throw new Error('No se pudo contactar el servidor de facturación. Revisa la conexión e intenta de nuevo.')
  }
  return data as T
}

/** ¿Mi vidriería factura electrónicamente? */
export function useEstadoFacturacion() {
  return useQuery({
    queryKey: ['fe-estado'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('fe_estado')
      if (error) throw error
      const fila = (data as { activa: boolean; ambiente: 'sandbox' | 'produccion' }[])[0]
      return fila ?? { activa: false, ambiente: 'sandbox' as const }
    },
    staleTime: 5 * 60_000,
  })
}

/** Documentos electrónicos de una cotización (factura y sus notas), del más nuevo al más viejo. */
export function useDocumentosCotizacion(cotizacionId: string | undefined) {
  return useQuery({
    queryKey: ['fe-documentos', cotizacionId],
    enabled: !!cotizacionId,
    queryFn: async () => {
      const { data, error } = await supabase.from('fe_documentos').select(COLUMNAS)
        .eq('cotizacion_id', cotizacionId!).order('created_at', { ascending: false })
      if (error) throw error
      return data as DocumentoFE[]
    },
  })
}

export function useEmitirFactura(cotizacionId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (opciones: { consumidorFinal?: boolean } = {}) =>
      invocarFacturacion<{ documento: DocumentoFE; ya_existia?: boolean }>({
        accion: 'emitir_factura', cotizacion_id: cotizacionId, consumidor_final: opciones.consumidorFinal === true,
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['fe-documentos', cotizacionId] }),
  })
}

export function useAnularFactura(cotizacionId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (datos: { documentoId: string; motivo: string }) =>
      invocarFacturacion<{ documento: DocumentoFE }>({ accion: 'anular', documento_id: datos.documentoId, motivo: datos.motivo }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['fe-documentos', cotizacionId] })
      qc.invalidateQueries({ queryKey: ['plataforma', 'fe'] })
    },
  })
}

export function useConsultarDocumento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentoId: string) =>
      invocarFacturacion<{ status: number; estado_dian: { aprobado: boolean; mensaje: string } | null; error: { mensaje: string } | null }>(
        { accion: 'consultar', documento_id: documentoId },
      ),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['fe-documentos'] })
      qc.invalidateQueries({ queryKey: ['plataforma', 'fe'] })
    },
  })
}

/** Descarga el PDF, el XML o el AttachedDocument y lo guarda con el nombre que da DB Factus. */
export async function descargarArchivoFE(doc: Pick<DocumentoFE, 'id' | 'numero'>, tipo: 'pdf' | 'xml' | 'attached') {
  const { data, error } = await supabase.functions.invoke('facturacion', {
    body: { accion: 'archivo', documento_id: doc.id, tipo },
  })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const detalle = await error.context.json().catch(() => null)
      if (detalle?.error) throw new Error(detalle.error)
    }
    throw new Error('No se pudo descargar el archivo')
  }
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart])
  const nombre = tipo === 'pdf' ? `${doc.numero}.pdf` : tipo === 'xml' ? `${doc.numero}.xml` : `AttachedDocument-${doc.numero}.xml`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
