import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { buscarAuditoria, useAuditoriaPaginada, usePersonasAuditoria, type FiltrosAuditoria } from '@/hooks/usePlataforma'
import { useToast } from '@/hooks/useToast'
import { cn, hoyBogota, mensajeError } from '@/lib/utils'
import { fechaHoraCorta, horaCorta } from './fechas'
import { Encabezado, Vacio, AccionRegistrada, Cargando, Desplegable, Iniciales } from './componentes'
import { boton, td, th } from './estilos'
import { exportarExcel } from './exportar'
import { ACCIONES_AUDITORIA, accionAuditoria } from './negocio'

/**
 * Todo lo que hicieron los superadmins: suspensiones, pagos, planes, notas, cada vez que
 * alguien entró a ver los datos de una vidriería y cada vez que se abrió el modo sudo. La
 * base lo registra sola (triggers) y nadie lo puede editar ni borrar desde la app.
 */
const PERIODOS = [
  { valor: 'hoy', etiqueta: 'Hoy', dias: 0 },
  { valor: '7', etiqueta: 'Últimos 7 días', dias: 7 },
  { valor: '30', etiqueta: 'Últimos 30 días', dias: 30 },
  { valor: '90', etiqueta: 'Últimos 90 días', dias: 90 },
  { valor: '365', etiqueta: 'Último año', dias: 365 },
  { valor: 'todo', etiqueta: 'Desde el inicio', dias: null },
] as const
type Periodo = (typeof PERIODOS)[number]['valor']

const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })
const diaLargo = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' })

/** Inicio del periodo (medianoche de Colombia del primer día). */
function desdePeriodo(p: Periodo): string | null {
  const dias = PERIODOS.find((x) => x.valor === p)?.dias
  if (dias === null || dias === undefined) return null
  const hoy = hoyBogota()
  const inicio = new Date(`${hoy}T00:00:00-05:00`)
  inicio.setUTCDate(inicio.getUTCDate() - dias)
  return inicio.toISOString()
}

function tituloDia(clave: string): string {
  const hoy = hoyBogota()
  const ayer = diaBogota.format(new Date(Date.now() - 86_400_000))
  if (clave === hoy) return 'Hoy'
  if (clave === ayer) return 'Ayer'
  const t = diaLargo.format(new Date(`${clave}T12:00:00-05:00`)).replace(/\./g, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const POR_PAGINA = 50

export function AuditoriaPage() {
  const { toast } = useToast()
  const [periodo, setPeriodo] = useState<Periodo>('30')
  const [quien, setQuien] = useState('todos')
  const [accion, setAccion] = useState('todas')
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')
  const [exportando, setExportando] = useState(false)

  // La búsqueda va al servidor: espera a que la persona deje de escribir.
  useEffect(() => {
    const t = setTimeout(() => setBuscado(texto), 300)
    return () => clearTimeout(t)
  }, [texto])

  const filtros: FiltrosAuditoria = useMemo(
    () => ({
      desde: desdePeriodo(periodo),
      actor: quien === 'todos' ? null : quien,
      accion: accion === 'todas' ? null : accion,
      texto: buscado,
    }),
    [periodo, quien, accion, buscado]
  )

  const { data, isLoading, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage, error } = useAuditoriaPaginada(filtros, POR_PAGINA)
  const { data: personas } = usePersonasAuditoria()

  const filas = useMemo(() => (data?.pages ?? []).flatMap((p) => p.filas), [data])
  const total = data?.pages[0]?.total ?? 0

  // Registros agrupados por día (hora de Colombia), como el historial de Safari.
  const dias = useMemo(() => {
    const grupos: { clave: string; filas: typeof filas }[] = []
    for (const f of filas) {
      const clave = diaBogota.format(new Date(f.created_at))
      const ultimo = grupos[grupos.length - 1]
      if (ultimo?.clave === clave) ultimo.filas.push(f)
      else grupos.push({ clave, filas: [f] })
    }
    return grupos
  }, [filas])

  const nombrePeriodo = PERIODOS.find((p) => p.valor === periodo)!.etiqueta.toLowerCase()

  const exportar = async () => {
    setExportando(true)
    try {
      const { filas: todas, total: n } = await buscarAuditoria(filtros, 5000)
      exportarExcel(
        'auditoria-vidriosystem',
        'Auditoría',
        [
          { titulo: 'Fecha', ancho: 20 },
          { titulo: 'Quién', ancho: 30 },
          { titulo: 'Acción', ancho: 20 },
          { titulo: 'Vidriería', ancho: 30 },
          { titulo: 'Detalle', ancho: 60 },
          { titulo: 'IP', ancho: 16 },
        ],
        todas.map((f) => [fechaHoraCorta(f.created_at), f.actor_email, accionAuditoria(f.accion).nombre, f.empresa_nombre, f.detalle, f.ip])
      )
      if (n > todas.length) toast({ title: `Se exportaron los ${todas.length} más recientes de ${n}. Acorta el periodo para el resto.` })
    } catch (err) {
      toast({ title: mensajeError(err, 'No se pudo exportar'), variant: 'destructive' })
    } finally {
      setExportando(false)
    }
  }

  return (
    <div className="space-y-6">
      <Encabezado
        titulo="Auditoría"
        descripcion="Cada acción del equipo queda registrada aquí automáticamente. Nadie la puede editar ni borrar."
      >
        <button type="button" className={boton('contorno')} onClick={exportar} disabled={total === 0 || exportando}>
          {exportando && <Loader2 className="h-4 w-4 animate-spin" />}
          Exportar a Excel
        </button>
      </Encabezado>

      <div className="flex flex-wrap items-center gap-2">
        <Desplegable etiqueta="Periodo" valor={periodo} onCambio={(v) => setPeriodo(v as Periodo)} opciones={PERIODOS.map((p) => ({ valor: p.valor, etiqueta: p.etiqueta }))} />
        <Desplegable
          etiqueta="Quién"
          valor={quien}
          onCambio={setQuien}
          opciones={[{ valor: 'todos', etiqueta: 'Todo el equipo' }, ...(personas ?? []).map((p) => ({ valor: p, etiqueta: p }))]}
        />
        <Desplegable
          etiqueta="Acción"
          valor={accion}
          onCambio={setAccion}
          opciones={[
            { valor: 'todas', etiqueta: 'Todas las acciones' },
            ...Object.entries(ACCIONES_AUDITORIA).map(([valor, a]) => ({ valor, etiqueta: a.nombre })),
          ]}
        />
        <input
          placeholder="Buscar"
          aria-label="Buscar por vidriería o detalle"
          maxLength={80}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="h-9 min-w-48 flex-1 rounded-lg px-3 text-sm sm:flex-none"
        />
        <span className="ml-auto flex items-center gap-1.5 text-xs text-gris-500" aria-live="polite">
          {isFetching && !isFetchingNextPage && <Loader2 className="h-3 w-3 animate-spin" />}
          {total === 1 ? '1 registro' : `${total.toLocaleString('es-CO')} registros`} · {nombrePeriodo}
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : error ? (
          <Vacio>{mensajeError(error, 'No se pudo cargar la auditoría')}</Vacio>
        ) : filas.length === 0 ? (
          <Vacio>No hay registros con esos filtros ({nombrePeriodo}).</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-sm md:table-fixed lg:min-w-[760px]">
              <thead className="border-b border-gris-200">
                <tr>
                  {/* En el celular la tabla va en ancho automático: con table-fixed, la fila del
                      día (colSpan 4) repartía el ancho con las columnas escondidas y «Qué pasó»
                      quedaba de 100 px. */}
                  <th className={cn(th, 'w-[4.75rem] sm:w-28')}>Hora</th>
                  <th className={th}>Qué pasó</th>
                  <th className={cn(th, 'hidden w-56 md:table-cell')}>Quién</th>
                  <th className={cn(th, 'hidden w-28 lg:table-cell')}>IP</th>
                </tr>
              </thead>
              {dias.map((d) => (
                <tbody key={d.clave} className="divide-y divide-gris-100">
                  <tr className="bg-gris-900/[0.025]">
                    <th colSpan={4} scope="colgroup" className="px-4 py-2 text-left text-xs font-semibold text-gris-700">
                      {tituloDia(d.clave)}
                    </th>
                  </tr>
                  {d.filas.map((f) => (
                    <tr key={f.id} className="align-top">
                      <td className={cn(td, 'align-top whitespace-nowrap tabular-nums text-gris-500')}>{horaCorta(f.created_at)}</td>
                      {/* w-full + max-w-0: en ancho automático toma lo que queda y el texto se parte. */}
                      <td className={cn(td, 'w-full max-w-0 align-top md:w-auto md:max-w-none')}>
                        <div className="flex min-w-0 items-center gap-2">
                          <AccionRegistrada accion={f.accion} />
                          {f.empresa_id && (
                            <Link
                              to={`/plataforma/vidrierias/${f.empresa_id}`}
                              className="truncate font-medium text-gris-900 hover:underline"
                              title={f.empresa_nombre ?? undefined}
                            >
                              {f.empresa_nombre}
                            </Link>
                          )}
                        </div>
                        <Detalle texto={f.detalle} />
                        {/* En el celular, quién lo hizo va debajo. */}
                        {f.actor_email && <p className="mt-1 truncate text-xs text-gris-500 md:hidden">{f.actor_email.split('@')[0]}</p>}
                      </td>
                      <td className={cn(td, 'hidden align-top md:table-cell')}>
                        {f.actor_email ? (
                          <div className="flex min-w-0 items-center gap-2" title={f.actor_email}>
                            <Iniciales nombre={f.actor_email.split('@')[0].replace(/[._-]+/g, ' ').toUpperCase()} className="h-6 w-6 text-[10px]" />
                            <span className="truncate text-gris-700">{f.actor_email.split('@')[0]}</span>
                          </div>
                        ) : (
                          <span className="text-gris-400">—</span>
                        )}
                      </td>
                      <td className={cn(td, 'hidden align-top whitespace-nowrap font-mono text-xs text-gris-500 lg:table-cell')}>{f.ip ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}

        {filas.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-gris-100 px-4 py-3 text-xs text-gris-500">
            <span>
              Mostrando {filas.length.toLocaleString('es-CO')} de {total.toLocaleString('es-CO')}
            </span>
            {hasNextPage ? (
              <button type="button" className={boton('contorno', true)} onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                {isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Ver {Math.min(POR_PAGINA, total - filas.length)} más antiguos
              </button>
            ) : (
              <span>{periodo === 'todo' ? 'Es todo el registro' : 'Es todo en este periodo'}</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Detalle en una o dos líneas; si es más largo se abre con «Ver todo». */
function Detalle({ texto }: { texto: string | null }) {
  const [abierto, setAbierto] = useState(false)
  if (!texto) return null
  const lineas = texto.split(/\r?\n/).filter(Boolean)
  const largo = lineas.length > 2 || texto.length > 140
  return (
    <div className="mt-1.5 text-xs leading-relaxed text-gris-500">
      <p className={cn('whitespace-pre-line', !abierto && largo && 'line-clamp-2')}>{lineas.join('\n')}</p>
      {largo && (
        <button type="button" onClick={() => setAbierto((v) => !v)} className="mt-0.5 font-medium text-gris-700 hover:underline">
          {abierto ? 'Ver menos' : 'Ver todo'}
        </button>
      )}
    </div>
  )
}
