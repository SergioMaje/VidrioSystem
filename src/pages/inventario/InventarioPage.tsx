import { ListaMovil, FilaMovil } from '@/components/shared/ListaMovil'
import { FiltroYBusqueda, FilaPestanas } from '@/components/shared/FiltroYBusqueda'
import { useState } from 'react'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { estadoExistencias } from '@/lib/materiales'
import { ClaseBadge } from '@/components/shared/ClaseBadge'
import { EmptyState } from '@/components/shared/EmptyState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ItemFormDialog } from './ItemFormDialog'
import { ExcelInventarioMenu } from './ExcelInventarioMenu'
import { ItemDetalleDrawer } from './ItemDetalleDrawer'
import { useItems, useCategorias } from '@/hooks/useInventario'
import { formatCantidad, formatCOP } from '@/lib/utils'
import { medidasFisicas } from '@/lib/materiales'
import type { ItemInventario } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePestanaUrl } from '@/hooks/usePestanaUrl'
import { ProveedoresPage } from '@/pages/proveedores/ProveedoresPage'

const PESTANAS = ['items', 'proveedores'] as const

/** Inventario y sus proveedores: el proveedor surte (e importa) los ítems. */
export function InventarioPage() {
  const [pestana, cambiarPestana] = usePestanaUrl(PESTANAS)
  return (
    <Tabs value={pestana} onValueChange={cambiarPestana}>
      <FilaPestanas>
        <TabsList data-pestanas-flechas>
          <TabsTrigger value="items">Materiales</TabsTrigger>
          <TabsTrigger value="proveedores">Proveedores</TabsTrigger>
        </TabsList>
      </FilaPestanas>
      <TabsContent value="items" className="mt-4">
        <InventarioLista />
      </TabsContent>
      <TabsContent value="proveedores" className="mt-4">
        <ProveedoresPage />
      </TabsContent>
    </Tabs>
  )
}

function InventarioLista() {
  // El dashboard entra aquí con ?stock=bajo (y a veces ?q=<nombre>) al pulsar
  // sus tarjetas; los filtros arrancan en lo que traiga la URL.
  const [searchParams] = useSearchParams()
  const [busqueda, setBusqueda] = useState(searchParams.get('q') ?? '')
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas')
  const [stockFiltro, setStockFiltro] = useState(searchParams.get('stock') ?? 'todos')
  const [claseFiltro, setClaseFiltro] = useState('todas')
  const [itemSeleccionado, setItemSeleccionado] = useState<ItemInventario | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editItem, setEditItem] = useState<ItemInventario | null>(null)

  const { data: items, isLoading, isError, error } = useItems()
  const { data: categorias } = useCategorias()

  const filtrados = items?.filter((item) => {
    const coincideBusqueda =
      item.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
      item.codigo.toLowerCase().includes(busqueda.toLowerCase())
    const coincideCategoria = categoriaFiltro === 'todas' || item.categoria_id === categoriaFiltro
    // Mismo criterio que la métrica del dashboard: bajo es <= al mínimo.
    const coincideStock =
      stockFiltro === 'todos' ||
      (stockFiltro === 'bajo' && item.stock_actual <= item.stock_minimo) ||
      (stockFiltro === 'sin_stock' && item.stock_actual === 0)
    const coincideClase = claseFiltro === 'todas' || item.clase_inventario === claseFiltro
    return coincideBusqueda && coincideCategoria && coincideStock && coincideClase
  }) ?? []

  const pagina = useMostrarMas(filtrados, `${busqueda}|${categoriaFiltro}|${stockFiltro}|${claseFiltro}`)

  return (
    <div className="space-y-4">
      {/* Lupa, filtros, Excel y «+» en botones de vidrio. */}
      <FiltroYBusqueda
        busqueda={busqueda}
        onBusqueda={setBusqueda}
        placeholder="Buscar por nombre o código…"
        grupos={[
          {
            titulo: 'Categoría',
            valor: categoriaFiltro,
            todas: 'todas',
            onCambio: setCategoriaFiltro,
            opciones: [{ valor: 'todas', etiqueta: 'Todas las categorías' }, ...(categorias ?? []).map((c) => ({ valor: c.id, etiqueta: c.nombre }))],
          },
          {
            titulo: 'Existencias',
            valor: stockFiltro,
            todas: 'todos',
            onCambio: setStockFiltro,
            opciones: [
              { valor: 'todos', etiqueta: 'Cualquier cantidad' },
              { valor: 'bajo', etiqueta: 'Por agotarse' },
              { valor: 'sin_stock', etiqueta: 'Agotado' },
            ],
          },
          {
            titulo: 'Clase',
            valor: claseFiltro,
            todas: 'todas',
            onCambio: setClaseFiltro,
            opciones: [
              { valor: 'todas', etiqueta: 'Todas las clases' },
              { valor: 'stock_normal', etiqueta: 'De bodega' },
              { valor: 'desperdicio', etiqueta: 'Recortes' },
              { valor: 'sobre_pedido', etiqueta: 'Sobre pedido' },
            ],
          },
        ]}
        extra={<ExcelInventarioMenu items={items ?? []} redondo />}
        nuevo={{ etiqueta: 'Nuevo material', onClick: () => { setEditItem(null); setFormOpen(true) } }}
      />

      {isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Error al cargar el inventario: {error instanceof Error ? error.message : 'Error desconocido'}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filtrados.length === 0 ? (
            <EmptyState
              title="No hay materiales"
              description={busqueda ? 'Ningún material coincide con la búsqueda' : 'Agrega tu primer material al inventario'}
            />
          ) : (
            <>
            <ListaMovil>
              {pagina.visibles.map((item) => {
                const estado = estadoExistencias(item.stock_actual, item.stock_minimo, item.clase_inventario)
                return (
                  <FilaMovil
                    key={item.id}
                    titulo={item.nombre}
                    subtitulo={[item.codigo, item.categoria?.nombre].filter(Boolean).join(' · ')}
                    valor={
                      <span className={estado === 'agotado' ? 'text-apple-rojo-texto' : estado === 'bajo' ? 'text-apple-naranja-texto' : undefined}>
                        {formatCantidad(item.stock_actual)} <span className="text-gris-400">{item.unidad_medida?.simbolo ?? ''}</span>
                      </span>
                    }
                    detalle={
                      estado === 'agotado' ? <span className="text-apple-rojo-texto">Agotado</span>
                      : estado === 'bajo' ? <span className="text-apple-naranja-texto">Por agotarse</span>
                      : <span className="tabular-nums text-gris-500">{formatCOP(item.precio_venta)}</span>
                    }
                    onClick={() => setItemSeleccionado(item)}
                  />
                )
              })}
            </ListaMovil>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Material</th>
                    <th className="px-4 py-3">Categoría</th>
                    <th className="px-4 py-3 text-right">Existencias</th>
                    <th className="px-4 py-3 text-right">Costo</th>
                    <th className="px-4 py-3 text-right">Venta</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.visibles.map((item) => (
                    <tr
                      key={item.id}
                      {...FILA_NAVEGABLE}
                      className={`cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                      onClick={() => setItemSeleccionado(item)}
                    >
                      {/* Nombre arriba; código y medidas en gris debajo, como en Contactos. */}
                      <td className="max-w-0 px-4 py-2.5" style={{ width: '50%' }}>
                        <p className="flex items-center gap-2">
                          <span className="truncate font-medium text-gris-900">{item.nombre}</span>
                          {item.clase_inventario !== 'stock_normal' && <ClaseBadge clase={item.clase_inventario} />}
                        </p>
                        <p className="truncate text-xs text-gris-400" title={item.codigo}>
                          {item.codigo}
                          {medidasFisicas(item) && ` · ${medidasFisicas(item)}`}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-gris-500">{item.categoria?.nombre ?? '—'}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                        {(() => {
                          const estado = estadoExistencias(item.stock_actual, item.stock_minimo, item.clase_inventario)
                          return (
                            <>
                              <span className={estado === 'agotado' ? 'font-medium text-apple-rojo-texto' : estado === 'bajo' ? 'font-medium text-apple-naranja-texto' : 'text-gris-900'}>
                                {formatCantidad(item.stock_actual)}
                              </span>
                              <span className="ml-1 text-gris-400">{item.unidad_medida?.simbolo ?? ''}</span>
                              {/* El aviso solo cuando hace falta; si todo va bien, la fila queda limpia. */}
                              {estado && (
                                <span className={`block text-[11px] ${estado === 'agotado' ? 'text-apple-rojo-texto' : 'text-apple-naranja-texto'}`}>
                                  {estado === 'agotado' ? 'Agotado' : `Por agotarse · mín. ${formatCantidad(item.stock_minimo)}`}
                                </span>
                              )}
                            </>
                          )
                        })()}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gris-500">{formatCOP(item.precio_costo)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gris-900">{formatCOP(item.precio_venta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              <MostrarMas {...pagina} onVerMas={pagina.verMas} />
            </>
          )}
        </CardContent>
      </Card>

      <ItemFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        item={editItem}
      />

      {itemSeleccionado && (
        <ItemDetalleDrawer
          item={itemSeleccionado}
          open={!!itemSeleccionado}
          onOpenChange={(open) => { if (!open) setItemSeleccionado(null) }}
          onEdit={(item) => { setEditItem(item); setFormOpen(true); setItemSeleccionado(null) }}
        />
      )}
    </div>
  )
}
