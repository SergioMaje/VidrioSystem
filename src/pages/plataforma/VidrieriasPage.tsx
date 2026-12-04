import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, Search } from 'lucide-react'
import { useResumenEmpresas } from '@/hooks/usePlataforma'
import { cn, formatCOP } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { CobroEmpresa, Encabezado, EstadoEmpresa, Iniciales, PlanEmpresaTexto, Vacio, Segmentos, Cargando, Desplegable } from './componentes'
import { td, th } from './estilos'
import { haceCuanto, fechaHoraCorta, fechaCorta } from './fechas'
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
      <Encabezado
        titulo="Vidrierías"
        descripcion={
          empresas
            ? conteos.atencion > 0
              ? `${conteos.atencion} ${conteos.atencion === 1 ? 'requiere' : 'requieren'} atención`
              : 'Todas en orden'
            : undefined
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <Segmentos
            etiqueta="Filtrar"
            valor={filtro}
            onCambio={setFiltro}
            opciones={FILTROS.map((f) => ({
              valor: f.valor,
              etiqueta: (
                <>
                  {f.nombre}
                  <span
                    className={cn(
                      'ml-1.5 tabular-nums',
                      f.valor === 'atencion' && conteos.atencion > 0 ? 'text-apple-naranja-texto' : 'text-gris-400'
                    )}
                  >
                    {conteos[f.valor] ?? 0}
                  </span>
                </>
              ),
            }))}
          />
        </div>
        <div className="flex gap-2">
          <Desplegable
            etiqueta="Ordenar"
            valor={orden}
            onCambio={setOrden}
            opciones={[
              { valor: 'nombre', etiqueta: 'Por nombre' },
              { valor: 'actividad', etiqueta: 'Más recientes primero' },
              { valor: 'vendido', etiqueta: 'Más ventas primero' },
              { valor: 'cobro', etiqueta: 'Cobro más cercano' },
            ]}
          />
          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gris-400" />
            <input
              placeholder="Filtrar por nombre"
              maxLength={80}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="h-9 w-full rounded-lg pl-9 pr-3 text-sm"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : visibles.length === 0 ? (
          <Vacio>{empresas?.length ? 'Ninguna coincide con el filtro.' : 'Todavía no hay vidrierías.'}</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gris-200">
                <tr>
                  <th className={th}>Vidriería</th>
                  <th className={th}>Estado</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Próximo cobro</th>
                  <th className={cn(th, 'text-right')}>Usuarios</th>
                  <th className={cn(th, 'text-right')}>Cotiz. 30 d</th>
                  <th className={cn(th, 'text-right')}>Vendido 30 d</th>
                  <th className={th}>Actividad</th>
                  <th className="w-8" aria-label="Abrir" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {visibles.map((e) => (
                  <tr
                    key={e.id}
                    tabIndex={0}
                    className="group cursor-pointer hover:bg-gris-900/[0.025] focus-visible:bg-gris-900/[0.025]"
                    onClick={() => navigate(`/plataforma/vidrierias/${e.id}`)}
                    onKeyDown={(ev) => ev.key === 'Enter' && navigate(`/plataforma/vidrierias/${e.id}`)}
                  >
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <Iniciales nombre={e.nombre} className="h-8 w-8 text-[11px]" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gris-900">{e.nombre}</p>
                          <p className="text-xs text-gris-400">Desde {fechaCorta(e.created_at)}</p>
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
                      {e.usuarios_total > e.usuarios_activos && <span className="text-gris-400"> / {e.usuarios_total}</span>}
                    </td>
                    <td className={cn(td, 'text-right tabular-nums')}>{e.cotizaciones_30d}</td>
                    <td className={cn(td, 'text-right tabular-nums')}>{formatCOP(e.valor_vendido_30d)}</td>
                    <td className={cn(td, 'text-gris-500')} title={e.ultima_actividad ? fechaHoraCorta(e.ultima_actividad) : undefined}>
                      {haceCuanto(e.ultima_actividad)}
                    </td>
                    <td className="w-8 pr-4 text-gris-300">
                      <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:text-gris-500" />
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
