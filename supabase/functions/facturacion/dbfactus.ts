// Adaptador de DB Factus: lo único que conoce su URL, sus rutas y sus códigos.
// Si algún día se cambia de proveedor, se reemplaza este archivo y nada más.
//
// La llave llega por parámetro (sale de Vault) y nunca se escribe en un log.
// DBFACTUS_URL permite apuntar a un simulador local en las pruebas automáticas:
// la política de DB Factus prohíbe las pruebas de carga y de seguridad contra su API.

const BASE = (Deno.env.get('DBFACTUS_URL') ?? 'https://dbfactus.com/api/v1').replace(/\/$/, '')

// La forma del JSON la define DB Factus y cambia según la ruta.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonDbFactus = Record<string, any>
export type Respuesta = { status: number; json: JsonDbFactus }

export const RUTA_POR_TIPO: Record<string, string> = {
  factura: '/facturas',
  nota_credito: '/notas-credito',
  nota_debito: '/notas-debito',
  documento_soporte: '/documentos-soporte',
  nota_ajuste: '/notas-ajuste',
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class DbFactus {
  constructor(private llave: string) {}

  private headers() {
    return { Authorization: `Bearer ${this.llave}`, 'Content-Type': 'application/json' }
  }

  /**
   * Petición JSON. Un 429 (otro documento en proceso) se reintenta hasta 3 veces cada 3 s.
   * Un corte de red o un tiempo agotado se devuelve como 502 `envio_incierto`: el
   * documento pudo quedar aprobado y hay que consultarlo antes de reenviar.
   */
  async pedir(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown): Promise<Respuesta> {
    for (let intento = 0; ; intento++) {
      let res: Response
      try {
        res = await fetch(BASE + ruta, {
          method: metodo,
          headers: this.headers(),
          body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(100_000),
        })
      } catch {
        return { status: 502, json: { ok: false, error: { codigo: 'envio_incierto', mensaje: 'Sin respuesta de DB Factus' } } }
      }
      let json: JsonDbFactus
      try {
        json = await res.json()
      } catch {
        json = { ok: false, error: { codigo: 'respuesta_invalida', mensaje: `DB Factus respondió ${res.status} sin JSON` } }
      }
      if (res.status === 429 && intento < 3) {
        await esperar(3000)
        continue
      }
      return { status: res.status, json }
    }
  }

  cuenta() {
    return this.pedir('GET', '/cuenta')
  }

  enviar(tipo: string, documento: unknown) {
    const ruta = RUTA_POR_TIPO[tipo]
    if (!ruta) throw new Error(`Tipo de documento desconocido: ${tipo}`)
    return this.pedir('POST', ruta, documento)
  }

  consultar(numero: string) {
    return this.pedir('GET', `/documentos/${encodeURIComponent(numero)}`)
  }

  /** PDF, XML o AttachedDocument. Un 404 `archivo_no_disponible` se reintenta 3 veces. */
  async archivo(numero: string, tipo: 'pdf' | 'xml' | 'attached') {
    for (let intento = 0; ; intento++) {
      const res = await fetch(`${BASE}/documentos/${encodeURIComponent(numero)}/${tipo}`, {
        headers: { Authorization: `Bearer ${this.llave}` },
        signal: AbortSignal.timeout(60_000),
      })
      if (res.ok) {
        return {
          ok: true as const,
          bytes: new Uint8Array(await res.arrayBuffer()),
          tipo: res.headers.get('content-type') ?? 'application/octet-stream',
          nombre: /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${numero}.${tipo === 'pdf' ? 'pdf' : 'xml'}`,
        }
      }
      const json = await res.json().catch(() => ({}))
      if (res.status === 404 && json?.error?.codigo === 'archivo_no_disponible' && intento < 3) {
        await esperar(2000)
        continue
      }
      return { ok: false as const, status: res.status, json }
    }
  }
}

/** Lo que importa de una respuesta de envío, con la notificación RUT01 aparte. */
export function leerDocumento(r: Respuesta) {
  const d = r.json?.documento ?? {}
  const errores: string[] = d?.dian?.errores ?? []
  const aprobado = (r.status === 201 || r.status === 200) && d?.aprobado === true
  const codigo: string | undefined = r.json?.error?.codigo
  let estado: 'aprobado' | 'rechazado' | 'incierto'
  if (aprobado) estado = 'aprobado'
  else if (r.status === 502 || codigo === 'envio_incierto' || codigo === 'respuesta_invalida') estado = 'incierto'
  else estado = 'rechazado'
  return {
    estado,
    aprobado,
    numero: d?.numero as string | undefined,
    cufe: d?.cufe as string | undefined,
    qr: d?.qr as string | undefined,
    consulta: d?.consulta_dian as string | undefined,
    fecha: d?.fecha as string | undefined,
    mensaje: (d?.dian?.mensaje ?? r.json?.error?.mensaje) as string | undefined,
    errores,
    codigo,
    repetido: r.json?.repetido === true,
    numeroUsado: codigo === 'numero_ya_usado',
  }
}
