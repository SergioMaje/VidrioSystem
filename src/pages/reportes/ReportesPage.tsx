import { useState } from 'react'
import { traerTodo } from '@/lib/traerTodo'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { FranjaCifras } from '@/components/shared/FranjaCifras'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Ban, Banknote, Download, FileSpreadsheet, HandCoins, Landmark } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { supabase } from '@/lib/supabase'
import { fechaISOLocal, finDeDia, formatCantidad, formatCOP, formatDuracion, formatFecha, formatFechaHora, nombreCompleto } from '@/lib/utils'
import { useHistorialCaja, useResumenSesiones } from '@/hooks/useCajaSesiones'
import type { ResumenSesion, SesionCajaHistorial } from '@/hooks/useCajaSesiones'
import { useVentasPeriodo } from '@/hooks/useVentasCaja'
import { useDesembolsos } from '@/hooks/useFinancieras'
import { ResumenVentasSesion } from '@/pages/caja/ResumenVentasSesion'
import { EnlaceDocumento } from '@/components/shared/EnlaceDocumento'
import { EncabezadoTurno } from '@/pages/caja/cierre/EncabezadoTurno'
import { BotonImprimirCierre } from '@/pages/caja/cierre/BotonImprimirCierre'
import { BadgeAnulada } from '@/pages/caja/AnularVentaDialog'
import { Monto } from '@/pages/caja/cierre/Monto'
import { FinancierasTab } from './FinancierasTab'
import { ResultadoTab } from './ResultadoTab'
import { useAuth } from '@/hooks/useAuth'
import { METODO_PAGO_LABEL, TIPO_PAGO_LABEL, destinoDePago, esPagoFinanciera, esVentaAnulada, origenDeVenta } from '@/lib/pagos'
import type { Venta } from '@/types/database'

type ItemValorizado = {
  id: string
  nombre: string
  codigo: string
  stock_actual: number
  precio_costo: number
  valor_total: number
  categoria: string
  unidad: string
}

type CotizacionReporte = {
  id: string
  numero: string
  created_at: string
  estado: string
  total: number
  cliente: string
  items_count: number
}

/** Debe cubrir el enum `estado_cotizacion` completo, o el estado cae al fallback gris. */
const ESTADO_VARIANTS: Record<string, 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline'> = {
  borrador: 'secondary',
  enviada: 'default',
  aprobada: 'success',
  rechazada: 'destructive',
  vencida: 'warning',
  vendida: 'success',
  anulada: 'destructive',
}

type MetodoPago = Venta['metodo_pago']

const METODO_VARIANTS: Record<MetodoPago, 'default' | 'secondary' | 'success' | 'outline'> = {
  efectivo: 'success',
  transferencia: 'default',
  tarjeta: 'secondary',
  financiera: 'outline',
}

/**
 * Dinero que entró cada día. Lo vendido a crédito de financiera va aparte
 * (`credito`) y no suma al total: ese dinero entra el día del desembolso.
 */
type ResumenDia = {
  fecha: string
  efectivo: number
  transferencia: number
  tarjeta: number
  desembolsos: number
  total: number
  credito: number
}

const TABS = ['inventario', 'ventas', 'ingresos', 'resultado', 'financieras', 'caja'] as const

function exportarCSV(filas: string[][], nombreArchivo: string) {
  const contenido = filas.map((fila) => fila.map((celda) => `"${String(celda).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob(['﻿' + contenido], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo
  a.click()
  URL.revokeObjectURL(url)
}

/** Lo que de verdad entró en el turno: efectivo, transferencia y tarjeta sin anulados. El crédito de financiera no. */
const dineroRecibido = (r: ResumenSesion) => r.vigente_efectivo + r.vigente_transferencia + r.vigente_tarjeta

export function ReportesPage() {
  // Fecha local, no UTC: `toISOString()` ya adelanta el día a las 7 p.m. en Colombia.
  const hoy = fechaISOLocal(new Date())
  const hace30 = fechaISOLocal(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))

  const [desde, setDesde] = useState(hace30)
  const [hasta, setHasta] = useState(hoy)
  const [sesionDetalle, setSesionDetalle] = useState<SesionCajaHistorial | null>(null)

  // La pestaña va en la URL para que el dashboard pueda enlazar directo a Financieras.
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const { usuario } = useAuth()
  // Resultado muestra nómina y lo que quedó: es del admin.
  const esAdmin = usuario?.rol === 'admin'
  const tabValida = (TABS as readonly string[]).includes(tabParam ?? '') && (tabParam !== 'resultado' || esAdmin)
  const tab = tabValida ? (tabParam as string) : 'inventario'
  const cambiarTab = (valor: string) => setSearchParams({ tab: valor }, { replace: true })

  const { data: historialCaja, isLoading: loadingCaja } = useHistorialCaja({ desde, hasta })
  const { data: resumenSesiones } = useResumenSesiones()

  const { data: inventario, isLoading: loadingInv } = useQuery({
    queryKey: ['reporte_inventario'],
    queryFn: async () => {
      const data = await traerTodo((d, h) => supabase
        .from('items_inventario')
        .select('id, nombre, codigo, stock_actual, precio_costo, categoria:categorias(nombre), unidad_medida:unidades_medida(simbolo)')
        .eq('activo', true)
        .order('nombre')
        .order('id')
        .range(d, h))

      return (data ?? []).map((item) => ({
        id: item.id,
        nombre: item.nombre,
        codigo: item.codigo,
        stock_actual: item.stock_actual,
        precio_costo: item.precio_costo,
        valor_total: item.stock_actual * item.precio_costo,
        categoria: (item.categoria as unknown as { nombre: string } | null)?.nombre ?? '—',
        unidad: (item.unidad_medida as unknown as { simbolo: string } | null)?.simbolo ?? '—',
      })) as ItemValorizado[]
    },
  })

  const { data: ventas, isLoading: loadingVentas } = useQuery({
    queryKey: ['reporte_ventas', desde, hasta],
    queryFn: async () => {
      const data = await traerTodo((d, h) => supabase
        .from('cotizaciones')
        .select('id, numero, created_at, estado, total, cliente:clientes(nombre, apellido), cotizacion_items(id)')
        .gte('created_at', desde)
        .lt('created_at', finDeDia(hasta))
        .order('created_at', { ascending: false })
        .order('id')
        .range(d, h))

      return (data ?? []).map((c) => {
        const cliente = c.cliente as unknown as { nombre: string; apellido: string } | null
        const items = c.cotizacion_items as { id: string }[] | null
        return {
          id: c.id,
          numero: c.numero,
          created_at: c.created_at,
          estado: c.estado,
          total: c.total ?? 0,
          cliente: cliente ? nombreCompleto(cliente) : '—',
          items_count: items?.length ?? 0,
        } as CotizacionReporte
      })
    },
    enabled: !!desde && !!hasta,
  })

  const { data: pagosPeriodo, isLoading: loadingIngresos } = useVentasPeriodo(desde, hasta)
  // Un cobro anulado no es venta ni ingreso: sale de todos los totales y del CSV,
  // y se consulta aparte en "Ver anuladas" con su motivo.
  const ingresos = pagosPeriodo?.filter((v) => !esVentaAnulada(v))
  const anuladas = (pagosPeriodo ?? []).filter(esVentaAnulada)
  const [verAnuladas, setVerAnuladas] = useState(false)
  // Reportes largos: 50 filas y «Ver 50 más», igual que las listas (el total sí suma todo).
  const pagInv = useMostrarMas(inventario ?? [], 'inventario')
  const pagVentas = useMostrarMas(ventas ?? [], `${desde}|${hasta}`)
  const { data: desembolsos } = useDesembolsos(desde, hasta)
  const desembolsosVivos = (desembolsos ?? []).filter((d) => !d.anulado_at)

  // Ingresos separados por destino del dinero: efectivo = cajón físico, bancario =
  // cuentas. Lo vendido a crédito de financiera no es ingreso el día de la venta:
  // entra al banco el día del desembolso, por lo que llegó (ya sin comisión).
  const totalesMetodo: Record<MetodoPago, number> = { efectivo: 0, tarjeta: 0, transferencia: 0, financiera: 0 }
  let creditoPendiente = 0
  let comisionPendiente = 0
  for (const v of ingresos ?? []) {
    totalesMetodo[v.metodo_pago] += v.monto
    if (esPagoFinanciera(v) && !v.desembolso_id) {
      creditoPendiente += v.monto
      comisionPendiente += v.comision_estimada ?? 0
    }
  }
  const totalDesembolsos = desembolsosVivos.reduce((s, d) => s + d.monto_recibido, 0)
  const comisionReal = desembolsosVivos.reduce((s, d) => s + d.comision_real, 0)
  const totalBancario = totalesMetodo.transferencia + totalesMetodo.tarjeta + totalDesembolsos
  const totalIngresos = totalesMetodo.efectivo + totalBancario
  const totalPagosClientes = (ingresos ?? []).reduce((s, v) => s + v.monto, 0)

  const resumenPorDia: ResumenDia[] = (() => {
    const mapa = new Map<string, ResumenDia>()
    const vacio = (fecha: string): ResumenDia => ({
      fecha, efectivo: 0, transferencia: 0, tarjeta: 0, desembolsos: 0, total: 0, credito: 0,
    })
    for (const v of ingresos ?? []) {
      // Fecha local (no UTC): una venta de la tarde no debe contarse en el día siguiente
      const fecha = fechaISOLocal(v.created_at)
      const dia = mapa.get(fecha) ?? vacio(fecha)
      if (v.metodo_pago === 'financiera') {
        dia.credito += v.monto
      } else {
        dia[v.metodo_pago] += v.monto
        dia.total += v.monto
      }
      mapa.set(fecha, dia)
    }
    for (const d of desembolsosVivos) {
      // `fecha` ya es un date local: no pasa por fechaISOLocal.
      const dia = mapa.get(d.fecha) ?? vacio(d.fecha)
      dia.desembolsos += d.monto_recibido
      dia.total += d.monto_recibido
      mapa.set(d.fecha, dia)
    }
    return Array.from(mapa.values()).sort((a, b) => b.fecha.localeCompare(a.fecha))
  })()

  const totalInventario = inventario?.reduce((acc, item) => acc + item.valor_total, 0) ?? 0
  const totalVentas = ventas?.reduce((acc, cot) => acc + cot.total, 0) ?? 0
  const totalVendidas = ventas?.filter((c) => c.estado === 'vendida').reduce((acc, c) => acc + c.total, 0) ?? 0

  const exportarInventario = () => {
    if (!inventario) return
    const encabezado = ['Código', 'Nombre', 'Categoría', 'Unidad', 'Existencias', 'Costo unitario', 'Valor total']
    const filas = inventario.map((item) => [
      item.codigo,
      item.nombre,
      item.categoria,
      item.unidad,
      String(item.stock_actual),
      String(item.precio_costo),
      String(item.valor_total),
    ])
    exportarCSV([encabezado, ...filas], `inventario_valorizado_${hoy}.csv`)
  }

  const exportarVentas = () => {
    if (!ventas) return
    const encabezado = ['N° Cotización', 'Fecha', 'Cliente', 'Estado', 'Ítems', 'Total COP']
    const filas = ventas.map((c) => [
      c.numero,
      formatFecha(c.created_at),
      c.cliente,
      c.estado,
      String(c.items_count),
      String(c.total),
    ])
    exportarCSV([encabezado, ...filas], `ventas_${desde}_${hasta}.csv`)
  }

  const exportarResumenIngresos = () => {
    if (!resumenPorDia.length) return
    const encabezado = [
      'Fecha', 'Efectivo COP', 'Transferencia COP', 'Tarjeta COP', 'Desembolsos financieras COP',
      'Total recibido COP', 'Vendido a crédito COP (no suma)',
    ]
    const filas = resumenPorDia.map((d) => [
      d.fecha,
      String(d.efectivo),
      String(d.transferencia),
      String(d.tarjeta),
      String(d.desembolsos),
      String(d.total),
      String(d.credito),
    ])
    const totales = [
      'TOTAL', String(totalesMetodo.efectivo), String(totalesMetodo.transferencia), String(totalesMetodo.tarjeta),
      String(totalDesembolsos), String(totalIngresos), String(totalesMetodo.financiera),
    ]
    exportarCSV([encabezado, ...filas, totales], `ingresos-resumen-${desde}_${hasta}.csv`)
  }

  const exportarDetalleIngresos = () => {
    if (!ingresos?.length) return
    const encabezado = [
      'Fecha y hora', 'N° Documento', 'Cliente', 'Tipo', 'Método', 'Destino', 'Vendedor', 'Monto COP',
      'Comisión estimada COP',
    ]
    const filas = ingresos.map((v) => {
      const origen = origenDeVenta(v)
      return [
        formatFechaHora(v.created_at),
        origen.numero,
        origen.cliente,
        TIPO_PAGO_LABEL[v.tipo],
        METODO_PAGO_LABEL[v.metodo_pago],
        destinoDePago(v),
        v.usuario ? nombreCompleto(v.usuario) : '—',
        String(v.monto),
        v.comision_estimada != null ? String(v.comision_estimada) : '',
      ]
    })
    exportarCSV([encabezado, ...filas], `ingresos-detalle-${desde}_${hasta}.csv`)
  }

  const [exportandoCierres, setExportandoCierres] = useState(false)
  const exportarCierres = async () => {
    if (!historialCaja?.length) return
    const persona = (u: { nombre: string; apellido: string } | null) => (u ? nombreCompleto(u) : '')
    const filas = historialCaja.map((sesion) => {
      const resumen = resumenSesiones?.get(sesion.id)
      return {
        apertura: sesion.opened_at,
        cierre: sesion.closed_at,
        duracion: sesion.closed_at ? formatDuracion(sesion.opened_at, sesion.closed_at) : '',
        abrio: persona(sesion.abierta_por),
        cerro: persona(sesion.cerrada_por),
        base: sesion.opening_amount,
        efectivo: resumen ? resumen.vigente_efectivo : null,
        transferencia: resumen ? resumen.vigente_transferencia : null,
        tarjeta: resumen ? resumen.vigente_tarjeta : null,
        dinero: resumen ? dineroRecibido(resumen) : null,
        credito: resumen ? resumen.vigente_financiera : null,
        anulado: resumen ? resumen.total_anulado : null,
        gastos: resumen ? resumen.total_gastos : null,
        esperado: sesion.expected_amount,
        contado: sesion.counted_amount,
        diferencia: sesion.difference,
        observacion: sesion.observacion_cierre ?? '',
      }
    })
    setExportandoCierres(true)
    try {
      // exceljs pesa: se carga solo cuando alguien exporta.
      const { descargarCierresExcel } = await import('@/lib/excelCierresCaja')
      await descargarCierresExcel(filas, { desde, hasta })
    } finally {
      setExportandoCierres(false)
    }
  }

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={cambiarTab}>
        <TabsList data-pestanas-flechas className="h-auto flex-wrap">
          <TabsTrigger value="inventario">Inventario valorizado</TabsTrigger>
          <TabsTrigger value="ventas">Ventas por período</TabsTrigger>
          <TabsTrigger value="ingresos">Ingresos</TabsTrigger>
          {esAdmin && <TabsTrigger value="resultado">Resultado</TabsTrigger>}
          <TabsTrigger value="financieras">Financieras</TabsTrigger>
          <TabsTrigger value="caja">Caja</TabsTrigger>
        </TabsList>

        {/* ── Tab Inventario ────────────────────────────────────── */}
        <TabsContent value="inventario" className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">
                Valor total en inventario:{' '}
                <span className="font-semibold text-foreground">{formatCOP(totalInventario)}</span>
              </p>
            </div>
            <Button variant="outline" onClick={exportarInventario} disabled={!inventario}>
              <Download className="mr-2 h-4 w-4" />
              Descargar
            </Button>
          </div>

          <Card>
            <CardContent className="p-0">
              {loadingInv ? (
                <LoadingSpinner className="py-12" />
              ) : !inventario || inventario.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">No hay materiales en el inventario</p>
              ) : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-xs font-medium uppercase text-muted-foreground">
                        <th className="px-4 py-3 text-left">Material</th>
                        <th className="hidden px-4 py-3 text-left sm:table-cell">Categoría</th>
                        <th className="px-4 py-3 text-right">Existencias</th>
                        <th className="hidden px-4 py-3 text-right sm:table-cell">Costo unit.</th>
                        <th className="px-4 py-3 text-right">Valor total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagInv.visibles.map((item) => (
                        <tr key={item.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="max-w-0 px-4 py-2.5" style={{ width: '45%' }}>
                            <p className="truncate font-medium text-gris-900">{item.nombre}</p>
                            <p className="truncate text-xs text-gris-400" title={item.codigo}>{item.codigo}</p>
                          </td>
                          <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:table-cell">{item.categoria}</td>
                          <td className={`whitespace-nowrap px-4 py-2.5 text-right font-mono ${item.stock_actual < 0 ? 'text-apple-rojo-texto' : ''}`}>
                            {formatCantidad(item.stock_actual)} {item.unidad}
                          </td>
                          <td className="hidden px-4 py-3 text-right font-mono sm:table-cell">{formatCOP(item.precio_costo)}</td>
                          <td className="px-4 py-3 text-right font-semibold">{formatCOP(item.valor_total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/50">
                        <td colSpan={4} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground sm:table-cell">
                          Total valorizado</td>
                        <td colSpan={2} className="px-4 py-3 text-xs font-semibold text-muted-foreground sm:hidden">
                          Total valorizado
                        </td>
                        <td className="px-4 py-3 text-right font-bold">{formatCOP(totalInventario)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <MostrarMas {...pagInv} onVerMas={pagInv.verMas} />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab Ventas ────────────────────────────────────────── */}
        <TabsContent value="ventas" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Filtrar por período</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Desde</Label>
                  <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Hasta</Label>
                  <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
                </div>
              </div>
            </CardContent>
          </Card>

          {ventas && (
            <FranjaCifras
              cifras={[
                { titulo: 'Cotizaciones en el período', valor: ventas.length.toLocaleString('es-CO') },
                { titulo: 'Ventas concretadas', valor: formatCOP(totalVendidas) },
                { titulo: 'Total cotizado (todas)', valor: formatCOP(totalVentas) },
              ]}
            />
          )}

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {ventas ? `${ventas.length} cotizaciones encontradas` : ''}
            </p>
            <Button variant="outline" onClick={exportarVentas} disabled={!ventas || ventas.length === 0}>
              <Download className="mr-2 h-4 w-4" />
              Descargar
            </Button>
          </div>

          <Card>
            <CardContent className="p-0">
              {loadingVentas ? (
                <LoadingSpinner className="py-12" />
              ) : !ventas || ventas.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No hay cotizaciones en el período seleccionado
                </p>
              ) : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-xs font-medium uppercase text-muted-foreground">
                        <th className="px-4 py-3 text-left">Cotización</th>
                        <th className="hidden px-4 py-3 text-left sm:table-cell">Fecha</th>
                        <th className="px-4 py-3 text-left">Cliente</th>
                        <th className="hidden px-4 py-3 text-center md:table-cell">Estado</th>
                        <th className="hidden px-4 py-3 text-right md:table-cell">Ítems</th>
                        <th className="px-4 py-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagVentas.visibles.map((cot) => (
                        <tr key={cot.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="px-4 py-3 font-mono text-xs font-medium">{cot.numero}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground sm:table-cell">{formatFecha(cot.created_at)}</td>
                          <td className="w-full max-w-0 truncate px-4 py-3" title={cot.cliente ?? undefined}>{cot.cliente}</td>
                          <td className="hidden px-4 py-3 text-center md:table-cell">
                            <Badge variant={ESTADO_VARIANTS[cot.estado] ?? 'secondary'} className="capitalize">
                              {cot.estado}
                            </Badge>
                          </td>
                          <td className="hidden px-4 py-3 text-right font-mono md:table-cell">{cot.items_count}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{formatCOP(cot.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/50">
                        <td colSpan={5} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground md:table-cell">
                          Total vendidas</td>
                        <td colSpan={2} className="px-4 py-3 text-xs font-semibold text-muted-foreground sm:hidden">Total vendidas</td>
                        <td colSpan={3} className="hidden px-4 py-3 text-right text-xs font-semibold text-muted-foreground sm:table-cell md:hidden">
                          Total vendidas
                        </td>
                        <td className="px-4 py-3 text-right font-bold">{formatCOP(totalVendidas)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <MostrarMas {...pagVentas} onVerMas={pagVentas.verMas} />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab Ingresos ──────────────────────────────────────── */}
        <TabsContent value="ingresos" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Filtrar por período</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Desde</Label>
                  <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Hasta</Label>
                  <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardContent className="flex items-start gap-4 p-5">
                <Banknote className="h-8 w-8 shrink-0 text-emerald-600" />
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase text-muted-foreground">En caja — Efectivo</p>
                  <p className="text-3xl font-bold">{formatCOP(totalesMetodo.efectivo)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Debe estar físicamente en la caja</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-start gap-4 p-5">
                <Landmark className="h-8 w-8 shrink-0 text-blue-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">En cuentas — Bancario</p>
                  <p className="text-3xl font-bold">{formatCOP(totalBancario)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Debe estar en las cuentas bancarias</p>
                  <div className="mt-2 space-y-0.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Transferencia</span>
                      <span className="font-mono">{formatCOP(totalesMetodo.transferencia)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tarjeta</span>
                      <span className="font-mono">{formatCOP(totalesMetodo.tarjeta)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Desembolsos de financieras</span>
                      <span className="font-mono">{formatCOP(totalDesembolsos)}</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-start gap-4 p-5">
                <HandCoins className="h-8 w-8 shrink-0 text-violet-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase text-muted-foreground">Vendido a crédito — Financieras</p>
                  <p className="text-3xl font-bold">{formatCOP(totalesMetodo.financiera)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    No es ingreso todavía: entra al banco cuando la financiera desembolse
                  </p>
                  <div className="mt-2 space-y-0.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Aún por desembolsar</span>
                      <span className="font-mono">{formatCOP(creditoPendiente)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Comisión estimada pendiente</span>
                      <span className="font-mono">{formatCOP(comisionPendiente)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Comisión real (desembolsos del período)</span>
                      <span className="font-mono">{formatCOP(comisionReal)}</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <p className="text-sm text-muted-foreground">
            Total recibido en el período:{' '}
            <span className="font-semibold text-foreground">{formatCOP(totalIngresos)}</span>
            {' · '}
            {ingresos?.length ?? 0} pagos de clientes
            {desembolsosVivos.length > 0 && ` · ${desembolsosVivos.length} desembolsos`}
          </p>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Resumen por día</h3>
            <Button variant="outline" onClick={exportarResumenIngresos} disabled={resumenPorDia.length === 0}>
              <Download className="mr-2 h-4 w-4" />
              Descargar
            </Button>
          </div>

          <Card>
            <CardContent className="p-0">
              {loadingIngresos ? (
                <LoadingSpinner className="py-12" />
              ) : resumenPorDia.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No hay ingresos en el período seleccionado
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-xs font-medium uppercase text-muted-foreground">
                        <th className="px-4 py-3 text-left">Fecha</th>
                        <th className="hidden px-4 py-3 text-right md:table-cell">Efectivo</th>
                        <th className="hidden px-4 py-3 text-right md:table-cell">Transferencia</th>
                        <th className="hidden px-4 py-3 text-right md:table-cell">Tarjeta</th>
                        <th className="hidden px-4 py-3 text-right md:table-cell">Desembolsos</th>
                        <th className="px-4 py-3 text-right">Total recibido</th>
                        <th className="hidden px-4 py-3 text-right sm:table-cell" title="Vendido a crédito de financiera: no suma al total del día">
                          A crédito
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {resumenPorDia.map((dia) => (
                        <tr key={dia.fecha} className="border-b last:border-0 hover:bg-muted/30">
                          {/* 'T00:00:00' fuerza interpretación local; sin él se parsea como UTC */}
                          <td className="whitespace-nowrap px-4 py-3 font-medium">{formatFecha(dia.fecha + 'T00:00:00')}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-right font-mono md:table-cell">{formatCOP(dia.efectivo)}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-right font-mono md:table-cell">{formatCOP(dia.transferencia)}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-right font-mono md:table-cell">{formatCOP(dia.tarjeta)}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-right font-mono md:table-cell">{formatCOP(dia.desembolsos)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{formatCOP(dia.total)}</td>
                          <td className="hidden whitespace-nowrap px-4 py-3 text-right font-mono text-muted-foreground sm:table-cell">{formatCOP(dia.credito)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/50">
                        <td className="px-4 py-3 text-xs font-semibold uppercase text-muted-foreground">Total</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right font-bold md:table-cell">{formatCOP(totalesMetodo.efectivo)}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right font-bold md:table-cell">{formatCOP(totalesMetodo.transferencia)}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right font-bold md:table-cell">{formatCOP(totalesMetodo.tarjeta)}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right font-bold md:table-cell">{formatCOP(totalDesembolsos)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold">{formatCOP(totalIngresos)}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right font-bold text-muted-foreground sm:table-cell">{formatCOP(totalesMetodo.financiera)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Detalle de pagos de clientes</h3>
            <div className="flex gap-2">
              <Button
                variant={verAnuladas ? 'secondary' : 'outline'}
                onClick={() => setVerAnuladas((v) => !v)}
                disabled={anuladas.length === 0 && !verAnuladas}
              >
                <Ban className="mr-2 h-4 w-4" />
                {verAnuladas ? 'Ocultar anuladas' : `Ver anuladas (${anuladas.length})`}
              </Button>
              <Button variant="outline" onClick={exportarDetalleIngresos} disabled={!ingresos || ingresos.length === 0}>
                <Download className="mr-2 h-4 w-4" />
                Descargar
              </Button>
            </div>
          </div>

          {verAnuladas && (
            <Card className="border-destructive/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Ventas anuladas en el período</CardTitle>
                <p className="text-sm text-muted-foreground">
                  No suman en ningún total. Su reverso quedó registrado en la caja como egreso.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                {anuladas.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">No hay ventas anuladas en el período</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-muted/50 text-xs font-medium uppercase text-muted-foreground">
                          <th className="hidden px-4 py-3 text-left sm:table-cell">Cobrado</th>
                          <th className="px-4 py-3 text-left">N° Documento</th>
                          <th className="hidden px-4 py-3 text-left md:table-cell">Método</th>
                          <th className="px-4 py-3 text-right">Monto</th>
                          <th className="px-4 py-3 text-left">Motivo</th>
                          <th className="hidden px-4 py-3 text-left md:table-cell">Anuló</th>
                        </tr>
                      </thead>
                      <tbody>
                        {anuladas.map((v) => (
                          <tr key={v.id} className="border-b last:border-0">
                            <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground sm:table-cell">{formatFechaHora(v.created_at)}</td>
                            <td className="px-4 py-3 font-mono text-xs">
                              <EnlaceDocumento cotizacionId={v.cotizacion_id}>{origenDeVenta(v).numero}</EnlaceDocumento>
                              <BadgeAnulada motivo={v.motivo_anulacion} />
                            </td>
                            <td className="hidden px-4 py-3 md:table-cell">{METODO_PAGO_LABEL[v.metodo_pago]}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono line-through">{formatCOP(v.monto)}</td>
                            <td className="w-full max-w-0 truncate px-4 py-3" title={v.motivo_anulacion ?? undefined}>{v.motivo_anulacion}</td>
                            <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">
                              {v.anulado_por_usuario
                                ? nombreCompleto(v.anulado_por_usuario)
                                : '—'}
                              {v.anulado_at && <p className="text-xs">{formatFechaHora(v.anulado_at)}</p>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="p-0">
              {loadingIngresos ? (
                <LoadingSpinner className="py-12" />
              ) : !ingresos || ingresos.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No hay ingresos en el período seleccionado
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-xs font-medium uppercase text-muted-foreground">
                        <th className="hidden px-4 py-3 text-left sm:table-cell">Fecha y hora</th>
                        <th className="px-4 py-3 text-left">N° Documento</th>
                        <th className="px-4 py-3 text-left">Cliente</th>
                        <th className="hidden px-4 py-3 text-left lg:table-cell">Tipo</th>
                        <th className="hidden px-4 py-3 text-center md:table-cell">Método</th>
                        <th className="hidden px-4 py-3 text-left lg:table-cell">Vendedor</th>
                        <th className="px-4 py-3 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ingresos.map((v) => {
                        const origen = origenDeVenta(v)
                        return (
                        <tr key={v.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground sm:table-cell">{formatFechaHora(v.created_at)}</td>
                          <td className="px-4 py-3 font-mono text-xs font-medium">
                            <EnlaceDocumento cotizacionId={v.cotizacion_id}>{origen.numero}</EnlaceDocumento>
                          </td>
                          <td className="w-full max-w-0 truncate px-4 py-3" title={origen.cliente ?? undefined}>{origen.cliente}</td>
                          <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{TIPO_PAGO_LABEL[v.tipo]}</td>
                          <td className="hidden px-4 py-3 text-center md:table-cell">
                            <Badge variant={METODO_VARIANTS[v.metodo_pago]}>{METODO_PAGO_LABEL[v.metodo_pago]}</Badge>
                            {esPagoFinanciera(v) && (
                              <p className="mt-1 text-xs text-muted-foreground">{destinoDePago(v)}</p>
                            )}
                          </td>
                          <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">
                            {v.usuario ? nombreCompleto(v.usuario) : '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{formatCOP(v.monto)}</td>
                        </tr>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t bg-muted/50">
                        <td colSpan={6} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground lg:table-cell">
                          Total pagos (incluye crédito de financiera)
                        </td>
                        <td colSpan={4} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground md:table-cell lg:hidden">
                          Total pagos (incluye crédito de financiera)
                        </td>
                        <td colSpan={2} className="px-4 py-3 text-xs font-semibold uppercase text-muted-foreground sm:hidden">
                          Total pagos
                        </td>
                        <td colSpan={3} className="hidden px-4 py-3 text-right text-xs font-semibold uppercase text-muted-foreground sm:table-cell md:hidden">
                          Total pagos (incluye crédito de financiera)
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold">{formatCOP(totalPagosClientes)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab Financieras ───────────────────────────────────── */}
        <TabsContent value="financieras" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Período de desembolsos</CardTitle>
              <p className="text-xs text-muted-foreground">
                Filtra el historial por fecha de llegada al banco. Lo pendiente se muestra completo, sin importar la fecha.
              </p>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Desde</Label>
                  <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Hasta</Label>
                  <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
                </div>
              </div>
            </CardContent>
          </Card>
          <FinancierasTab desde={desde} hasta={hasta} />
        </TabsContent>

        {/* ── Tab Resultado ─────────────────────────────────────── */}
        {esAdmin && (
          <TabsContent value="resultado" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Filtrar por período</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Desde</Label>
                    <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Hasta</Label>
                    <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <ResultadoTab
              desde={desde}
              hasta={hasta}
              ingresos={{ efectivo: totalesMetodo.efectivo, bancario: totalBancario, total: totalIngresos }}
              cargandoIngresos={loadingIngresos}
              onExportar={exportarCSV}
            />
          </TabsContent>
        )}

        {/* ── Tab Caja ──────────────────────────────────────────── */}
        <TabsContent value="caja" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Filtrar por período</CardTitle>
              <p className="text-xs text-muted-foreground">Turnos que abrieron entre estas fechas.</p>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Desde</Label>
                  <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Hasta</Label>
                  <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {historialCaja ? `${historialCaja.length} cierres en el período` : ''}
            </p>
            <Button
              variant="outline"
              onClick={exportarCierres}
              disabled={!historialCaja || historialCaja.length === 0 || exportandoCierres}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {exportandoCierres ? 'Generando…' : 'Exportar Excel'}
            </Button>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Historial de cierres de caja</CardTitle>
              <p className="text-xs text-muted-foreground">
                Abre <span className="font-medium">Ver detalle</span> para el desglose por método de pago,
                los pagos del turno y el arqueo completo.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {loadingCaja ? (
                <LoadingSpinner className="py-12" />
              ) : !historialCaja || historialCaja.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">No hay cierres de caja en el período seleccionado</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase text-muted-foreground">
                        <th className="px-3 py-3 sm:px-4">Apertura</th>
                        <th className="hidden px-3 py-3 sm:px-4 text-right lg:table-cell">Duración</th>
                        <th className="hidden px-3 py-3 sm:px-4 lg:table-cell">Cerró</th>
                        <th className="px-3 py-3 sm:px-4 text-right" title="Efectivo, transferencia y tarjeta, sin cobros anulados">Dinero recibido</th>
                        <th className="hidden px-3 py-3 sm:px-4 text-right md:table-cell">Gastos</th>
                        <th className="hidden px-3 py-3 sm:px-4 text-right md:table-cell">Diferencia</th>
                        <th className="px-3 py-3 sm:px-4" />
                      </tr>
                    </thead>
                    <tbody>
                      {historialCaja.map((sesion) => {
                        const resumen = resumenSesiones?.get(sesion.id)
                        return (
                        <tr key={sesion.id} className="border-b last:border-0 hover:bg-muted/30">
                          <td className="px-3 py-3 sm:px-4 text-muted-foreground">{formatFechaHora(sesion.opened_at)}</td>
                          <td className="hidden px-3 py-3 sm:px-4 text-right font-mono text-muted-foreground lg:table-cell">
                            {sesion.closed_at ? formatDuracion(sesion.opened_at, sesion.closed_at) : '—'}
                          </td>
                          <td className="hidden px-3 py-3 sm:px-4 lg:table-cell">{sesion.cerrada_por ? nombreCompleto(sesion.cerrada_por) : '—'}</td>
                          <td className="whitespace-nowrap px-3 py-3 sm:px-4 text-right font-semibold">
                            {resumen ? formatCOP(dineroRecibido(resumen)) : '—'}
                            {resumen && resumen.vigente_financiera > 0 && (
                              <p className="text-xs font-normal text-muted-foreground">
                                + {formatCOP(resumen.vigente_financiera)} a crédito
                              </p>
                            )}
                            {resumen && resumen.num_anulados > 0 && (
                              <p className="text-xs font-normal text-muted-foreground">
                                {resumen.num_anulados} anulada(s)
                              </p>
                            )}
                          </td>
                          <td className="hidden whitespace-nowrap px-3 py-3 sm:px-4 text-right font-mono md:table-cell">
                            {resumen && resumen.total_gastos > 0 ? (
                              <span className="text-destructive">−{formatCOP(resumen.total_gastos)}</span>
                            ) : '—'}
                          </td>
                          <td className="hidden whitespace-nowrap px-3 py-3 sm:px-4 text-right font-mono md:table-cell">
                            {/* Sin verde: un sobrante también es descuadre (ver Monto). */}
                            {sesion.difference != null ? (
                              <Monto valor={sesion.difference} signo={Math.round(sesion.difference) !== 0} />
                            ) : '—'}
                          </td>
                          <td className="px-3 py-3 sm:px-4 text-right">
                            <Button size="sm" variant="outline" onClick={() => setSesionDetalle(sesion)}>Ver detalle</Button>
                          </td>
                        </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!sesionDetalle} onOpenChange={(o) => !o && setSesionDetalle(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto [&>*]:min-w-0">
          {sesionDetalle && (
            <>
              <DialogHeader>
                <DialogTitle>Cierre de caja</DialogTitle>
              </DialogHeader>

              <EncabezadoTurno sessionId={sesionDetalle.id} />

              <ResumenVentasSesion
                sessionId={sesionDetalle.id}
                openingAmount={sesionDetalle.opening_amount}
                arqueo={sesionDetalle}
              />

              <div className="flex justify-end">
                <BotonImprimirCierre sessionId={sesionDetalle.id} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
