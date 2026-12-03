import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useResumenEmpresas } from '@/hooks/usePlataforma'
import { cn, formatCOP, formatFecha, formatFechaHora } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { CobroEmpresa, Encabezado, EstadoEmpresa, Iniciales, PlanEmpresaTexto, Vacio } from './componentes'
import { td, th } from './estilos'
import { haceCuanto } from './fechas'
import { necesitaAtencion, type Filtro } from './negocio'

const FILTROS: { valor: Filtro; nombre: string; aplica: (e: EmpresaResumen) => boolean }[] = [
  { valor: 'todas', nombre: 'Todas', aplica: () => true },
  { valor: 'activas', nombre: 'Activas', aplica: (e) => e.activa },
  { valor: 'atencion', nombre: 'Requieren atención', aplica: necesitaAtencion },
  { valor: 'suspendidas', nombre: 'Suspendidas', aplica: (e) => !e.activa },
]

type Orden = 'nombre' | 'actividad' | 'vendido' | 'cobro'

/** Todas las vidrierías. Clic en una para ver su ficha. */
export function VidrieriasPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()
  const navigate = useNavigate()
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [orden, setOrden] = useState<Orden>('nombre')

  const conteos = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.valor, (empresas ?? []).filter(f.aplica).length])) as Record<Filtro, number>,
    [empresas]
  )

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    const aplica = FILTROS.find((f) => f.valor === filtro)!.aplica
    const lista = (empresas ?? []).filter((e) => aplica(e) && (!texto || e.nombre.toLowerCase().includes(texto)))
    const por: Record<Orden, (a: EmpresaResumen, b: EmpresaResumen) => number> = {
      nombre: (a, b) => a.nombre.localeCompare(b.nombre),
      actividad: (a, b) => (b.ultima_actividad ?? '').localeCompare(a.ultima_actividad ?? ''),
      vendido: (a, b) => b.valor_vendido_30d - a.valor_vendido_30d,
      cobro: (a, b) => (a.proximo_cobro ?? '9999').localeCompare(b.proximo_cobro ?? '9999'),
    }
    return [...lista].sort(por[orden])
  }, [empresas, busqueda, filtro, orden])

  return (
    <div className="space-y-6">
      <Encabezado titulo="Vidrierías" descripcion={empresas ? `${empresas.length} en total` : undefined} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              onClick={() => setFiltro(f.valor)}
              className={cn(
                'border-b-2 pb-1.5',
                filtro === f.valor ? 'border-stone-900 font-medium text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-900'
              )}
            >
              {f.nombre}
              <span
                className={cn(
                  'ml-1.5 tabular-nums',
                  f.valor === 'atencion' && conteos.atencion > 0 ? 'text-amber-700' : 'text-stone-400'
                )}
              >
                {conteos[f.valor] ?? 0}
              </span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <select
            value={orden}
            onChange={(e) => setOrden(e.target.value as Orden)}
            aria-label="Ordenar"
            className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm text-stone-700"
          >
            <option value="nombre">Por nombre</option>
            <option value="actividad">Más recientes primero</option>
            <option value="vendido">Más ventas primero</option>
            <option value="cobro">Cobro más cercano</option>
          </select>
          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              placeholder="Filtrar por nombre"
              maxLength={80}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="h-9 w-full rounded-md border border-stone-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-stone-400"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
        {isLoading ? (
          <LoadingSpinner className="py-16" />
        ) : visibles.length === 0 ? (
          <Vacio>{empresas?.length ? 'Ninguna coincide con el filtro.' : 'Todavía no hay vidrierías.'}</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200">
                <tr>
                  <th className={th}>Vidriería</th>
                  <th className={th}>Estado</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Próximo cobro</th>
                  <th className={cn(th, 'text-right')}>Usuarios</th>
                  <th className={cn(th, 'text-right')}>Cotiz. 30 d</th>
                  <th className={cn(th, 'text-right')}>Vendido 30 d</th>
                  <th className={th}>Actividad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibles.map((e) => (
                  <tr
                    key={e.id}
                    tabIndex={0}
                    className="cursor-pointer hover:bg-stone-50 focus:bg-stone-50 focus:outline-none"
                    onClick={() => navigate(`/plataforma/vidrierias/${e.id}`)}
                    onKeyDown={(ev) => ev.key === 'Enter' && navigate(`/plataforma/vidrierias/${e.id}`)}
                  >
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <Iniciales nombre={e.nombre} className="h-8 w-8 text-[11px]" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-stone-900">{e.nombre}</p>
                          <p className="text-xs text-stone-400">Desde {formatFecha(e.created_at)}</p>
                        </div>
                      </div>
                    </td>
                    <td className={td}>
                      <EstadoEmpresa empresa={e} />
                    </td>
                    <td className={td}>
                      <PlanEmpresaTexto empresa={e} />
                    </td>
                    <td className={td}>
                      <CobroEmpresa empresa={e} />
                    </td>
                    <td className={cn(td, 'text-right tabular-nums')}>
                      {e.usuarios_activos}
                      {e.usuarios_total > e.usuarios_activos && <span className="text-stone-400"> / {e.usuarios_total}</span>}
                    </td>
                    <td className={cn(td, 'text-right tabular-nums')}>{e.cotizaciones_30d}</td>
                    <td className={cn(td, 'text-right tabular-nums')}>{formatCOP(e.valor_vendido_30d)}</td>
                    <td className={cn(td, 'text-stone-500')} title={e.ultima_actividad ? formatFechaHora(e.ultima_actividad) : undefined}>
                      {haceCuanto(e.ultima_actividad)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
