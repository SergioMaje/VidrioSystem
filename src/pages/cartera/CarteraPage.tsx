import { FranjaCifras } from '@/components/shared/FranjaCifras'
import { FiltroYBusqueda } from '@/components/shared/FiltroYBusqueda'
import { ListaMovil, FilaMovil } from '@/components/shared/ListaMovil'
import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Handshake, Search } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { AccionesCuentaCobro } from '@/components/shared/AccionesCuentaCobro'
import type { OrigenNavegacion } from '@/components/shared/EnlaceDocumento'
import { useCartera } from '@/hooks/useCartera'
import { ESTADO_CARTERA_CONFIG, textoVenceTrasEntrega, tramoMora } from '@/lib/pagos'
import { ESTADOS_ORDEN_CONFIG } from '@/lib/estadosOrden'
import { cn, formatCOP, formatFecha, nombreCompleto } from '@/lib/utils'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import type { EstadoCartera, FilaCartera } from '@/types/database'

const nombreCliente = (f: FilaCartera) => f.cliente_empresa ?? nombreCompleto({ nombre: f.cliente_nombre, apellido: f.cliente_apellido })

/** Lo que importa para cobrar va primero: lo vencido, luego lo que vence pronto. */
const ORDEN_ESTADO: Record<EstadoCartera, number> = { vencida: 0, pendiente: 1, parcial: 2, sin_emitir: 3, pagada: 4 }

/**
 * Cartera: lo que deben las cotizaciones aprobadas con pago en $0. Muestra
 * cada una con su cuenta de cobro, el vencimiento y la mora. Los pagos se
 * registran como abonos desde la cotización.
 */
export function CarteraPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { data: filas, isLoading } = useCartera()
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState<'abiertas' | EstadoCartera | 'todas'>('abiertas')

  const abiertas = useMemo(() => (filas ?? []).filter((f) => f.estado !== 'pagada'), [filas])

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (filas ?? [])
      .filter((f) =>
        estado === 'todas' ? true : estado === 'abiertas' ? f.estado !== 'pagada' : f.estado === estado
      )
      .filter((f) =>
        !q ||
        nombreCliente(f).toLowerCase().includes(q) ||
        f.cotizacion_numero.toLowerCase().includes(q) ||
        (f.cuenta_cobro_numero ?? '').toLowerCase().includes(q) ||
        (f.orden_compra ?? '').toLowerCase().includes(q)
      )
      .sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || b.dias_mora - a.dias_mora)
  }, [filas, busqueda, estado])

  // El plazo solo corre desde la entrega: lo que aún no se entrega (cuenta sin
  // fecha de vencimiento) va aparte y no entra en la antigüedad.
  const resumen = useMemo(() => {
    const tramos = new Map<string, number>()
    let total = 0
    let vencido = 0
    let porVencer = 0
    let porEntregar = 0
    let nPorEntregar = 0
    let sinCuenta = 0
    for (const f of abiertas) {
      total += f.saldo
      if (!f.cuenta_cobro_id) {
        sinCuenta += f.saldo
        continue
      }
      if (!f.fecha_vencimiento) {
        porEntregar += f.saldo
        nPorEntregar += 1
        continue
      }
      if (f.estado === 'vencida') vencido += f.saldo
      else porVencer += f.saldo
      const tramo = tramoMora(f.dias_mora)
      tramos.set(tramo, (tramos.get(tramo) ?? 0) + f.saldo)
    }
    return { total, vencido, porVencer, porEntregar, nPorEntregar, sinCuenta, tramos }
  }, [abiertas])

  const origen: OrigenNavegacion = { desde: location.pathname + location.search, desdeEtiqueta: 'Cartera' }

  return (
    <div className="space-y-4">
      <FranjaCifras
        cifras={[
          {
            titulo: 'Por cobrar',
            valor: formatCOP(resumen.total),
            nota: resumen.sinCuenta > 0
              ? `${formatCOP(resumen.sinCuenta)} sin cuenta de cobro vigente`
              : `${abiertas.length} cotizaci${abiertas.length === 1 ? 'ón' : 'ones'} con pago en $0`,
          },
          { titulo: 'Vencido', valor: formatCOP(resumen.vencido), tono: resumen.vencido > 0 ? 'rojo' : undefined, nota: resumen.vencido > 0 ? 'Cobrar primero' : 'Nada vencido' },
          { titulo: 'Por vencer', valor: formatCOP(resumen.porVencer), nota: 'Entregadas, dentro del plazo' },
          {
            titulo: 'Por entregar',
            valor: formatCOP(resumen.porEntregar),
            nota: `${resumen.nPorEntregar} trabajo${resumen.nPorEntregar === 1 ? '' : 's'}: el plazo corre al entregar`,
          },
        ]}
      />

      {resumen.tramos.size > 0 && (() => {
        // Antigüedad de la deuda como una sola barra, igual que el almacenamiento del iPhone.
        const TRAMOS = [
          { t: 'Al día', color: 'bg-apple-verde' },
          { t: '1–30 días', color: 'bg-apple-amarillo' },
          { t: '31–60 días', color: 'bg-apple-naranja' },
          { t: 'Más de 60 días', color: 'bg-apple-rojo' },
        ].filter(({ t }) => resumen.tramos.has(t))
        const total = TRAMOS.reduce((suma, { t }) => suma + resumen.tramos.get(t)!, 0) || 1
        return (
          <div className="rounded-2xl bg-superficie/70 px-5 py-4 shadow-[0_0_0_0.5px_rgba(0,0,0,0.06)]">
            <p className="text-[13px] text-gris-500">Antigüedad de la deuda</p>
            <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-gris-900/[0.06]">
              {TRAMOS.map(({ t, color }) => (
                <div key={t} className={color} style={{ width: `${(resumen.tramos.get(t)! / total) * 100}%` }} title={t} />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px]">
              {TRAMOS.map(({ t, color }) => (
                <span key={t} className="flex items-center gap-1.5 text-gris-500">
                  <span className={cn('h-2 w-2 rounded-full', color)} aria-hidden />
                  {t}
                  <span className="font-medium tabular-nums text-gris-900">{formatCOP(resumen.tramos.get(t)!)}</span>
                </span>
              ))}
            </div>
          </div>
        )
      })()}

      <FiltroYBusqueda
        className="sm:hidden"
        busqueda={busqueda}
        onBusqueda={setBusqueda}
        placeholder="Buscar por cliente, número u orden de compra…"
        grupos={[{
          valor: estado,
          todas: 'abiertas',
          onCambio: (v) => setEstado(v as typeof estado),
          opciones: [
            { valor: 'abiertas', etiqueta: 'Por cobrar' },
            ...Object.entries(ESTADO_CARTERA_CONFIG).map(([valor, { label }]) => ({ valor, etiqueta: label })),
            { valor: 'todas', etiqueta: 'Todas' },
          ],
        }]}
      />
      <div className="hidden gap-3 sm:flex sm:flex-row sm:items-center">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-busqueda
            placeholder="Buscar por cliente, número u orden de compra…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={estado} onValueChange={(v) => setEstado(v as typeof estado)}>
          <SelectTrigger className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="abiertas">Por cobrar</SelectItem>
            {Object.entries(ESTADO_CARTERA_CONFIG).map(([key, { label }]) => (
              <SelectItem key={key} value={key}>{label}</SelectItem>
            ))}
            <SelectItem value="todas">Todas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : visibles.length === 0 ? (
            <EmptyState
              icon={Handshake}
              title={(filas ?? []).length === 0 ? 'No hay nada por cobrar' : 'Nada en este filtro'}
              description="Aprueba una cotización con pago en $0 para verla aquí"
            />
          ) : (
            <>
            <ListaMovil>
              {visibles.map((f) => {
                const cfg = ESTADO_CARTERA_CONFIG[f.estado]
                return (
                  <FilaMovil
                    key={f.cotizacion_id}
                    titulo={nombreCliente(f)}
                    subtitulo={`${f.cotizacion_numero}${f.dias_mora > 0 ? ` · ${f.dias_mora} días de mora` : f.fecha_vencimiento ? ` · vence ${formatFecha(f.fecha_vencimiento)}` : ''}`}
                    valor={<span className="font-medium">{formatCOP(f.saldo)}</span>}
                    detalle={<Badge variant={cfg.variant}>{cfg.label}</Badge>}
                    onClick={() => navigate(`/cotizaciones/${f.cotizacion_id}`, { state: origen })}
                  />
                )
              })}
            </ListaMovil>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Cotización</th>
                    <th className="px-4 py-3">Cuenta de cobro</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((f) => {
                    const cfg = ESTADO_CARTERA_CONFIG[f.estado]
                    return (
                      <tr
                        key={f.cotizacion_id}
                        {...FILA_NAVEGABLE}
                        className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                        onClick={() => navigate(`/cotizaciones/${f.cotizacion_id}`, { state: origen })}
                      >
                        <td className="max-w-0 px-4 py-3" style={{ width: '34%' }}>
                          <div className="truncate font-medium text-gris-900">{nombreCliente(f)}</div>
                          {f.cliente_documento && <div className="text-xs tabular-nums text-gris-500">{f.cliente_documento}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="whitespace-nowrap font-medium tabular-nums text-gris-900">{f.cotizacion_numero}</div>
                          <div className="whitespace-nowrap text-xs text-gris-500">
                            {f.orden_compra && <>OC {f.orden_compra}</>}
                            {f.orden_compra && f.orden_numero && ' · '}
                            {f.orden_numero && f.orden_estado && <>{f.orden_numero} ({ESTADOS_ORDEN_CONFIG[f.orden_estado].label.toLowerCase()})</>}
                          </div>
                        </td>
                        {/* El menú de impresión no debe abrir la cotización. */}
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          {f.cuenta_cobro_id && f.cuenta_cobro_numero ? (
                            <AccionesCuentaCobro cuentaId={f.cuenta_cobro_id} numero={f.cuenta_cobro_numero} />
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        {/* Estado y vencimiento juntos: se lee «Vencida · 278 días de mora». */}
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={cfg.variant}>{cfg.label}</Badge>
                          <div className="mt-0.5 text-xs text-gris-500">
                            {f.fecha_vencimiento ? (
                              <>
                                {formatFecha(f.fecha_vencimiento)}
                                {f.dias_mora > 0 && <span className="text-apple-rojo-texto"> · {f.dias_mora} días de mora</span>}
                              </>
                            ) : f.dias_plazo != null ? (
                              textoVenceTrasEntrega(f.dias_plazo)
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="font-semibold tabular-nums text-gris-900">{formatCOP(f.saldo)}</div>
                          {f.saldo !== f.total && <div className="text-xs tabular-nums text-gris-500">de {formatCOP(f.total)}</div>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

