import { useMemo } from 'react'
import { Download, Info } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useMovimientosPeriodo } from '@/hooks/useMovimientosCaja'
import { useLiquidacionesPeriodo } from '@/hooks/useTrabajadores'
import { CATEGORIA_GASTO_LABEL, esGastoVivo, esReversoAnulacion } from '@/lib/pagos'
import { TIPO_MOVIMIENTO_EMPLEADO, etiquetaQuincena } from '@/lib/quincenas'
import { cn, formatCOP, formatFecha } from '@/lib/utils'
import type { CategoriaGasto, FormaPagoLiquidacion } from '@/types/database'

export interface IngresosPeriodo {
  efectivo: number
  /** Transferencias, tarjeta y desembolsos de financieras (ya sin comisión). */
  bancario: number
  total: number
}

interface Props {
  desde: string
  hasta: string
  ingresos: IngresosPeriodo
  cargandoIngresos: boolean
  onExportar: (filas: string[][], nombre: string) => void
}

const FORMA_PAGO: Record<FormaPagoLiquidacion, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  por_fuera: 'Por fuera',
}

/** Las de la nómina van juntas y arriba: es lo que más se consulta. */
const ORDEN_CATEGORIAS: CategoriaGasto[] = [
  'nomina', 'prestamo', 'proveedor', 'servicios', 'transporte', 'domicilio',
  'papeleria', 'refrigerio', 'retiro', 'otro',
]

/**
 * Resultado del período en base caja: lo que entró menos lo que salió.
 *
 * - Ingresos: la misma cifra de la pestaña Ingresos (cobros vigentes y
 *   desembolsos de financieras).
 * - Gastos: los de caja vigentes, por categoría. Los reversos de anulación no
 *   cuentan porque el cobro anulado tampoco cuenta como ingreso.
 * - La nómina pagada por fuera de caja (liquidaciones "por fuera") se suma
 *   aparte: no pasó por la caja pero sí es plata que salió.
 *
 * No es la utilidad contable: el material solo descuenta si se pagó desde la
 * caja como gasto Proveedor.
 */
export function ResultadoTab({ desde, hasta, ingresos, cargandoIngresos, onExportar }: Props) {
  const { data: movimientos, isLoading: cargandoGastos } = useMovimientosPeriodo(desde, hasta)
  const { data: liquidaciones, isLoading: cargandoLiq } = useLiquidacionesPeriodo(desde, hasta)

  const gastosPorCategoria = useMemo(() => {
    const mapa = new Map<CategoriaGasto, { total: number; cantidad: number }>()
    for (const m of movimientos ?? []) {
      if (!esGastoVivo(m) || esReversoAnulacion(m)) continue
      const actual = mapa.get(m.categoria) ?? { total: 0, cantidad: 0 }
      actual.total += Number(m.monto)
      actual.cantidad += 1
      mapa.set(m.categoria, actual)
    }
    return ORDEN_CATEGORIAS
      .filter((c) => mapa.has(c))
      .map((c) => ({ categoria: c, ...mapa.get(c)! }))
  }, [movimientos])

  const nomina = useMemo(() => {
    const filas = (liquidaciones ?? []).map((l) => {
      let salario = 0
      let extras = 0
      let descuentos = 0
      for (const m of l.movimientos) {
        if (m.anulado_at) continue
        if (m.tipo === 'salario') salario += Number(m.monto)
        else if (TIPO_MOVIMIENTO_EMPLEADO[m.tipo].aFavor) extras += Number(m.monto)
        else descuentos += Number(m.monto)
      }
      return { liquidacion: l, salario, extras, descuentos, pagado: Math.max(0, Number(l.neto)) }
    })
    const totales = filas.reduce(
      (acc, f) => ({
        salario: acc.salario + f.salario,
        extras: acc.extras + f.extras,
        descuentos: acc.descuentos + f.descuentos,
        pagado: acc.pagado + f.pagado,
        porFuera: acc.porFuera + (f.liquidacion.forma_pago === 'por_fuera' ? f.pagado : 0),
      }),
      { salario: 0, extras: 0, descuentos: 0, pagado: 0, porFuera: 0 },
    )
    return { filas, totales }
  }, [liquidaciones])

  const totalGastosCaja = gastosPorCategoria.reduce((s, g) => s + g.total, 0)
  const totalEgresos = totalGastosCaja + nomina.totales.porFuera
  const resultado = ingresos.total - totalEgresos
  const totalNomina = (gastosPorCategoria.find((g) => g.categoria === 'nomina')?.total ?? 0) + nomina.totales.porFuera

  if (cargandoIngresos || cargandoGastos || cargandoLiq) return <LoadingSpinner className="py-12" />

  const exportar = () => {
    const filas: string[][] = [
      ['Concepto', 'Monto COP'],
      ['Ingresos en efectivo', String(ingresos.efectivo)],
      ['Ingresos bancarios', String(ingresos.bancario)],
      ['Total ingresos', String(ingresos.total)],
      ...gastosPorCategoria.map((g) => [`Gasto: ${CATEGORIA_GASTO_LABEL[g.categoria]}`, String(g.total)]),
      ...(nomina.totales.porFuera > 0 ? [['Gasto: Nómina pagada por fuera de caja', String(nomina.totales.porFuera)]] : []),
      ['Total gastos', String(totalEgresos)],
      ['Resultado', String(resultado)],
    ]
    onExportar(filas, `resultado-${desde}_${hasta}.csv`)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Cifra titulo="Ingresos" valor={ingresos.total} clase="text-emerald-700" />
        <Cifra titulo="Gastos" valor={totalEgresos} clase="text-amber-700" />
        <Cifra titulo="Nómina pagada" valor={totalNomina} />
        <Cifra
          titulo={resultado >= 0 ? 'Quedó' : 'Faltó'}
          valor={Math.abs(resultado)}
          clase={resultado >= 0 ? 'text-emerald-700' : 'text-destructive'}
          destacado
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">Ingresos − gastos</CardTitle>
            <Button variant="outline" size="sm" onClick={exportar}>
              <Download className="mr-2 h-4 w-4" />
              Descargar
            </Button>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <tbody>
                <Fila etiqueta="Ingresos en efectivo" valor={ingresos.efectivo} />
                <Fila etiqueta="Ingresos bancarios (transferencia, tarjeta, financieras)" valor={ingresos.bancario} />
                <Fila etiqueta="Total ingresos" valor={ingresos.total} fuerte />
                {gastosPorCategoria.length === 0 && nomina.totales.porFuera === 0 && (
                  <tr><td colSpan={2} className="py-2 text-muted-foreground">Sin gastos en el período.</td></tr>
                )}
                {gastosPorCategoria.map((g) => (
                  <Fila
                    key={g.categoria}
                    etiqueta={`${CATEGORIA_GASTO_LABEL[g.categoria]} (${g.cantidad})`}
                    valor={-g.total}
                  />
                ))}
                {nomina.totales.porFuera > 0 && (
                  <Fila etiqueta="Nómina pagada por fuera de caja" valor={-nomina.totales.porFuera} />
                )}
                <Fila etiqueta="Total gastos" valor={-totalEgresos} fuerte />
                <tr className="border-t-2 border-foreground">
                  <td className="py-2 font-bold">{resultado >= 0 ? 'Quedó' : 'Faltó'}</td>
                  <td className={cn('py-2 text-right font-mono text-base font-bold', resultado < 0 && 'text-destructive')}>
                    {formatCOP(resultado)}
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Es lo que entró menos lo que salió de plata en el período, no la utilidad contable: el material
              solo se descuenta si se pagó desde la caja como gasto Proveedor. Los préstamos cuentan el día en que
              salen; cuando se descuentan, la nómina que se paga es menor.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Nómina liquidada en el período</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {nomina.filas.length === 0 ? (
              <p className="px-6 pb-6 text-sm text-muted-foreground">
                Sin liquidaciones de Trabajadores en el período.
                {totalNomina > 0 && ' La nómina de arriba se registró directo en Caja.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">Trabajador</th>
                      <th className="px-3 py-2 text-right">Salario</th>
                      <th className="px-3 py-2 text-right">Extras</th>
                      <th className="px-3 py-2 text-right">Descuentos</th>
                      <th className="px-3 py-2 text-right">Pagado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nomina.filas.map(({ liquidacion: l, salario, extras, descuentos, pagado }) => (
                      <tr key={l.id} className="border-b">
                        <td className="px-3 py-2">
                          <p className="font-medium">{l.empleado?.nombre ?? '—'}</p>
                          <p className="text-xs text-muted-foreground">
                            {etiquetaQuincena(l.quincena)} · {formatFecha(l.created_at)}
                            {pagado > 0 && ` · ${FORMA_PAGO[l.forma_pago]}`}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{formatCOP(salario)}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatCOP(extras)}</td>
                        <td className="px-3 py-2 text-right font-mono">{descuentos > 0 ? `−${formatCOP(descuentos)}` : formatCOP(0)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">{formatCOP(pagado)}</td>
                      </tr>
                    ))}
                    <tr className="bg-muted/40 font-semibold">
                      <td className="px-3 py-2">Total</td>
                      <td className="px-3 py-2 text-right font-mono">{formatCOP(nomina.totales.salario)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatCOP(nomina.totales.extras)}</td>
                      <td className="px-3 py-2 text-right font-mono">−{formatCOP(nomina.totales.descuentos)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatCOP(nomina.totales.pagado)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function Cifra({ titulo, valor, clase, destacado }: { titulo: string; valor: number; clase?: string; destacado?: boolean }) {
  return (
    <Card className={cn(destacado && 'border-foreground/30')}>
      <CardContent className="p-5">
        <p className="text-xs font-medium uppercase text-muted-foreground">{titulo}</p>
        <p className={cn('font-mono text-2xl font-bold', clase)}>{formatCOP(valor)}</p>
      </CardContent>
    </Card>
  )
}

function Fila({ etiqueta, valor, fuerte }: { etiqueta: string; valor: number; fuerte?: boolean }) {
  return (
    <tr className={cn(fuerte && 'border-b font-semibold')}>
      <td className="py-1.5 pr-3">{etiqueta}</td>
      <td className={cn('py-1.5 text-right font-mono', valor < 0 && 'text-amber-700')}>
        {valor < 0 ? `−${formatCOP(-valor)}` : formatCOP(valor)}
      </td>
    </tr>
  )
}
