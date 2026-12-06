import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban, Boxes, Building2, ChevronRight, DollarSign, HardHat, KeyRound, Loader2, LogIn, Percent, Search, ShieldCheck,
  Tag, Trash2, UserCog, type LucideIcon,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CampoFecha } from '@/components/shared/CampoFecha'
import { FiltroYBusqueda } from '@/components/shared/FiltroYBusqueda'
import { EmptyState } from '@/components/shared/EmptyState'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuditoriaVidrieria, type RegistroAuditoria } from '@/hooks/useAuditoriaVidrieria'
import { useUsuariosEmpresa } from '@/hooks/useUsuariosEmpresa'
import { cn, hoyBogota, mensajeError, nombreCompleto } from '@/lib/utils'
import { fechaCorta, horaCorta } from '@/pages/plataforma/fechas'

/** Tipos para filtrar. La base acepta el nombre exacto o el prefijo («caja» trae caja_abierta…). */
const TIPOS: { valor: string; nombre: string }[] = [
  { valor: 'caja', nombre: 'Caja: apertura y cierre' },
  { valor: 'caja_diferencia', nombre: 'Caja cerrada con diferencia' },
  { valor: 'egreso', nombre: 'Egresos de caja' },
  { valor: 'cotizacion_anulada', nombre: 'Cotizaciones anuladas' },
  { valor: 'pago', nombre: 'Pagos anulados o autorizados' },
  { valor: 'venta_anulada', nombre: 'Ventas de mostrador anuladas' },
  { valor: 'descuento', nombre: 'Descuentos' },
  { valor: 'credito_autorizado', nombre: 'Créditos autorizados' },
  { valor: 'anticipo', nombre: 'Anticipos bajo el mínimo' },
  { valor: 'trabajador', nombre: 'Préstamos, adelantos y bonos' },
  { valor: 'precio', nombre: 'Cambios de precio' },
  { valor: 'ajuste_inventario', nombre: 'Ajustes de inventario' },
  { valor: 'usuario', nombre: 'Usuarios y roles' },
  { valor: 'entrada', nombre: 'Entradas al sistema' },
]

type Estilo = { icono: LucideIcon; color: string }

/** Ícono y color de cada acción: rojo lo que borra o anula, naranja la plata delicada. */
function estilo(accion: string): Estilo {
  if (accion.endsWith('_anulada') || accion.endsWith('_anulado') || accion.endsWith('_borrado'))
    return { icono: accion.endsWith('_borrado') ? Trash2 : Ban, color: 'from-[#ff6961] to-[#ff3b30]' }
  if (accion === 'caja_diferencia') return { icono: DollarSign, color: 'from-[#ff6961] to-[#ff3b30]' }
  if (accion.startsWith('caja') || accion === 'egreso') return { icono: DollarSign, color: 'from-[#ffb340] to-[#ff9500]' }
  if (accion.startsWith('trabajador')) return { icono: HardHat, color: 'from-[#ffb340] to-[#ff9500]' }
  if (accion === 'descuento') return { icono: Percent, color: 'from-[#ffb340] to-[#ff9500]' }
  if (accion === 'precio') return { icono: Tag, color: 'from-[#bf5af2] to-[#a040d8]' }
  if (accion === 'ajuste_inventario') return { icono: Boxes, color: 'from-[#bf5af2] to-[#a040d8]' }
  if (accion.startsWith('usuario')) return { icono: UserCog, color: 'from-[#2f8cff] to-[#0071e3]' }
  if (accion === 'entrada') return { icono: LogIn, color: 'from-[#8e8e93] to-[#636366]' }
  if (accion === 'configuracion') return { icono: Building2, color: 'from-[#8e8e93] to-[#636366]' }
  if (accion === 'credito_autorizado' || accion.startsWith('anticipo') || accion === 'pago_autorizado')
    return { icono: KeyRound, color: 'from-[#34c759] to-[#248a3d]' }
  return { icono: ShieldCheck, color: 'from-[#8e8e93] to-[#636366]' }
}

/** A dónde lleva tocar el registro. */
function enlace(referencia: string | null): string | null {
  if (!referencia) return null
  const [tipo, id] = referencia.split(':')
  if (tipo === 'cotizacion') return `/cotizaciones/${id}`
  if (tipo === 'trabajador') return `/trabajadores/${id}`
  if (tipo === 'caja') return '/caja'
  if (tipo === 'item') return '/inventario'
  return null
}

const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })

function Fila({ r }: { r: RegistroAuditoria }) {
  const { icono: Icono, color } = estilo(r.accion)
  const a = enlace(r.referencia)
  const contenido = (
    <>
      <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-b text-white', color)} aria-hidden>
        <Icono className="h-3.5 w-3.5" strokeWidth={2.25} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm text-gris-900">{r.detalle}</span>
        <span className="mt-0.5 block text-xs text-gris-500">
          {r.usuario_nombre ?? 'Sistema'} · {horaCorta(r.created_at)}
        </span>
      </span>
      {a && <ChevronRight className="mt-1.5 h-4 w-4 shrink-0 text-gris-400" />}
    </>
  )
  const clase = 'flex items-start gap-3 px-4 py-3'
  return a ? (
    <Link to={a} className={cn(clase, 'transition-colors hover:bg-gris-900/[0.03]')}>{contenido}</Link>
  ) : (
    <div className={clase}>{contenido}</div>
  )
}

/**
 * Configuración → Auditoría: lo delicado que pasó en la vidriería, con quién y cuándo.
 * No guarda IP ni aparato. Nadie la puede cambiar ni borrar, tampoco el administrador.
 */
export function AuditoriaTab() {
  const [usuarioId, setUsuarioId] = useState<string | null>(null)
  const [accion, setAccion] = useState<string | null>(null)
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [texto, setTexto] = useState('')
  const { data: usuarios } = useUsuariosEmpresa()
  const consulta = useAuditoriaVidrieria({ usuarioId, accion, desde, hasta, texto })

  const registros = useMemo(() => consulta.data?.pages.flat() ?? [], [consulta.data])
  const total = registros[0]?.total ?? 0
  const porDia = useMemo(() => {
    const grupos: { dia: string; filas: RegistroAuditoria[] }[] = []
    for (const r of registros) {
      const dia = diaBogota.format(new Date(r.created_at))
      const ultimo = grupos[grupos.length - 1]
      if (ultimo?.dia === dia) ultimo.filas.push(r)
      else grupos.push({ dia, filas: [r] })
    }
    return grupos
  }, [registros])

  const hoy = hoyBogota()
  const filtrando = usuarioId || accion || desde || hasta || texto.trim()

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Lo delicado que pasa en la vidriería: anulaciones, caja, descuentos, préstamos, precios, usuarios y entradas.
        Queda quién lo hizo y cuándo. Nadie la puede cambiar ni borrar.
      </p>

      {/* Celular: lupa y filtro (usuario y tipo) en botones de vidrio; las fechas, debajo. */}
      <FiltroYBusqueda
        className="sm:hidden"
        busqueda={texto}
        onBusqueda={setTexto}
        placeholder="Buscar (número, nombre, motivo…)"
        grupos={[
          {
            titulo: 'Usuario',
            valor: usuarioId ?? 'todos',
            todas: 'todos',
            onCambio: (v) => setUsuarioId(v === 'todos' ? null : v),
            opciones: [{ valor: 'todos', etiqueta: 'Todos los usuarios' }, ...(usuarios ?? []).map((u) => ({ valor: u.id, etiqueta: nombreCompleto(u) }))],
          },
          {
            titulo: 'Tipo',
            valor: accion ?? 'todos',
            todas: 'todos',
            onCambio: (v) => setAccion(v === 'todos' ? null : v),
            opciones: [{ valor: 'todos', etiqueta: 'Todo' }, ...TIPOS.map((t) => ({ valor: t.valor, etiqueta: t.nombre }))],
          },
        ]}
      />
      <div className="grid grid-cols-2 gap-3 sm:hidden">
        <CampoFecha id="auditoria-desde-movil" etiqueta="Desde" placeholder="Desde" valor={desde} max={hasta || hoy} onCambio={setDesde} />
        <CampoFecha id="auditoria-hasta-movil" etiqueta="Hasta" placeholder="Hasta" valor={hasta} min={desde || undefined} max={hoy} onCambio={setHasta} />
      </div>

      <div className="hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_0.8fr_0.8fr]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar (número, nombre, motivo…)" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar en la auditoría" />
        </div>
        <Select value={usuarioId ?? 'todos'} onValueChange={(v) => setUsuarioId(v === 'todos' ? null : v)}>
          <SelectTrigger aria-label="Usuario"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los usuarios</SelectItem>
            {(usuarios ?? []).map((u) => (
              <SelectItem key={u.id} value={u.id}>{nombreCompleto(u)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={accion ?? 'todos'} onValueChange={(v) => setAccion(v === 'todos' ? null : v)}>
          <SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todo</SelectItem>
            {TIPOS.map((t) => (
              <SelectItem key={t.valor} value={t.valor}>{t.nombre}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <CampoFecha id="auditoria-desde" etiqueta="Desde" placeholder="Desde" valor={desde} max={hasta || hoy} onCambio={setDesde} />
        <CampoFecha id="auditoria-hasta" etiqueta="Hasta" placeholder="Hasta" valor={hasta} min={desde || undefined} max={hoy} onCambio={setHasta} />
      </div>

      {consulta.isLoading ? (
        <LoadingSpinner className="py-12" />
      ) : consulta.isError ? (
        <p className="text-sm text-destructive">{mensajeError(consulta.error, 'No se pudo cargar la auditoría')}</p>
      ) : registros.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShieldCheck}
            title={filtrando ? 'Nada con esos filtros' : 'Todavía no hay nada'}
            description={filtrando ? 'Prueba con otro usuario, tipo o fechas.' : 'Aquí aparecerá lo delicado que pase en la vidriería.'}
          />
        </Card>
      ) : (
        <>
          <p className="text-xs text-gris-500">
            {total === 1 ? '1 registro' : `${total.toLocaleString('es-CO')} registros`}
          </p>
          {porDia.map(({ dia, filas }) => (
            <section key={dia} className="space-y-1.5">
              <h3 className="px-1 text-xs font-medium uppercase tracking-wide text-gris-500">
                {dia === hoy ? 'Hoy' : fechaCorta(dia)}
              </h3>
              <Card>
                <CardContent className="divide-y divide-gris-900/[0.06] p-0">
                  {filas.map((r) => <Fila key={r.id} r={r} />)}
                </CardContent>
              </Card>
            </section>
          ))}
          {consulta.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => void consulta.fetchNextPage()} disabled={consulta.isFetchingNextPage}>
                {consulta.isFetchingNextPage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Ver más
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
