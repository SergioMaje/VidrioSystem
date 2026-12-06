import { ListaMovil, FilaMovil } from '@/components/shared/ListaMovil'
import { FiltroYBusqueda } from '@/components/shared/FiltroYBusqueda'
import { useState } from 'react'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { formatearTelefono, formatearDocumento } from '@/lib/contacto'
import { AvatarCliente } from '@/components/shared/AvatarCliente'
import { useNavigate } from 'react-router-dom'
import { Search, Plus, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { ClienteFormDialog } from './ClienteFormDialog'
import { useClientes } from '@/hooks/useClientes'
import type { Cliente } from '@/types/database'
import { FILA_NAVEGABLE, filaNavegableClase } from '@/lib/navegacionTeclado'
import { nombreCompleto } from '@/lib/utils'

export function ClientesPage() {
  const navigate = useNavigate()
  const [busqueda, setBusqueda] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editCliente, setEditCliente] = useState<Cliente | null>(null)

  const { data: clientes, isLoading } = useClientes()

  const filtrados = clientes?.filter((c) => {
    const q = busqueda.toLowerCase()
    return (
      c.nombre.toLowerCase().includes(q) ||
      c.apellido.toLowerCase().includes(q) ||
      (c.empresa?.toLowerCase().includes(q) ?? false) ||
      (c.documento?.toLowerCase().includes(q) ?? false)
    )
  }) ?? []

  const pagina = useMostrarMas(filtrados, busqueda)

  return (
    <div className="space-y-4">
      {/* Celular: botones de vidrio (lupa y «+»). Computador: el buscador a la vista. */}
      <FiltroYBusqueda
        className="sm:hidden"
        busqueda={busqueda}
        onBusqueda={setBusqueda}
        placeholder="Buscar cliente…"
        nuevo={{ etiqueta: 'Nuevo cliente', onClick: () => { setEditCliente(null); setFormOpen(true) } }}
      />
      <div className="hidden gap-3 sm:flex sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-busqueda
            placeholder="Buscar cliente…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button onClick={() => { setEditCliente(null); setFormOpen(true) }}>
          <Plus className="mr-2 h-4 w-4" />
          Nuevo cliente
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : filtrados.length === 0 ? (
            <EmptyState title="No hay clientes" description="Agrega tu primer cliente" />
          ) : (
            <>
            <ListaMovil>
              {pagina.visibles.map((cliente) => (
                <FilaMovil
                  key={cliente.id}
                  inicio={
                    <AvatarCliente nombre={nombreCompleto(cliente)} color={cliente.color} empresa={cliente.tipo === 'juridico'} className="h-10 w-10 text-[13px]" />
                  }
                  titulo={nombreCompleto(cliente)}
                  subtitulo={cliente.empresa || formatearTelefono(cliente.telefono) || cliente.ciudad || formatearDocumento(cliente.documento)}
                  onClick={() => navigate(`/clientes/${cliente.id}`)}
                />
              ))}
            </ListaMovil>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Documento</th>
                    <th className="px-4 py-3">Contacto</th>
                    <th className="px-4 py-3">Ciudad</th>
                    <th className="w-12 px-2 py-3"><span className="sr-only">Editar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.visibles.map((cliente) => (
                    <tr
                      key={cliente.id}
                      {...FILA_NAVEGABLE}
                      className={`group cursor-pointer border-b transition-colors hover:bg-muted/30 ${filaNavegableClase}`}
                      onClick={() => navigate(`/clientes/${cliente.id}`)}
                      title="Ver historial del cliente"
                    >
                      {/* Avatar con iniciales y empresa debajo, como en Contactos. */}
                      <td className="max-w-0 px-4 py-2.5" style={{ width: '38%' }}>
                        <div className="flex items-center gap-3">
                          <AvatarCliente nombre={nombreCompleto(cliente)} color={cliente.color} empresa={cliente.tipo === 'juridico'} className="h-8 w-8 text-[11px]" iconoClassName="h-3.5 w-3.5" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-gris-900">{nombreCompleto(cliente)}</p>
                            {cliente.empresa && <p className="truncate text-xs text-gris-500" title={cliente.empresa}>{cliente.empresa}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-gris-500">
                        {formatearDocumento(cliente.documento) ?? <span className="text-gris-300">—</span>}
                      </td>
                      <td className="max-w-0 px-4 py-2.5" style={{ width: '30%' }}>
                        {cliente.telefono || cliente.email ? (
                          <>
                            {cliente.telefono && <p className="truncate tabular-nums text-gris-900">{formatearTelefono(cliente.telefono)}</p>}
                            {cliente.email && <p className="truncate text-xs text-gris-500" title={cliente.email}>{cliente.email}</p>}
                          </>
                        ) : (
                          <span className="text-gris-300">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-gris-500">{cliente.ciudad ?? <span className="text-gris-300">—</span>}</td>
                      <td className="px-2 py-2.5 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-gris-400 opacity-0 transition-opacity hover:text-gris-900 focus-visible:opacity-100 group-hover:opacity-100"
                          aria-label={`Editar ${nombreCompleto(cliente)}`}
                          title="Editar"
                          onClick={(e) => { e.stopPropagation(); setEditCliente(cliente); setFormOpen(true) }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </td>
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

      <ClienteFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        cliente={editCliente}
      />
    </div>
  )
}
