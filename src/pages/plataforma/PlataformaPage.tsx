import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Building2, FileText, Power, TrendingUp, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useToast } from '@/hooks/useToast'
import {
  useActividadDiaria, useCambiarEstadoEmpresa, useResumenEmpresas, useUsuariosDeEmpresa,
} from '@/hooks/usePlataforma'
import { formatCOP, formatFecha, formatFechaHora, mensajeError, nombreCompleto } from '@/lib/utils'
import { nombreRol } from '@/lib/roles'
import type { EmpresaResumen } from '@/types/database'

/** Días sin actividad a partir de los cuales una vidriería se marca "sin uso". */
const DIAS_SIN_USO = 14

function diasDesde(fecha: string | null): number | null {
  if (!fecha) return null
  return Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000)
}

function haceCuanto(fecha: string | null): string {
  const dias = diasDesde(fecha)
  if (dias === null) return 'Nunca'
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  if (dias < 30) return `Hace ${dias} días`
  const meses = Math.floor(dias / 30)
  return meses === 1 ? 'Hace 1 mes' : `Hace ${meses} meses`
}

const diaCorto = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * Panel de los dueños del sistema: todas las vidrierías, cuánto las usan y acceso a
 * suspenderlas. Las cifras salen de funciones SECURITY DEFINER (plataforma_*).
 */
export function PlataformaPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()
  const { data: actividad, isLoading: cargandoActividad } = useActividadDiaria(30)
  const [detalle, setDetalle] = useState<EmpresaResumen | null>(null)

  const totales = useMemo(() => {
    const lista = empresas ?? []
    return {
      activas: lista.filter((e) => e.activa).length,
      total: lista.length,
      usuarios: lista.reduce((s, e) => s + e.usuarios_activos, 0),
      cotizaciones: lista.reduce((s, e) => s + e.cotizaciones_30d, 0),
      vendidas: lista.reduce((s, e) => s + e.vendidas_30d, 0),
      vendido: lista.reduce((s, e) => s + e.valor_vendido_30d, 0),
      sinUso: lista.filter((e) => e.activa && (diasDesde(e.ultima_actividad) ?? Infinity) >= DIAS_SIN_USO).length,
    }
  }, [empresas])

  const datosGrafico = useMemo(
    () => (actividad ?? []).map((d) => ({ ...d, etiqueta: diaCorto.format(new Date(d.dia)) })),
    [actividad]
  )

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Plataforma</h2>
        <p className="text-sm text-muted-foreground">Todas las vidrierías que usan VidrioSystem. Cifras de los últimos 30 días.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador
          icono={Building2}
          titulo="Vidrierías activas"
          valor={isLoading ? '…' : String(totales.activas)}
          detalle={isLoading ? '' : `${totales.total} en total${totales.sinUso ? ` · ${totales.sinUso} sin uso` : ''}`}
        />
        <Indicador icono={Users} titulo="Usuarios activos" valor={isLoading ? '…' : String(totales.usuarios)} />
        <Indicador icono={FileText} titulo="Cotizaciones" valor={isLoading ? '…' : String(totales.cotizaciones)} detalle="Creadas en 30 días" />
        <Indicador
          icono={TrendingUp}
          titulo="Vendido"
          valor={isLoading ? '…' : formatCOP(totales.vendido)}
          detalle={isLoading ? '' : `${totales.vendidas} cotizaciones vendidas`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Actividad diaria</CardTitle>
          <CardDescription>Cotizaciones creadas y vendidas por día, en todas las vidrierías</CardDescription>
        </CardHeader>
        <CardContent>
          {cargandoActividad ? (
            <LoadingSpinner className="py-12" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={datosGrafico}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis dataKey="etiqueta" className="text-xs" interval="preserveStartEnd" minTickGap={16} />
                <YAxis className="text-xs" allowDecimals={false} width={32} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="cotizaciones" name="Creadas" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="vendidas" name="Vendidas" fill="hsl(var(--primary) / 0.4)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Vidrierías</CardTitle>
          <CardDescription>Clic en una para ver sus usuarios o suspenderla</CardDescription>
        </CardHeader>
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
                  {empresas.map((e) => {
                    const dias = diasDesde(e.ultima_actividad)
                    const sinUso = e.activa && (dias === null || dias >= DIAS_SIN_USO)
                    return (
                      <tr
                        key={e.id}
                        className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                        onClick={() => setDetalle(e)}
                      >
                        <td className="px-4 py-3 font-medium">{e.nombre}</td>
                        <td className="px-4 py-3">
                          {!e.activa ? (
                            <Badge variant="secondary">Suspendida</Badge>
                          ) : sinUso ? (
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
                    )
                  })}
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

function Indicador({
  icono: Icono,
  titulo,
  valor,
  detalle,
}: {
  icono: typeof Building2
  titulo: string
  valor: string
  detalle?: string
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          {titulo}
          <Icono className="h-4 w-4" />
        </div>
        <p className="mt-2 text-2xl font-bold tabular-nums">{valor}</p>
        {detalle && <p className="mt-1 text-xs text-muted-foreground">{detalle}</p>}
      </CardContent>
    </Card>
  )
}

function DetalleEmpresaDialog({ empresa, onClose }: { empresa: EmpresaResumen | null; onClose: () => void }) {
  const { data: usuarios, isLoading } = useUsuariosDeEmpresa(empresa?.id ?? null)
  const cambiarEstado = useCambiarEstadoEmpresa()
  const { toast } = useToast()
  const [confirmar, setConfirmar] = useState(false)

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

          <div className="flex justify-end">
            <Button variant={empresa.activa ? 'destructive' : 'default'} onClick={() => setConfirmar(true)}>
              <Power className="mr-2 h-4 w-4" />
              {empresa.activa ? 'Suspender vidriería' : 'Reactivar vidriería'}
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
