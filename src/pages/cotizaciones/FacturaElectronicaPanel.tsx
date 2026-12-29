import { useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, ExternalLink, FileText, Loader2, ReceiptText, RefreshCw, Undo2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  descargarArchivoFE, NOMBRE_ESTADO_FE, NOMBRE_TIPO_FE, useAnularFactura, useConsultarDocumento,
  useDocumentosCotizacion, useEmitirFactura, useEstadoFacturacion, type DocumentoFE,
} from '@/hooks/useFacturacion'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { esAdministrador } from '@/lib/roles'
import { cn, formatCOP, formatFechaHora, mensajeError, nombreCompleto } from '@/lib/utils'
import type { Cliente, Cotizacion } from '@/types/database'

const FACTURABLES = ['aprobada', 'vendida']

/**
 * Factura electrónica de la cotización (DB Factus). Solo aparece si la vidriería tiene
 * la facturación activa (la enciende el superadmin). Emite la factura, muestra lo que
 * respondió la DIAN, descarga PDF y XML, y anula con nota crédito.
 */
export function FacturaElectronicaPanel({ cotizacion, cliente }: {
  cotizacion: Pick<Cotizacion, 'id' | 'numero' | 'estado' | 'total'>
  cliente: Pick<Cliente, 'nombre' | 'apellido' | 'documento' | 'email'> | null
}) {
  const { data: fe } = useEstadoFacturacion()
  const { data: docs = [] } = useDocumentosCotizacion(fe?.activa ? cotizacion.id : undefined)
  const { usuario } = useAuth()
  const [emitir, setEmitir] = useState(false)
  const [anular, setAnular] = useState<DocumentoFE | null>(null)

  if (!fe?.activa) return null

  // `docs` viene del más nuevo al más viejo.
  const facturas = docs.filter((d) => d.tipo === 'factura')
  const notas = docs.filter((d) => d.tipo === 'nota_credito')
  const viva = facturas.find((d) => d.estado !== 'rechazado' && !d.anulada)
  const anuladas = facturas.filter((d) => d.anulada)
  const ultimoRechazo = facturas[0]?.estado === 'rechazado' ? facturas[0] : undefined
  const notaDe = (f: DocumentoFE) => notas.find((n) => n.referencia_id === f.id && n.estado === 'aprobado')
  const notaRechazada = viva ? notas.find((n) => n.referencia_id === viva.id && n.estado === 'rechazado') : undefined
  const puedeFacturar = usuario?.rol !== 'bodega' && FACTURABLES.includes(cotizacion.estado)
  const puedeAnular = esAdministrador(usuario?.rol)

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <ReceiptText className="h-4 w-4" />
          Factura electrónica
        </CardTitle>
        {fe.ambiente === 'sandbox' && (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-gris-900/[0.05] px-2.5 py-0.5 text-xs text-gris-500" title="Documentos de prueba ante la DIAN: no tienen validez fiscal">
            Pruebas<span className="hidden sm:inline"> · sin validez fiscal</span>
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {viva ? (
          <DocumentoFila doc={viva} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-gris-500">
              {!FACTURABLES.includes(cotizacion.estado)
                ? 'Se puede facturar cuando la cotización esté aprobada o vendida.'
                : anuladas.length > 0
                  ? 'La factura anterior quedó anulada. Puedes emitir la corregida.'
                  : 'Esta cotización aún no tiene factura electrónica.'}
            </p>
            {puedeFacturar && (
              <Button size="sm" onClick={() => setEmitir(true)}>
                <ReceiptText className="mr-1.5 h-4 w-4" />
                {ultimoRechazo ? 'Volver a intentar' : anuladas.length > 0 ? 'Emitir nueva factura' : 'Emitir factura electrónica'}
              </Button>
            )}
          </div>
        )}

        {!viva && ultimoRechazo && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">La DIAN no aprobó el último intento ({formatFechaHora(ultimoRechazo.created_at)})</p>
              <p className="text-red-800">{ultimoRechazo.mensaje}</p>
            </div>
          </div>
        )}

        {notaRechazada && <p className="text-red-700">No se pudo anular: {notaRechazada.mensaje}</p>}

        {viva?.estado === 'aprobado' && puedeAnular && (
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" className="text-gris-500" onClick={() => setAnular(viva)}>
              <Undo2 className="mr-1.5 h-4 w-4" />
              Anular factura con nota crédito
            </Button>
          </div>
        )}

        {anuladas.length > 0 && (
          <div className="space-y-2 border-t border-gris-900/[0.06] pt-3">
            <p className="text-xs text-gris-500">Anuladas</p>
            {anuladas.map((f) => {
              const nc = notaDe(f)
              return (
                <div key={f.id} className="space-y-2">
                  <DocumentoFila doc={f} anulada />
                  {nc && <DocumentoFila doc={nc} />}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {emitir && (
        <EmitirDialog cotizacion={cotizacion} cliente={cliente} sandbox={fe.ambiente === 'sandbox'} onClose={() => setEmitir(false)} />
      )}
      {anular && <AnularDialog factura={anular} cotizacionId={cotizacion.id} onClose={() => setAnular(null)} />}
    </Card>
  )
}

function DocumentoFila({ doc, anulada = false }: { doc: DocumentoFE; anulada?: boolean }) {
  const { toast } = useToast()
  const consultar = useConsultarDocumento()
  const [bajando, setBajando] = useState<string | null>(null)

  const bajar = async (tipo: 'pdf' | 'xml' | 'attached') => {
    setBajando(tipo)
    try {
      await descargarArchivoFE(doc, tipo)
    } catch (e) {
      toast({ title: 'No se pudo descargar', description: mensajeError(e, 'Intenta de nuevo'), variant: 'destructive' })
    } finally {
      setBajando(null)
    }
  }

  const Icono = doc.estado === 'aprobado' ? CheckCircle2 : doc.estado === 'rechazado' ? AlertCircle : Clock
  return (
    <div className="space-y-2 rounded-lg border border-gris-900/[0.08] px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-gris-900">
            {NOMBRE_TIPO_FE[doc.tipo]} {doc.numero ?? doc.numero_solicitado}
            {anulada && <span className="ml-2 text-xs font-normal text-red-700">ANULADA</span>}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-gris-500">
            <Icono className={cn('h-3.5 w-3.5', doc.estado === 'rechazado' && 'text-red-600')} />
            {NOMBRE_ESTADO_FE[doc.estado]}
            {doc.fecha_dian && ` · ${doc.fecha_dian}`}
            {doc.total != null && ` · ${formatCOP(doc.total)}`}
          </p>
          {doc.motivo && <p className="text-xs text-gris-500">Motivo: {doc.motivo}</p>}
          {doc.estado === 'incierto' && (
            <p className="mt-1 text-xs text-gris-500">La DIAN no respondió a tiempo. No la vuelvas a emitir: verifica su estado.</p>
          )}
        </div>
        {(doc.estado === 'incierto' || doc.estado === 'enviando') && (
          <Button size="sm" variant="outline" disabled={consultar.isPending} onClick={() => consultar.mutate(doc.id)}>
            {consultar.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1.5 h-4 w-4" />}
            Verificar ahora
          </Button>
        )}
      </div>
      {doc.estado === 'aprobado' && (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => bajar('pdf')} disabled={!!bajando}>
            {bajando === 'pdf' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileText className="mr-1.5 h-4 w-4" />}
            PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => bajar('attached')} disabled={!!bajando} title="Archivo oficial para el programa contable del cliente (se entrega junto con el PDF). Para leer la factura, usa el PDF.">
            {bajando === 'attached' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileText className="mr-1.5 h-4 w-4" />}
            XML para el cliente
          </Button>
          {doc.consulta_dian && (
            <Button size="sm" variant="ghost" asChild>
              <a href={doc.consulta_dian} target="_blank" rel="noreferrer">
                <ExternalLink className="mr-1.5 h-4 w-4" />
                Ver en la DIAN
              </a>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function EmitirDialog({ cotizacion, cliente, sandbox, onClose }: {
  cotizacion: Pick<Cotizacion, 'id' | 'numero' | 'total'>
  cliente: Pick<Cliente, 'nombre' | 'apellido' | 'documento' | 'email'> | null
  sandbox: boolean
  onClose: () => void
}) {
  const { toast } = useToast()
  const emitir = useEmitirFactura(cotizacion.id)
  const sinDatos = !cliente?.documento?.trim()
  const [consumidorFinal, setConsumidorFinal] = useState(sinDatos)
  const [error, setError] = useState<string | null>(null)

  const enviar = async () => {
    setError(null)
    try {
      const r = await emitir.mutateAsync({ consumidorFinal })
      const d = r.documento
      if (d.estado === 'aprobado') {
        toast({ title: `Factura ${d.numero} aprobada por la DIAN`, description: r.ya_existia ? 'Ya estaba emitida.' : undefined })
        onClose()
      } else if (d.estado === 'incierto') {
        toast({ title: 'Factura en verificación', description: d.mensaje ?? undefined })
        onClose()
      } else {
        setError(d.mensaje ?? 'La DIAN rechazó la factura.')
      }
    } catch (e) {
      setError(mensajeError(e, 'No se pudo emitir la factura'))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !emitir.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Emitir factura electrónica</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="divide-y divide-gris-900/[0.06] rounded-lg border border-gris-900/[0.08] px-3">
            <div className="flex justify-between py-2"><span className="text-gris-500">Cotización</span><span>{cotizacion.numero}</span></div>
            <div className="flex justify-between gap-3 py-2">
              <span className="text-gris-500">Cliente</span>
              <span className="text-right">
                {consumidorFinal ? 'Consumidor final' : cliente ? nombreCompleto(cliente) : '—'}
                {!consumidorFinal && cliente?.documento && <span className="block text-xs text-gris-500">{cliente.documento} · {cliente.email || 'sin correo'}</span>}
              </span>
            </div>
            <div className="flex justify-between py-2"><span className="text-gris-500">Total</span><span className="font-medium tabular-nums">{formatCOP(cotizacion.total)}</span></div>
          </div>
          {!sinDatos && (
            <Label className="flex cursor-pointer items-start gap-2 font-normal">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={consumidorFinal} onChange={(e) => setConsumidorFinal(e.target.checked)} />
              <span>
                Factura sin nombre del cliente («consumidor final»)
                <span className="mt-0.5 block text-xs text-gris-500">
                  Para quien no pide factura a su nombre. Si el cliente la necesita para su contabilidad o su
                  empresa, déjalo sin marcar: la factura sale con su nombre, documento y correo.
                </span>
              </span>
            </Label>
          )}
          {sinDatos && <p className="text-gris-500">El cliente no tiene cédula ni NIT guardados: la factura sale como «consumidor final», sin su nombre. Si la necesita a su nombre, completa sus datos en Clientes.</p>}
          <p className="text-gris-500">
            {sandbox
              ? 'Ambiente de pruebas: la DIAN la valida, pero no tiene validez fiscal ni se cobra.'
              : 'La factura se envía a la DIAN y no se puede borrar: si hay un error, se corrige con una nota crédito.'}
          </p>
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-red-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={emitir.isPending}>Cancelar</Button>
          <Button onClick={enviar} disabled={emitir.isPending}>
            {emitir.isPending ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Enviando a la DIAN…</> : 'Emitir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AnularDialog({ factura, cotizacionId, onClose }: { factura: DocumentoFE; cotizacionId: string; onClose: () => void }) {
  const { toast } = useToast()
  const anular = useAnularFactura(cotizacionId)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)

  const enviar = async () => {
    setError(null)
    try {
      const r = await anular.mutateAsync({ documentoId: factura.id, motivo })
      if (r.documento.estado === 'aprobado') {
        toast({ title: `Nota crédito ${r.documento.numero} aprobada`, description: `La factura ${factura.numero} quedó anulada ante la DIAN.` })
        onClose()
      } else {
        setError(r.documento.mensaje ?? 'La DIAN rechazó la nota crédito.')
      }
    } catch (e) {
      setError(mensajeError(e, 'No se pudo anular la factura'))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !anular.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anular la factura {factura.numero}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-gris-500">
            Una factura electrónica no se borra: se anula con una <strong className="font-medium text-gris-900">nota crédito</strong> por
            el total ({formatCOP(factura.total ?? 0)}) que se envía a la DIAN. Esto no anula la cotización ni sus cobros en VidrioSystem.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="motivo-nc">Motivo</Label>
            <textarea
              id="motivo-nc"
              className="min-h-[72px] w-full rounded-md border border-gris-900/[0.12] bg-white px-3 py-2 text-base sm:text-sm"
              placeholder="Ej.: el cliente cambió las medidas y se rehace la cotización"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/60 px-3 py-2 text-red-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={anular.isPending}>Cancelar</Button>
          <Button variant="destructive" onClick={enviar} disabled={anular.isPending || motivo.trim().length < 5}>
            {anular.isPending ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Enviando a la DIAN…</> : 'Anular factura'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
