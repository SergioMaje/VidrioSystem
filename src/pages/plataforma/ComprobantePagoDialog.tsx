import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, Loader2, Printer } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useComprobantePago } from '@/hooks/usePlataforma'
import { useToast } from '@/hooks/useToast'
import { cn, formatCOP, mensajeError } from '@/lib/utils'
import { Esqueleto } from './componentes'
import { codigoVerificacion, descargarComprobantePdf, imprimirComprobante, numeroComprobante, periodoPago } from './comprobante'
import { boton } from './estilos'
import { fechaCorta, fechaHoraCorta } from './fechas'
import { nombrePlan } from './negocio'

/** Ventana con el detalle de un pago y su comprobante para descargar o imprimir. */
export function ComprobantePagoDialog({ pagoId, onCerrar }: { pagoId: string | null; onCerrar: () => void }) {
  const { data: c, isLoading, error } = useComprobantePago(pagoId)
  const { toast } = useToast()
  const [descargando, setDescargando] = useState(false)

  const descargar = async () => {
    if (!c) return
    setDescargando(true)
    try {
      await descargarComprobantePdf(c)
      toast({ title: `Comprobante ${numeroComprobante(c.numero)} descargado`, variant: 'success' })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo descargar el comprobante'), variant: 'destructive' })
    } finally {
      setDescargando(false)
    }
  }

  const imprimir = () => {
    if (!c) return
    try {
      imprimirComprobante(c)
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo abrir el comprobante'), variant: 'destructive' })
    }
  }

  const fiscales = c ? [c.nit && `NIT ${c.nit}`, [c.direccion, c.ciudad].filter(Boolean).join(', '), c.telefono, c.email].filter(Boolean) : []

  return (
    <Dialog open={!!pagoId} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        {/* Cabecera: el monto grande, como un recibo de Apple Pay. */}
        <div className="flex flex-col items-center px-6 pb-5 pt-7 text-center">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-apple-verde/15">
            <CheckCircle2 className="h-6 w-6 text-apple-verde" strokeWidth={2.2} />
          </span>
          <DialogTitle className="text-[13px] font-medium text-gris-500">
            Pago recibido{c && ` · ${numeroComprobante(c.numero)}`}
          </DialogTitle>
          {isLoading || !c ? (
            <Esqueleto className="mt-2 h-9 w-40" />
          ) : (
            <p className="mt-1 text-[34px] font-semibold leading-tight tracking-[-0.02em] text-gris-900 tabular-nums">{formatCOP(c.valor)}</p>
          )}
          <DialogDescription className="mt-1 text-sm text-gris-500">
            {c ? (
              <>
                de{' '}
                <Link to={`/plataforma/vidrierias/${c.empresa_id}`} onClick={onCerrar} className="font-medium text-apple-azul hover:underline">
                  {c.empresa_nombre}
                </Link>{' '}
                el {fechaCorta(c.fecha)}
              </>
            ) : (
              'Cargando el pago…'
            )}
          </DialogDescription>
        </div>

        <div className="space-y-4 px-5 pb-5">
          {error ? (
            <p className="rounded-xl bg-apple-rojo/10 px-4 py-3 text-sm text-apple-rojo-texto">{mensajeError(error, 'No se pudo cargar el pago')}</p>
          ) : (
            <>
              <Grupo>
                <Dato etiqueta="Medio">{c?.metodo}</Dato>
                <Dato etiqueta="Referencia">{c && (c.referencia ?? <span className="text-gris-400">Sin referencia</span>)}</Dato>
                <Dato etiqueta="Periodo pagado">{c && periodoPago(c)}</Dato>
                <Dato etiqueta="Plan">{c && `${nombrePlan(c.plan)} · ${formatCOP(c.valor_plan)} / ${c.plan === 'anual' ? 'año' : 'mes'}`}</Dato>
              </Grupo>
              <Grupo>
                <Dato etiqueta="Datos de la vidriería">
                  {c && (fiscales.length ? fiscales.map((f) => <span key={f as string} className="block">{f}</span>) : <span className="text-gris-400">Sin NIT ni dirección</span>)}
                </Dato>
                <Dato etiqueta="Registró">{c && (c.registrado_por_email ?? '—')}</Dato>
                <Dato etiqueta="Registrado el">{c && fechaHoraCorta(c.registrado_at)}</Dato>
                <Dato etiqueta="Verificación">{c && <span className="font-mono text-xs tracking-wide">{codigoVerificacion(c.id)}</span>}</Dato>
              </Grupo>
            </>
          )}

          <div className="flex gap-2 pt-1">
            <button type="button" className={cn(boton('contorno'), 'flex-1')} onClick={imprimir} disabled={!c}>
              <Printer className="h-4 w-4" />
              Imprimir
            </button>
            <button type="button" className={cn(boton('tinta'), 'flex-1')} onClick={descargar} disabled={!c || descargando}>
              {descargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Descargar PDF
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Lista agrupada al estilo de Ajustes: filas con etiqueta a la izquierda y valor a la derecha. */
function Grupo({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-gris-900/[0.06] rounded-xl bg-gris-900/[0.035] px-4">{children}</dl>
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-gris-500">{etiqueta}</dt>
      <dd className="min-w-0 break-words text-right text-gris-900">{children ?? <Esqueleto className="ml-auto h-4 w-24" />}</dd>
    </div>
  )
}
