import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Eye, Loader2, Power } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { useCambiarEstadoEmpresa, useResumenEmpresas, useUsuariosDeEmpresa } from '@/hooks/usePlataforma'
import { nombreRol } from '@/lib/roles'
import { formatCOP, formatFecha, formatFechaHora, mensajeError, nombreCompleto } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { haceCuanto, sinUso } from './fechas'

/** Todas las vidrierías, con acceso a ver cada una en solo lectura o suspenderla. */
export function VidrieriasPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()
  const [detalle, setDetalle] = useState<EmpresaResumen | null>(null)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Vidrierías</h1>
        <p className="text-sm text-muted-foreground">
          Clic en una para ver sus usuarios, entrar a ver sus datos (solo lectura) o suspenderla
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingSpinner className="py-12" />
          ) : !empresas || empresas.length === 0 ? (
            <EmptyState icon={Building2} title="Sin vidrierías" description="Da de alta la primera con scripts/alta-vidrieria.mjs" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">Vidriería</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Usuarios</th>
                    <th className="px-4 py-3 text-right">Clientes</th>
                    <th className="px-4 py-3 text-right">Cotizaciones 30 d</th>
                    <th className="px-4 py-3 text-right">Vendido 30 d</th>
                    <th className="px-4 py-3">Última actividad</th>
                    <th className="px-4 py-3">Desde</th>
                  </tr>
                </thead>
                <tbody>
                  {empresas.map((e) => (
                    <tr
                      key={e.id}
                      className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                      onClick={() => setDetalle(e)}
                    >
                      <td className="px-4 py-3 font-medium">{e.nombre}</td>
                      <td className="px-4 py-3">
                        {!e.activa ? (
                          <Badge variant="secondary">Suspendida</Badge>
                        ) : sinUso(e) ? (
                          <Badge variant="warning">Sin uso</Badge>
                        ) : (
                          <Badge variant="success">Activa</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {e.usuarios_activos}
                        {e.usuarios_total > e.usuarios_activos && (
                          <span className="text-muted-foreground"> / {e.usuarios_total}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{e.clientes}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {e.cotizaciones_30d}
                        <span className="text-muted-foreground"> de {e.cotizaciones_total}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatCOP(e.valor_vendido_30d)}</td>
                      <td className="px-4 py-3" title={e.ultima_actividad ? formatFechaHora(e.ultima_actividad) : undefined}>
                        {haceCuanto(e.ultima_actividad)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{formatFecha(e.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <DetalleEmpresaDialog empresa={detalle} onClose={() => setDetalle(null)} />
    </div>
  )
}

function DetalleEmpresaDialog({ empresa, onClose }: { empresa: EmpresaResumen | null; onClose: () => void }) {
  const { data: usuarios, isLoading } = useUsuariosDeEmpresa(empresa?.id ?? null)
  const cambiarEstado = useCambiarEstadoEmpresa()
  const { verVidrieria } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [confirmar, setConfirmar] = useState(false)
  const [entrando, setEntrando] = useState(false)

  if (!empresa) return null

  const alternar = async () => {
    try {
      await cambiarEstado.mutateAsync({ id: empresa.id, activa: !empresa.activa })
      toast({
        title: empresa.activa ? `${empresa.nombre} quedó suspendida` : `${empresa.nombre} está activa de nuevo`,
        variant: 'success',
      })
      setConfirmar(false)
      onClose()
    } catch (err) {
      toast({ title: 'No se pudo cambiar el estado', description: mensajeError(err, ''), variant: 'destructive' })
    }
  }

  const entrar = async () => {
    setEntrando(true)
    try {
      await verVidrieria(empresa.id)
      navigate('/dashboard')
    } catch (err) {
      toast({ title: 'No se pudo abrir la vidriería', description: mensajeError(err, ''), variant: 'destructive' })
      setEntrando(false)
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(abierto) => !abierto && onClose()}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {empresa.nombre}
              {!empresa.activa && <Badge variant="secondary">Suspendida</Badge>}
            </DialogTitle>
            <DialogDescription>
              Desde {formatFecha(empresa.created_at)} · {empresa.clientes} clientes · {empresa.cotizaciones_total} cotizaciones en total
            </DialogDescription>
          </DialogHeader>

          {isLoading ? (
            <LoadingSpinner className="py-8" />
          ) : (
            <div className="max-h-80 overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2">Usuario</th>
                    <th className="px-3 py-2">Rol</th>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Último ingreso</th>
                  </tr>
                </thead>
                <tbody>
                  {(usuarios ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">Sin usuarios</td>
                    </tr>
                  )}
                  {(usuarios ?? []).map((u) => (
                    <tr key={u.id} className="border-b last:border-0">
                      <td className="px-3 py-2">
                        <p className="font-medium">{nombreCompleto(u)}</p>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-3 py-2">{nombreRol(u.rol)}</td>
                      <td className="px-3 py-2">
                        {!u.activo ? (
                          <Badge variant="secondary">Desactivado</Badge>
                        ) : u.debe_cambiar_password ? (
                          <Badge variant="warning">Sin primer ingreso</Badge>
                        ) : (
                          <Badge variant="success">Activo</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2" title={u.ultimo_ingreso ? formatFechaHora(u.ultimo_ingreso) : undefined}>
                        {haceCuanto(u.ultimo_ingreso)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant={empresa.activa ? 'outline' : 'default'} onClick={() => setConfirmar(true)}>
              <Power className="mr-2 h-4 w-4" />
              {empresa.activa ? 'Suspender' : 'Reactivar'}
            </Button>
            <Button onClick={entrar} disabled={entrando}>
              {entrando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
              Ver sus datos (solo lectura)
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmar}
        onOpenChange={setConfirmar}
        title={empresa.activa ? `¿Suspender ${empresa.nombre}?` : `¿Reactivar ${empresa.nombre}?`}
        description={
          empresa.activa
            ? 'Ninguno de sus usuarios podrá ver ni registrar nada hasta que la reactives. Sus datos se conservan.'
            : 'Sus usuarios activos podrán volver a entrar y ver todo como antes.'
        }
        confirmLabel={empresa.activa ? 'Suspender' : 'Reactivar'}
        variant={empresa.activa ? 'destructive' : 'default'}
        loading={cambiarEstado.isPending}
        onConfirm={alternar}
      />
    </>
  )
}
