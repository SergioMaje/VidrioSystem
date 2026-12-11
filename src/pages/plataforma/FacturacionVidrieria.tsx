import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, FileText, KeyRound, Loader2, PlugZap, RefreshCw } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import {
  descargarArchivoFE, invocarFacturacion, NOMBRE_ESTADO_FE, NOMBRE_TIPO_FE, useConsultarDocumento, type DocumentoFE,
} from '@/hooks/useFacturacion'
import { cn, formatCOP, mensajeError } from '@/lib/utils'
import { Aviso, Cargando, Desplegable, Etiqueta, Seccion, Vacio, type Tono } from './componentes'
import { boton, td, th } from './estilos'
import { fechaHoraCorta, haceCuanto } from './fechas'
import { sinCodigo } from './negocio'
import { useSudo } from './useSudo'

/**
 * Facturación electrónica de una vidriería (DB Factus), desde el panel de plataforma.
 *
 * El superadmin carga la llave que DB Factus le dio a la vidriería (va a Vault: después
 * solo se ve la pista dbf_test_…d67e), elige la numeración, prueba la conexión y prende
 * la facturación. Guardar pide el modo sudo, como las demás acciones delicadas.
 */

type Config = {
  activa: boolean
  ambiente: 'sandbox' | 'produccion'
  llave_pista: string | null
  llave_cargada_at: string | null
  prefijo_factura: string
  resolucion_factura: string | null
  siguiente_factura: number
  prefijo_nc: string
  siguiente_nc: number
  municipio_id: number
  ultima_prueba_at: string | null
  ultima_prueba: Prueba | null
  aprobados: number
  rechazados: number
  inciertos: number
}

type Prueba = {
  ok: boolean
  status: number
  ambiente: string | null
  empresa: { nombre?: string; nit?: string } | null
  emisor: { nombre?: string; nit?: string } | null
  paquete: { comprados: number; usados: number; disponibles: number } | null
  certificado_vence: string | null
  cobro: string | null
  error: { codigo: string; mensaje: string } | null
}

// Los municipios que trae la documentación de DB Factus. La tabla completa (1.122) la
// entregan a pedido; mientras llega, estas son las ciudades principales.
const MUNICIPIOS: { valor: string; etiqueta: string }[] = [
  { valor: '149', etiqueta: 'Bogotá D.C.' },
  { valor: '1', etiqueta: 'Medellín' },
  { valor: '1006', etiqueta: 'Cali' },
  { valor: '126', etiqueta: 'Barranquilla' },
  { valor: '150', etiqueta: 'Cartagena' },
  { valor: '846', etiqueta: 'Bucaramanga' },
  { valor: '780', etiqueta: 'Cúcuta' },
  { valor: '832', etiqueta: 'Pereira' },
  { valor: '319', etiqueta: 'Manizales' },
  { valor: '605', etiqueta: 'Neiva' },
]

const TONO_ESTADO: Record<DocumentoFE['estado'], Tono> = {
  aprobado: 'emerald',
  rechazado: 'red',
  incierto: 'amber',
  enviando: 'stone',
}

function useConfigFE(empresaId: string) {
  return useQuery({
    queryKey: ['plataforma', 'fe', 'config', empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_fe_config', { p_empresa_id: empresaId })
      if (error) throw error
      return (data as Config[])[0]
    },
  })
}

function useDocumentosFE(empresaId: string) {
  return useQuery({
    queryKey: ['plataforma', 'fe', 'documentos', empresaId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('plataforma_fe_documentos', { p_empresa_id: empresaId })
      if (error) throw error
      return data as DocumentoFE[]
    },
  })
}

export function FacturacionVidrieria({ empresaId }: { empresaId: string }) {
  const { data: config, isLoading } = useConfigFE(empresaId)
  if (isLoading || !config) return <Cargando filas={4} />
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Estado config={config} empresaId={empresaId} />
        <Llave config={config} empresaId={empresaId} />
      </div>
      <Numeracion config={config} empresaId={empresaId} />
      <Documentos empresaId={empresaId} />
    </div>
  )
}

// ── Estado y prueba de conexión ─────────────────────────────────────────────

function Estado({ config, empresaId }: { config: Config; empresaId: string }) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const probar = useMutation({
    mutationFn: () => invocarFacturacion<Prueba>({ accion: 'probar', empresa_id: empresaId }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['plataforma', 'fe', 'config', empresaId] }),
    onError: (e) => toast({ title: 'No se pudo probar', description: mensajeError(e, ''), variant: 'destructive' }),
  })
  const p = probar.data ?? config.ultima_prueba
  const tono: Tono = !config.llave_pista ? 'stone' : config.activa ? 'emerald' : 'amber'
  const estado = !config.llave_pista ? 'Sin configurar' : config.activa ? 'Factura' : 'Configurada, apagada'

  return (
    <Seccion
      titulo="Facturación electrónica"
      descripcion="DB Factus envía las facturas a la DIAN con la llave de esta vidriería."
      className="lg:col-span-2"
      accion={
        <button
          type="button"
          className={boton('contorno', true)}
          disabled={!config.llave_pista || probar.isPending}
          onClick={() => probar.mutate()}
        >
          {probar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
          Probar conexión
        </button>
      }
    >
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Dato titulo="Estado"><Etiqueta tono={tono}>{estado}</Etiqueta></Dato>
        <Dato titulo="Ambiente">{config.ambiente === 'sandbox' ? 'Pruebas (sin validez fiscal)' : 'Producción'}</Dato>
        <Dato titulo="Documentos aprobados">{config.aprobados}</Dato>
        <Dato titulo="Rechazados · en verificación">{config.rechazados} · {config.inciertos}</Dato>
      </dl>

      {p && (
        <div className="mt-5 border-t border-gris-100 pt-4 text-sm">
          {p.ok ? (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-medium text-gris-900">
                <CheckCircle2 className="h-4 w-4 text-apple-verde" />
                DB Factus responde
                {!probar.data && config.ultima_prueba_at && (
                  <span className="font-normal text-gris-400">· {haceCuanto(config.ultima_prueba_at)}</span>
                )}
              </p>
              {p.empresa?.nombre && <p className="text-gris-600">Cuenta: {p.empresa.nombre}{p.empresa.nit && ` · NIT ${p.empresa.nit}`}</p>}
              {p.emisor?.nombre && <p className="text-gris-600">Emisor de pruebas: {p.emisor.nombre}</p>}
              {p.paquete && (
                <p className="text-gris-600">
                  Paquete: {p.paquete.disponibles} disponibles de {p.paquete.comprados} ({p.paquete.usados} usados)
                </p>
              )}
              {p.certificado_vence && <p className="text-gris-600">Certificado de firma vence: {p.certificado_vence}</p>}
              {p.cobro && <p className="text-gris-500">{p.cobro}</p>}
            </div>
          ) : (
            <p className="text-apple-rojo-texto">
              No conecta ({p.status}): {p.error?.mensaje ?? 'respuesta inesperada'}
            </p>
          )}
        </div>
      )}
    </Seccion>
  )
}

function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gris-500">{titulo}</dt>
      <dd className="mt-0.5 text-gris-900">{children}</dd>
    </div>
  )
}

// ── Llave ───────────────────────────────────────────────────────────────────

function Llave({ config, empresaId }: { config: Config; empresaId: string }) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { conSudo } = useSudo()
  const [llave, setLlave] = useState('')
  const [guardando, setGuardando] = useState(false)
  const valida = /^dbf_(test_)?[A-Za-z0-9]{48}$/.test(llave.trim())

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setGuardando(true)
    try {
      const pista = await conSudo(async () => {
        const { data, error } = await supabase.rpc('plataforma_fe_guardar_llave', { p_empresa_id: empresaId, p_llave: llave.trim() })
        if (error) throw error
        return data as string
      })
      if (pista) {
        setLlave('')
        toast({ title: 'Llave guardada', description: `Quedó como ${pista}. Prueba la conexión.` })
        qc.invalidateQueries({ queryKey: ['plataforma', 'fe'] })
      }
    } catch (err) {
      toast({ title: 'No se pudo guardar la llave', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Seccion titulo="Llave de DB Factus" descripcion="Se guarda cifrada. Después de guardarla solo se ven los últimos 4 caracteres.">
      <form onSubmit={guardar} className="space-y-3" autoComplete="off">
        {config.llave_pista && (
          <p className="flex items-center gap-2 text-sm">
            <KeyRound className="h-4 w-4 text-gris-400" />
            <span className="font-mono text-gris-900">{config.llave_pista}</span>
            {config.llave_cargada_at && <span className="text-xs text-gris-400">{fechaHoraCorta(config.llave_cargada_at)}</span>}
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="llave-fe">{config.llave_pista ? 'Reemplazar llave' : 'Llave'}</Label>
          <Input
            id="llave-fe"
            type="password"
            spellCheck={false}
            autoComplete="new-password"
            placeholder="dbf_test_… o dbf_…"
            value={llave}
            onChange={(e) => setLlave(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {llave && !valida
              ? 'Debe empezar por dbf_ (producción) o dbf_test_ (pruebas) y tener 48 caracteres después.'
              : 'La llave define el ambiente: dbf_test_ es de pruebas, dbf_ es real.'}
          </p>
        </div>
        <button type="submit" className={cn(boton('tinta'), 'w-full')} disabled={!valida || guardando}>
          {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
          Guardar llave
        </button>
      </form>
    </Seccion>
  )
}

// ── Numeración y encendido ──────────────────────────────────────────────────

function Numeracion({ config, empresaId }: { config: Config; empresaId: string }) {
  const qc = useQueryClient()
  const { toast } = useToast()
  const { conSudo } = useSudo()
  const [f, setF] = useState(() => aFormulario(config))
  const [guardando, setGuardando] = useState(false)
  useEffect(() => setF(aFormulario(config)), [config])

  const sandbox = config.ambiente === 'sandbox'
  const cambio = JSON.stringify(f) !== JSON.stringify(aFormulario(config))

  const guardar = async (activa: boolean) => {
    setGuardando(true)
    try {
      const hecho = await conSudo(async () => {
        const { error } = await supabase.rpc('plataforma_fe_guardar', {
          p_empresa_id: empresaId, p_activa: activa, p_ambiente: config.ambiente,
          p_prefijo_factura: f.prefijo_factura, p_resolucion_factura: f.resolucion_factura,
          p_siguiente_factura: Number(f.siguiente_factura), p_prefijo_nc: f.prefijo_nc,
          p_siguiente_nc: Number(f.siguiente_nc), p_municipio_id: Number(f.municipio_id),
        })
        if (error) throw error
        return true
      })
      if (hecho) {
        toast({ title: activa ? 'Facturación electrónica activa' : 'Facturación electrónica apagada' })
        qc.invalidateQueries({ queryKey: ['plataforma', 'fe'] })
        qc.invalidateQueries({ queryKey: ['plataforma', 'eventos'] })
      }
    } catch (err) {
      toast({ title: 'No se pudo guardar', description: sinCodigo(mensajeError(err, '')), variant: 'destructive' })
    } finally {
      setGuardando(false)
    }
  }

  const prefijoValido = (p: string) => /^[A-Za-z0-9]{1,4}$/.test(p)
  const listo = prefijoValido(f.prefijo_factura) && prefijoValido(f.prefijo_nc) &&
    Number(f.siguiente_factura) > 0 && Number(f.siguiente_nc) > 0 && (sandbox || !!f.resolucion_factura.trim())

  return (
    <Seccion
      titulo="Numeración"
      descripcion={sandbox
        ? 'En pruebas DB Factus pone su propia numeración (SETP, NC). Esto se usa al pasar a producción.'
        : 'La de la resolución de facturación de la vidriería. Un número rechazado por la DIAN se vuelve a usar.'}
    >
      {!config.llave_pista && (
        <div className="mb-4">
          <Aviso tono="aviso" titulo="Falta la llave" compacto>Carga la llave de DB Factus antes de encender la facturación.</Aviso>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CampoTexto id="fe-prefijo" label="Prefijo de factura" value={f.prefijo_factura} onChange={(v) => setF({ ...f, prefijo_factura: v.toUpperCase() })} />
        <CampoTexto id="fe-resolucion" label="Resolución de facturación" value={f.resolucion_factura} placeholder={sandbox ? 'No se usa en pruebas' : 'Ej.: 18764000000001'} onChange={(v) => setF({ ...f, resolucion_factura: v })} />
        <CampoTexto id="fe-siguiente" label="Siguiente factura" value={f.siguiente_factura} inputMode="numeric" onChange={(v) => setF({ ...f, siguiente_factura: v.replace(/\D/g, '') })} />
        <CampoTexto id="fe-prefijo-nc" label="Prefijo de nota crédito" value={f.prefijo_nc} onChange={(v) => setF({ ...f, prefijo_nc: v.toUpperCase() })} />
        <CampoTexto id="fe-siguiente-nc" label="Siguiente nota crédito" value={f.siguiente_nc} inputMode="numeric" onChange={(v) => setF({ ...f, siguiente_nc: v.replace(/\D/g, '') })} />
        <div className="space-y-1.5">
          <Label>Municipio por defecto</Label>
          <Desplegable
            etiqueta="Municipio por defecto"
            valor={f.municipio_id}
            onCambio={(v) => setF({ ...f, municipio_id: v })}
            opciones={MUNICIPIOS.map((m) => ({ valor: m.valor, etiqueta: m.etiqueta }))}
            className="w-full"
          />
          <p className="text-xs text-muted-foreground">Para los clientes que no tienen municipio.</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {config.activa ? (
          <>
            <button type="button" className={boton('peligro')} disabled={guardando} onClick={() => guardar(false)}>Apagar facturación</button>
            <button type="button" className={boton('tinta')} disabled={!cambio || !listo || guardando} onClick={() => guardar(true)}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar cambios
            </button>
          </>
        ) : (
          <button type="button" className={boton('tinta')} disabled={!config.llave_pista || !listo || guardando} onClick={() => guardar(true)}>
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar y encender facturación
          </button>
        )}
      </div>
    </Seccion>
  )
}

function aFormulario(c: Config) {
  return {
    prefijo_factura: c.prefijo_factura,
    resolucion_factura: c.resolucion_factura ?? '',
    siguiente_factura: String(c.siguiente_factura),
    prefijo_nc: c.prefijo_nc,
    siguiente_nc: String(c.siguiente_nc),
    municipio_id: String(c.municipio_id),
  }
}

function CampoTexto({ id, label, value, onChange, placeholder, inputMode }: {
  id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; inputMode?: 'numeric'
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} placeholder={placeholder} inputMode={inputMode} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

// ── Documentos ──────────────────────────────────────────────────────────────

function Documentos({ empresaId }: { empresaId: string }) {
  const { data: docs, isLoading } = useDocumentosFE(empresaId)
  const consultar = useConsultarDocumento()
  const { toast } = useToast()
  const [bajando, setBajando] = useState<string | null>(null)

  const bajar = async (doc: DocumentoFE) => {
    setBajando(doc.id)
    try {
      await descargarArchivoFE(doc, 'pdf')
    } catch (e) {
      toast({ title: 'No se pudo descargar', description: mensajeError(e, ''), variant: 'destructive' })
    } finally {
      setBajando(null)
    }
  }

  return (
    <Seccion titulo="Documentos enviados" descripcion="Los últimos 200, del más nuevo al más viejo. Incluye los rechazados." sinRelleno>
      {isLoading ? (
        <Cargando filas={3} />
      ) : (docs ?? []).length === 0 ? (
        <Vacio>Esta vidriería todavía no ha enviado documentos.</Vacio>
      ) : (
        <div className="divide-y divide-gris-100 md:divide-y-0">
          {/* En el celular, tarjetas; en pantalla grande, tabla. Sin scroll lateral. */}
          <table className="hidden w-full text-sm md:table">
            <thead className="border-b border-gris-100">
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Documento</th>
                <th className={th}>Estado</th>
                <th className={cn(th, 'text-right')}>Total</th>
                <th className={th}><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gris-100">
              {docs!.map((d) => (
                <tr key={d.id} className="align-top">
                  <td className={cn(td, 'whitespace-nowrap tabular-nums text-gris-500')}>{fechaHoraCorta(d.created_at)}</td>
                  <td className={td}>
                    <p className="font-medium text-gris-900">{NOMBRE_TIPO_FE[d.tipo]} {d.numero ?? d.numero_solicitado}</p>
                    {d.estado !== 'aprobado' && d.mensaje && <p className="mt-0.5 max-w-md text-xs text-gris-500">{d.mensaje}</p>}
                    {d.motivo && <p className="mt-0.5 text-xs text-gris-500">Motivo: {d.motivo}</p>}
                  </td>
                  <td className={td}><Etiqueta tono={TONO_ESTADO[d.estado]}>{NOMBRE_ESTADO_FE[d.estado]}</Etiqueta></td>
                  <td className={cn(td, 'text-right tabular-nums')}>{d.total != null ? formatCOP(d.total) : '—'}</td>
                  <td className={cn(td, 'whitespace-nowrap text-right')}>
                    <Acciones d={d} bajando={bajando === d.id} onPdf={() => bajar(d)} onConsultar={() => consultar.mutate(d.id)} consultando={consultar.isPending && consultar.variables === d.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-gris-100 md:hidden">
            {docs!.map((d) => (
              <li key={d.id} className="space-y-1.5 px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-gris-900">{NOMBRE_TIPO_FE[d.tipo]} {d.numero ?? d.numero_solicitado}</p>
                  <span className="tabular-nums">{d.total != null ? formatCOP(d.total) : '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Etiqueta tono={TONO_ESTADO[d.estado]}>{NOMBRE_ESTADO_FE[d.estado]}</Etiqueta>
                  <span className="text-xs tabular-nums text-gris-400">{fechaHoraCorta(d.created_at)}</span>
                </div>
                {d.estado !== 'aprobado' && d.mensaje && <p className="text-xs text-gris-500">{d.mensaje}</p>}
                <Acciones d={d} bajando={bajando === d.id} onPdf={() => bajar(d)} onConsultar={() => consultar.mutate(d.id)} consultando={consultar.isPending && consultar.variables === d.id} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Seccion>
  )
}

function Acciones({ d, bajando, onPdf, onConsultar, consultando }: {
  d: DocumentoFE; bajando: boolean; onPdf: () => void; onConsultar: () => void; consultando: boolean
}) {
  return (
    <div className="inline-flex flex-wrap gap-1.5">
      {d.estado === 'aprobado' && (
        <button type="button" className={boton('contorno', true)} onClick={onPdf} disabled={bajando}>
          {bajando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
          PDF
        </button>
      )}
      {d.estado === 'aprobado' && d.consulta_dian && (
        <a href={d.consulta_dian} target="_blank" rel="noreferrer" className={boton('contorno', true)}>
          <ExternalLink className="h-3.5 w-3.5" />
          DIAN
        </a>
      )}
      {(d.estado === 'incierto' || d.estado === 'enviando') && (
        <button type="button" className={boton('contorno', true)} onClick={onConsultar} disabled={consultando}>
          {consultando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Verificar
        </button>
      )}
    </div>
  )
}
