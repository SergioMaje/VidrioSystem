import { useState } from 'react'
import { Loader2, Plus, Search, ShoppingCart, Trash2, TriangleAlert } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useToast } from '@/hooks/useToast'
import { ToastAction } from '@/components/ui/toast'
import { useConfiguracionEmpresa, useLogoEmpresaDataUri } from '@/hooks/useConfiguracionEmpresa'
import { cobroDeVentaMostrador } from '@/hooks/useRecibos'
import { imprimirRecibo } from '@/lib/imprimirRecibo'
import { useItems } from '@/hooks/useInventario'
import { useClientes } from '@/hooks/useClientes'
import { useRegistrarVentaMostrador } from '@/hooks/useVentaMostrador'
import { useFinancieras } from '@/hooks/useFinancieras'
import { CamposFinanciera } from '@/components/shared/CamposFinanciera'
import { InputDinero } from '@/components/shared/InputDinero'
import { METODO_PAGO_LABEL } from '@/lib/pagos'
import { formatCantidad, formatCOP, mensajeError, nombreCompleto } from '@/lib/utils'
import type { ItemInventario, MetodoPago } from '@/types/database'

/** Sin cliente = venta a público general, así que el select necesita un valor vacío propio. */
const SIN_CLIENTE = 'sin-cliente'

type Linea = {
  item: ItemInventario
  cantidad: number
  precioUnitario: number
}

/**
 * Venta de mostrador. Se monta solo con un turno de caja abierto: la sesión la
 * resuelve `CajaPage`, y el RPC `registrar_venta_mostrador` la vuelve a exigir
 * en Postgres, que es donde está la garantía real.
 */
export function VenderTab() {
  const { toast } = useToast()
  const { data: empresa } = useConfiguracionEmpresa()
  const { data: logo } = useLogoEmpresaDataUri()
  const { data: items, isLoading: cargandoItems } = useItems()
  const { data: clientes } = useClientes()
  const registrarVenta = useRegistrarVentaMostrador()

  const [busqueda, setBusqueda] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([])
  const [clienteId, setClienteId] = useState<string>(SIN_CLIENTE)
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('efectivo')
  const [financieraId, setFinancieraId] = useState('')
  const [referencia, setReferencia] = useState('')

  const { data: financieras } = useFinancieras(true)
  const metodosDisponibles = (Object.keys(METODO_PAGO_LABEL) as MetodoPago[]).filter(
    (m) => m !== 'financiera' || (financieras?.length ?? 0) > 0
  )
  const esFinanciera = metodoPago === 'financiera'

  const cambiarMetodo = (metodo: MetodoPago) => {
    setMetodoPago(metodo)
    if (metodo === 'financiera' && !financieraId && financieras?.length === 1) {
      setFinancieraId(financieras[0].id)
    }
  }

  const enCarrito = new Set(lineas.map((l) => l.item.id))
  const resultados = busqueda.trim()
    ? (items ?? [])
        .filter(
          (item) =>
            !enCarrito.has(item.id) &&
            (item.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
              item.codigo.toLowerCase().includes(busqueda.toLowerCase()))
        )
        .slice(0, 8)
    : []

  const agregar = (item: ItemInventario) => {
    setLineas((prev) => [...prev, { item, cantidad: 1, precioUnitario: item.precio_venta }])
    setBusqueda('')
  }

  const actualizar = (itemId: string, cambios: Partial<Omit<Linea, 'item'>>) =>
    setLineas((prev) => prev.map((l) => (l.item.id === itemId ? { ...l, ...cambios } : l)))

  const quitar = (itemId: string) => setLineas((prev) => prev.filter((l) => l.item.id !== itemId))

  const total = lineas.reduce((acc, l) => acc + l.cantidad * l.precioUnitario, 0)
  const sinStock = lineas.filter((l) => l.cantidad > l.item.stock_actual)
  const sinPrecio = lineas.filter((l) => l.precioUnitario <= 0)
  const puedeCobrar =
    lineas.length > 0 &&
    sinStock.length === 0 &&
    sinPrecio.length === 0 &&
    (!esFinanciera || !!financieraId)

  const cobrar = async () => {
    if (!puedeCobrar) return
    try {
      const venta = await registrarVenta.mutateAsync({
        clienteId: clienteId === SIN_CLIENTE ? null : clienteId,
        metodoPago,
        items: lineas.map((l) => ({
          item_id: l.item.id,
          cantidad: l.cantidad,
          precio_unitario: l.precioUnitario,
        })),
        financieraId: esFinanciera ? financieraId : undefined,
        referenciaFinanciera: esFinanciera ? referencia : undefined,
      })
      // El cobro se busca ahora y no al hacer clic: la ventana del recibo debe
      // abrirse en el mismo clic, sin esperas. Si falla, el recibo se
      // reimprime desde el detalle de la caja.
      const cobro = await cobroDeVentaMostrador(venta.id).catch(() => null)
      toast({
        title: `Venta ${venta.numero} registrada${cobro?.numero_recibo ? ` · ${cobro.numero_recibo}` : ''}`,
        description: esFinanciera
          ? `${formatCOP(venta.total)} a crédito — pendiente de desembolso`
          : formatCOP(venta.total),
        variant: 'success',
        action: cobro ? (
          <ToastAction altText="Imprimir recibo" onClick={() => imprimirRecibo(cobro.id, { empresa, logo })}>
            Imprimir recibo
          </ToastAction>
        ) : undefined,
      })
      // Se queda en Vender: lo normal es atender al siguiente cliente.
      setLineas([])
      setClienteId(SIN_CLIENTE)
      setMetodoPago('efectivo')
      setFinancieraId('')
      setReferencia('')
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo registrar la venta'), variant: 'destructive' })
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        {/* ── Buscador ──────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Agregar productos</CardTitle>
            <p className="text-sm text-muted-foreground">
              Productos que salen del inventario tal cual. Se cobra completo y las existencias se descuentan al instante.
            </p>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar por nombre o código..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="pl-9"
              />
            </div>

            {cargandoItems ? (
              <LoadingSpinner className="py-6" />
            ) : busqueda.trim() && resultados.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No hay productos que coincidan
              </p>
            ) : (
              resultados.map((item) => (
                <button
                  key={item.id}
                  onClick={() => agregar(item)}
                  disabled={item.stock_actual <= 0}
                  className="flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.nombre}</p>
                    <p className="font-mono text-xs text-muted-foreground">{item.codigo}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono">{formatCOP(item.precio_venta)}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.stock_actual <= 0 ? 'Agotado' : `Existencias: ${formatCantidad(item.stock_actual)}`}
                    </p>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {/* ── Carrito ───────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Productos de la venta</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {lineas.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <ShoppingCart className="h-8 w-8 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">Busca un producto para empezar</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase text-muted-foreground">
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3 text-right">Cantidad</th>
                      <th className="px-4 py-3 text-right">Precio unit.</th>
                      <th className="px-4 py-3 text-right">Subtotal</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {lineas.map((linea) => {
                      const excede = linea.cantidad > linea.item.stock_actual
                      const faltaPrecio = linea.precioUnitario <= 0
                      return (
                        <tr key={linea.item.id} className="border-b last:border-0">
                          <td className="px-4 py-3">
                            <p className="font-medium">{linea.item.nombre}</p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {linea.item.codigo} · Existencias: {formatCantidad(linea.item.stock_actual)}
                            </p>
                            {excede && (
                              <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                                <TriangleAlert className="h-3 w-3" />
                                Solo hay {formatCantidad(linea.item.stock_actual)} disponibles
                              </p>
                            )}
                            {faltaPrecio && (
                              <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                                <TriangleAlert className="h-3 w-3" />
                                Este producto no tiene precio de venta: escríbelo
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Input
                              type="number"
                              min="0"
                              step="0.001"
                              value={linea.cantidad}
                              onChange={(e) =>
                                actualizar(linea.item.id, { cantidad: Number(e.target.value) })
                              }
                              className={`ml-auto w-24 text-right ${excede ? 'border-destructive' : ''}`}
                            />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <InputDinero
                              value={linea.precioUnitario ? String(linea.precioUnitario) : ''}
                              onChange={(d) => actualizar(linea.item.id, { precioUnitario: Number(d) })}
                              className="ml-auto w-32"
                              inputClassName={faltaPrecio ? 'border-destructive' : ''}
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatCOP(linea.cantidad * linea.precioUnitario)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => quitar(linea.item.id)}
                              aria-label={`Quitar ${linea.item.nombre}`}
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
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
      </div>

      {/* ── Cobro ───────────────────────────────────────────────── */}
      <Card className="h-fit lg:sticky lg:top-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Cobro</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label className="text-xs">Cliente (opcional)</Label>
            <Select value={clienteId} onValueChange={setClienteId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_CLIENTE}>Público general</SelectItem>
                {(clientes ?? []).map((cliente) => (
                  <SelectItem key={cliente.id} value={cliente.id}>
                    {nombreCompleto(cliente)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Método de pago</Label>
            <Select value={metodoPago} onValueChange={(v) => cambiarMetodo(v as MetodoPago)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {metodosDisponibles.map((metodo) => (
                  <SelectItem key={metodo} value={metodo}>
                    {METODO_PAGO_LABEL[metodo]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {esFinanciera && (
            <CamposFinanciera
              financieras={financieras ?? []}
              financieraId={financieraId}
              onFinanciera={setFinancieraId}
              referencia={referencia}
              onReferencia={setReferencia}
              monto={total}
              financiera={financieras?.find((f) => f.id === financieraId)}
            />
          )}

          <Separator />

          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted-foreground">
              Total ({lineas.length} {lineas.length === 1 ? 'producto' : 'productos'})
            </span>
            <span className="text-2xl font-bold">{formatCOP(total)}</span>
          </div>

          <Button className="w-full" onClick={cobrar} disabled={!puedeCobrar || registrarVenta.isPending}>
            {registrarVenta.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Cobrar
          </Button>

          <p className="text-xs text-muted-foreground">
            El pago entra completo en el turno de caja abierto y las existencias se descuentan al confirmar.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
