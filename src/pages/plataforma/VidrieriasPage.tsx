import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useBorradosProgramados, useResumenEmpresas } from '@/hooks/usePlataforma'
import { cn, formatCOP } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { CobroEmpresa, Encabezado, EstadoEmpresa, Iniciales, PlanEmpresaTexto, Vacio, Segmentos, Cargando, ThOrden, type Orden } from './componentes'
import { td, th } from './estilos'
import { MenuEmpresa } from './MenuEmpresa'
import { haceCuanto, fechaHoraCorta, fechaCorta } from './fechas'
import { necesitaAtencion, type Filtro } from './negocio'

type Borrados = Map<string, string>

const FILTROS: { valor: Filtro; nombre: string; aplica: (e: EmpresaResumen, borrados: Borrados) => boolean }[] = [
  { valor: 'todas', nombre: 'Todas', aplica: () => true },
  { valor: 'activas', nombre: 'Activas', aplica: (e) => e.activa },
  { valor: 'atencion', nombre: 'Requieren atención', aplica: necesitaAtencion },
  { valor: 'suspendidas', nombre: 'Suspendidas', aplica: (e) => !e.activa },
  { valor: 'por_borrar', nombre: 'Por borrar', aplica: (e, b) => b.has(e.id) },
]

const SIN_BORRADOS: Borrados = new Map()

type Campo = 'nombre' | 'cobro' | 'usuarios' | 'cotizaciones' | 'vendido' | 'actividad'

/** Todas las vidrierías. Clic en una para ver su ficha. */
export function VidrieriasPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()
  const navigate = useNavigate()
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [orden, setOrden] = useState<Orden<Campo>>({ campo: 'nombre', dir: 'asc' })

  const { data: borrados = SIN_BORRADOS } = useBorradosProgramados()
  const conteos = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.valor, (empresas ?? []).filter((e) => f.aplica(e, borrados)).length])) as Record<Filtro, number>,
    [empresas, borrados]
  )

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    const aplica = FILTROS.find((f) => f.valor === filtro)!.aplica
    const lista = (empresas ?? []).filter((e) => aplica(e, borrados) && (!texto || e.nombre.toLowerCase().includes(texto)))
    // Comparación ascendente de cada columna; «desc» la invierte. Sin fecha va al final.
    const por: Record<Campo, (a: EmpresaResumen, b: EmpresaResumen) => number> = {
      nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es'),
      cobro: (a, b) => (a.proximo_cobro ?? '9999').localeCompare(b.proximo_cobro ?? '9999'),
      usuarios: (a, b) => a.usuarios_activos - b.usuarios_activos,
      cotizaciones: (a, b) => a.cotizaciones_30d - b.cotizaciones_30d,
      vendido: (a, b) => a.valor_vendido_30d - b.valor_vendido_30d,
      actividad: (a, b) => (a.ultima_actividad ?? '').localeCompare(b.ultima_actividad ?? ''),
    }
    const signo = orden.dir === 'asc' ? 1 : -1
    return [...lista].sort((a, b) => signo * por[orden.campo](a, b) || a.nombre.localeCompare(b.nombre, 'es'))
  }, [empresas, borrados, busqueda, filtro, orden])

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
        <div className="-mx-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Segmentos
            etiqueta="Filtrar"
            valor={filtro}
            onCambio={setFiltro}
            // «Por borrar» solo aparece si hay alguna programada (o si está elegido).
            opciones={FILTROS.filter((f) => f.valor !== 'por_borrar' || conteos.por_borrar > 0 || filtro === 'por_borrar').map((f) => ({
              valor: f.valor,
              atenuado: (conteos[f.valor] ?? 0) === 0,
              etiqueta: (
                <>
                  {f.nombre}
                  <span className="ml-1.5 tabular-nums text-gris-400">
                    {conteos[f.valor] ?? 0}
                  </span>
                </>
              ),
            }))}
          />
        </div>
        <div className="flex gap-2">

          <div className="relative w-full lg:w-52">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gris-400" />
            <input
              placeholder="Buscar" aria-label="Buscar vidriería"
              maxLength={80}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="h-9 w-full rounded-lg pl-9 pr-3 text-sm"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : visibles.length === 0 ? (
          <Vacio>{empresas?.length ? 'Ninguna coincide con el filtro.' : 'Todavía no hay vidrierías.'}</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm sm:[&_td]:whitespace-nowrap">
              <thead className="border-b border-gris-200">
                <tr>
                  <ThOrden campo="nombre" orden={orden} onOrden={setOrden}>
                    Vidriería
                  </ThOrden>
                  <th className={cn(th, 'hidden sm:table-cell')}>Estado</th>
                  <ThOrden campo="cobro" orden={orden} onOrden={setOrden} className="hidden md:table-cell">
                    Plan y cobro
                  </ThOrden>
                  <ThOrden campo="usuarios" orden={orden} onOrden={setOrden} derecha primero="desc" className="hidden lg:table-cell">
                    Usuarios
                  </ThOrden>
                  <ThOrden campo="vendido" orden={orden} onOrden={setOrden} derecha primero="desc" className="hidden md:table-cell">
                    Últimos 30 días
                  </ThOrden>
                  <ThOrden campo="actividad" orden={orden} onOrden={setOrden} primero="desc" className="hidden lg:table-cell">
                    Actividad
                  </ThOrden>
                  <th className="w-12" aria-label="Acciones" />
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
                    <td className={cn(td, 'max-w-0 sm:max-w-[17rem]')}>
                      <div className="flex items-center gap-3">
                        <Iniciales nombre={e.nombre} className="h-8 w-8 text-[11px]" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gris-900">{e.nombre}</p>
                          <p className="text-xs text-gris-400">Desde {fechaCorta(e.created_at)}</p>
                          {/* En el celular, el estado y el plan van debajo del nombre. */}
                          <div className="mt-1 space-y-0.5 text-xs sm:hidden">
                            <EstadoEmpresa empresa={e} borrarEl={borrados.get(e.id)} />
                            {/* Plan y cobro son bloques: lado a lado, sin el «·» que quedaba solo en una línea. */}
                            <div className="flex items-start gap-4 text-gris-500"><PlanEmpresaTexto empresa={e} /><CobroEmpresa empresa={e} /></div>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={cn(td, 'hidden sm:table-cell')}>
                      <EstadoEmpresa empresa={e} borrarEl={borrados.get(e.id)} />
                    </td>
                    <td className={cn(td, 'hidden md:table-cell')}>
                      <PlanEmpresaTexto empresa={e} />
                      <div className="mt-0.5 text-xs">
                        <CobroEmpresa empresa={e} />
                      </div>
                    </td>
                    <td className={cn(td, 'hidden text-right tabular-nums lg:table-cell')}>
                      {e.usuarios_activos}
                      {e.usuarios_total > e.usuarios_activos && <span className="text-gris-400"> / {e.usuarios_total}</span>}
                    </td>
                    <td className={cn(td, 'hidden text-right tabular-nums md:table-cell')}>
                      <span className="text-gris-900">{formatCOP(e.valor_vendido_30d)}</span>
                      <span className="block text-xs text-gris-400">
                        {e.cotizaciones_30d} cotizaci{e.cotizaciones_30d === 1 ? 'ón' : 'ones'}
                      </span>
                    </td>
                    <td className={cn(td, 'hidden text-gris-500 lg:table-cell')} title={e.ultima_actividad ? fechaHoraCorta(e.ultima_actividad) : undefined}>
                      {haceCuanto(e.ultima_actividad)}
                    </td>
                    <td className="w-12 pr-3 text-right">
                      <MenuEmpresa empresa={e} />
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
