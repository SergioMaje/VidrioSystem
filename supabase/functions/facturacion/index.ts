// Facturación electrónica con DB Factus (ver docs/PLAN-DBFACTUS.md).
//
// Va en una Edge Function porque la llave de DB Factus es un secreto: vive en Vault,
// solo la lee la service_role y nunca llega al navegador. El navegador manda ids; el
// documento se arma aquí con los datos de la base, para que nadie pueda mandar totales
// alterados.
//
// Acciones (POST con { accion, ... }):
//   probar          superadmin   GET /cuenta con la llave de una vidriería
//   emitir_factura  vidriería    factura de una cotización aprobada o vendida
//   anular          vidriería    nota crédito de anulación total de una factura aprobada
//   consultar       ambos        estado actual ante la DIAN (resuelve los «en verificación»)
//   archivo         ambos        PDF, XML o AttachedDocument de un documento aprobado

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { DbFactus, leerDocumento, type Respuesta } from './dbfactus.ts'
import { armarCliente, armarFactura, armarNotaAnulacion, ErrorFactura, explicarError, type ClienteVS } from './armar.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'content-disposition',
}

class ErrorUsuario extends Error {
  constructor(mensaje: string, public status = 400) {
    super(mensaje)
  }
}

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

type Quien =
  | { tipo: 'plataforma'; userId: string }
  | { tipo: 'vidrieria'; userId: string; empresaId: string; rol: string }

const ROLES_FACTURAN = ['dueno', 'admin', 'vendedor']
const ROLES_ANULAN = ['dueno', 'admin']
const ESTADOS_FACTURABLES = ['aprobada', 'vendida']

async function quienLlama(req: Request, admin: SupabaseClient): Promise<Quien> {
  const authHeader = req.headers.get('Authorization') ?? ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '')
  if (!jwt) throw new ErrorUsuario('Debes iniciar sesión', 401)
  const { data: auth, error } = await admin.auth.getUser(jwt)
  if (error || !auth.user) throw new ErrorUsuario('La sesión no es válida', 401)

  // ¿Superadmin? Se pregunta con su propio JWT para reutilizar la regla de la base (2FA, sesión única).
  const comoEl = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: esAdmin } = await comoEl.rpc('es_admin_plataforma')
  if (esAdmin === true) return { tipo: 'plataforma', userId: auth.user.id }

  const { data: yo } = await admin
    .from('usuarios')
    .select('empresa_id, rol, activo, empresas!inner(activa)')
    .eq('id', auth.user.id)
    .maybeSingle()
  if (!yo || !yo.activo || !(yo as unknown as { empresas?: { activa: boolean } }).empresas?.activa) throw new ErrorUsuario('Tu cuenta no está activa', 403)
  return { tipo: 'vidrieria', userId: auth.user.id, empresaId: yo.empresa_id, rol: yo.rol }
}

async function llaveDe(admin: SupabaseClient, empresaId: string) {
  const { data, error } = await admin.rpc('fe_llave', { p_empresa_id: empresaId })
  if (error) throw error
  if (!data) throw new ErrorUsuario('Esta vidriería no tiene llave de DB Factus. Cárgala en el panel de plataforma.')
  return new DbFactus(data as string)
}

async function marcarAnulada(admin: SupabaseClient, facturaId: string) {
  await admin.from('fe_documentos').update({ anulada: true, updated_at: new Date().toISOString() }).eq('id', facturaId)
}

async function documentoDe(admin: SupabaseClient, quien: Quien, id: string) {
  const { data: doc } = await admin.from('fe_documentos').select('*').eq('id', id).maybeSingle()
  if (!doc || (quien.tipo === 'vidrieria' && doc.empresa_id !== quien.empresaId)) {
    throw new ErrorUsuario('No existe ese documento', 404)
  }
  return doc
}

/** Envía un documento ya armado: candado, registro, envío, resultado y liberación. */
async function enviar(
  admin: SupabaseClient,
  quien: Extract<Quien, { tipo: 'vidrieria' }>,
  tipo: 'factura' | 'nota_credito',
  armar: (num: { prefijo: string; consecutivo: number; resolucion: string | null; municipio_id: number }) => {
    documento: Record<string, unknown>
    total: number
  },
  extra: { cotizacion_id?: string; referencia_id?: string; motivo?: string },
) {
  const api = await llaveDe(admin, quien.empresaId)
  const { data: filas, error: errNum } = await admin.rpc('fe_iniciar_envio', { p_empresa_id: quien.empresaId, p_tipo: tipo })
  if (errNum) throw new ErrorUsuario(errNum.message.replace(/^OCUPADO: /, ''), errNum.message.startsWith('OCUPADO') ? 409 : 400)
  const num = filas[0]
  let avanzar = false
  try {
    const { documento, total } = armar({ ...num, consecutivo: Number(num.consecutivo) })
    const solicitado = `${num.prefijo}${num.consecutivo}`
    const { data: fila, error: errIns } = await admin.from('fe_documentos').insert({
      empresa_id: quien.empresaId, tipo, estado: 'enviando', ambiente: num.ambiente,
      numero_solicitado: solicitado, total, payload: documento, creado_por: quien.userId, ...extra,
    }).select('id').single()
    if (errIns) {
      if (errIns.code === '23505') throw new ErrorUsuario('Este documento ya se está enviando o ya fue emitido.', 409)
      throw errIns
    }

    let r: Respuesta
    try {
      r = await api.enviar(tipo, documento)
    } catch (e) {
      // No sabemos si llegó: queda «en verificación» y el número se da por usado.
      avanzar = true
      await admin.from('fe_documentos').update({
        estado: 'incierto', mensaje: 'No sabemos si llegó a la DIAN. Verifícalo antes de volver a enviar.',
        updated_at: new Date().toISOString(),
      }).eq('id', fila.id)
      throw e
    }
    const d = leerDocumento(r)
    // Un envío incierto pudo haber gastado el número: se avanza para no repetirlo. Si al
    // final no llegó, queda un salto en la numeración, que es mejor que un número repetido.
    avanzar = d.aprobado || d.numeroUsado || d.estado === 'incierto'
    const mensaje = d.aprobado ? d.mensaje : explicarError(d.codigo, d.errores)
    await admin.from('fe_documentos').update({
      estado: d.estado, numero: d.numero ?? solicitado, cufe: d.cufe, qr: d.qr, consulta_dian: d.consulta,
      fecha_dian: d.fecha, mensaje, errores: d.errores, error_codigo: d.codigo, respuesta: r.json, updated_at: new Date().toISOString(),
    }).eq('id', fila.id)
    const { data: final } = await admin.from('fe_documentos').select('*').eq('id', fila.id).single()
    return final
  } finally {
    await admin.rpc('fe_terminar_envio', { p_empresa_id: quien.empresaId, p_tipo: tipo, p_avanzar: avanzar })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const quien = await quienLlama(req, admin)
    const body = await req.json().catch(() => ({}))
    const accion = body?.accion as string

    // ── Superadmin: probar la llave ────────────────────────────────────────────
    if (accion === 'probar') {
      if (quien.tipo !== 'plataforma') throw new ErrorUsuario('Solo el panel de plataforma', 403)
      const api = await llaveDe(admin, body.empresa_id)
      const r = await api.cuenta()
      const resumen = {
        ok: r.status === 200 && r.json.ok === true,
        status: r.status,
        ambiente: r.json.ambiente ?? r.json.facturacion?.ambiente ?? null,
        empresa: r.json.empresa ?? (r.json.cliente ? { nombre: r.json.cliente } : null),
        emisor: r.json.emisor ?? null,
        paquete: r.json.paquete ?? null,
        certificado_vence: r.json.facturacion?.certificado_vence ?? null,
        cobro: r.json.cobro ?? null,
        error: r.json.error ?? null,
      }
      await admin.from('fe_config').update({ ultima_prueba_at: new Date().toISOString(), ultima_prueba: resumen })
        .eq('empresa_id', body.empresa_id)
      return responder(resumen)
    }

    // ── Vidriería: facturar una cotización ────────────────────────────────────
    if (accion === 'emitir_factura') {
      if (quien.tipo !== 'vidrieria') throw new ErrorUsuario('Factura desde la cuenta de la vidriería', 403)
      if (!ROLES_FACTURAN.includes(quien.rol)) throw new ErrorUsuario('Tu rol no puede facturar', 403)

      const { data: cot } = await admin.from('cotizaciones')
        .select('id, numero, estado, total, descuento_pct, iva_pct, condicion_pago, notas, cliente_id, empresa_id')
        .eq('id', body.cotizacion_id).maybeSingle()
      if (!cot || cot.empresa_id !== quien.empresaId) throw new ErrorUsuario('No existe esa cotización', 404)
      if (!ESTADOS_FACTURABLES.includes(cot.estado)) {
        throw new ErrorUsuario('Solo se factura una cotización aprobada o vendida.')
      }
      const { data: viva } = await admin.from('fe_documentos').select('*').eq('cotizacion_id', cot.id)
        .eq('tipo', 'factura').in('estado', ['aprobado', 'enviando', 'incierto']).eq('anulada', false).maybeSingle()
      if (viva) return responder({ documento: viva, ya_existia: true })

      const [{ data: items }, { data: cliente }, { data: pagos }] = await Promise.all([
        admin.from('cotizacion_items').select('descripcion, cantidad, precio_total').eq('cotizacion_id', cot.id).order('posicion'),
        admin.from('clientes').select('nombre, apellido, empresa, tipo, documento, telefono, email, direccion, dias_credito').eq('id', cot.cliente_id).maybeSingle(),
        admin.from('ventas').select('metodo_pago').eq('cotizacion_id', cot.id).is('anulado_at', null).order('created_at', { ascending: false }).limit(1),
      ])

      const doc = await enviar(admin, quien, 'factura', (num) => {
        const { factura, total } = armarFactura({
          numeracion: { prefijo: num.prefijo, consecutivo: num.consecutivo, resolucion: num.resolucion },
          cliente: armarCliente(cliente as ClienteVS | null, num.municipio_id, body.consumidor_final === true),
          items: (items ?? []).map((i) => ({ ...i, cantidad: Number(i.cantidad), precio_total: Number(i.precio_total) })),
          descuentoPct: Number(cot.descuento_pct), ivaPct: Number(cot.iva_pct), totalCotizacion: Number(cot.total),
          credito: cot.condicion_pago === 'credito' ? { dias: Number(cliente?.dias_credito ?? 30) } : null,
          metodoPago: pagos?.[0]?.metodo_pago ?? null,
          notas: `Cotización ${cot.numero}${cot.notas ? ` · ${cot.notas}` : ''}`,
        })
        return { documento: factura, total }
      }, { cotizacion_id: cot.id })
      return responder({ documento: doc })
    }

    // ── Vidriería: anular una factura con nota crédito ────────────────────────
    if (accion === 'anular') {
      if (quien.tipo !== 'vidrieria') throw new ErrorUsuario('Anula desde la cuenta de la vidriería', 403)
      if (!ROLES_ANULAN.includes(quien.rol)) throw new ErrorUsuario('Solo el dueño o un administrador anulan facturas', 403)
      const motivo = String(body.motivo ?? '').trim()
      if (motivo.length < 5) throw new ErrorUsuario('Escribe el motivo de la anulación')
      const fac = await documentoDe(admin, quien, body.documento_id)
      if (fac.tipo !== 'factura' || fac.estado !== 'aprobado') throw new ErrorUsuario('Solo se anula una factura aprobada')
      if (fac.anulada) throw new ErrorUsuario('Esta factura ya está anulada', 409)

      const doc = await enviar(admin, quien, 'nota_credito', (num) => ({
        documento: armarNotaAnulacion({
          factura: fac.payload, numeroFactura: fac.numero, cufe: fac.cufe,
          fechaFactura: String(fac.payload.date), numeracion: { prefijo: num.prefijo, consecutivo: num.consecutivo, resolucion: null }, motivo,
        }),
        total: Number(fac.total),
      }), { referencia_id: fac.id, cotizacion_id: fac.cotizacion_id ?? undefined, motivo })
      if (doc?.estado === 'aprobado') await marcarAnulada(admin, fac.id)
      return responder({ documento: doc })
    }

    // ── Ambos: consultar y archivos ───────────────────────────────────────────
    if (accion === 'consultar' || accion === 'archivo') {
      const doc = await documentoDe(admin, quien, body.documento_id)
      const api = await llaveDe(admin, doc.empresa_id)
      const numero = doc.numero ?? doc.numero_solicitado

      if (accion === 'consultar') {
        const r = await api.consultar(numero)
        const dian = r.json?.estado_dian
        const pendiente = doc.estado === 'incierto' ||
          (doc.estado === 'enviando' && Date.now() - new Date(doc.created_at).getTime() > 3 * 60_000)
        if (pendiente && dian?.aprobado === true) {
          const d = r.json.documento ?? {}
          await admin.from('fe_documentos').update({
            estado: 'aprobado', numero: d.numero ?? numero, cufe: d.cufe, qr: d.qr, consulta_dian: d.consulta_dian,
            fecha_dian: d.fecha, mensaje: dian.mensaje, updated_at: new Date().toISOString(),
          }).eq('id', doc.id)
          if (doc.tipo === 'nota_credito' && doc.referencia_id) await marcarAnulada(admin, doc.referencia_id)
        } else if (pendiente && r.status === 404 && doc.ambiente === 'produccion') {
          // En producción el número es nuestro: si DB Factus no lo tiene, no llegó.
          // (En pruebas DB Factus pone su propio número y no se puede buscar por el nuestro.)
          await admin.from('fe_documentos').update({
            estado: 'rechazado', mensaje: 'El documento no llegó a la DIAN. Puedes volver a enviarlo.',
            error_codigo: 'no_llego', updated_at: new Date().toISOString(),
          }).eq('id', doc.id)
        }
        return responder({ status: r.status, estado_dian: dian ?? null, error: r.json?.error ?? null })
      }

      const tipo = body.tipo as 'pdf' | 'xml' | 'attached'
      if (!['pdf', 'xml', 'attached'].includes(tipo)) throw new ErrorUsuario('Archivo desconocido')
      if (doc.estado !== 'aprobado') throw new ErrorUsuario('El documento no está aprobado: no tiene archivos')
      const a = await api.archivo(numero, tipo)
      if (!a.ok) throw new ErrorUsuario(a.json?.error?.mensaje ?? 'No se pudo descargar el archivo', 502)
      return new Response(a.bytes, {
        headers: { ...cors, 'Content-Type': a.tipo, 'Content-Disposition': `attachment; filename="${a.nombre}"` },
      })
    }

    throw new ErrorUsuario('Acción desconocida')
  } catch (e) {
    if (e instanceof ErrorUsuario) return responder({ error: e.message }, e.status)
    if (e instanceof ErrorFactura) return responder({ error: e.message, codigo: e.codigo }, 422)
    console.error('facturacion:', e instanceof Error ? e.message : e)
    return responder({ error: 'Error interno de facturación' }, 500)
  }
})
