import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuditoria } from '@/hooks/usePlataforma'
import { cn } from '@/lib/utils'
import { fechaHoraCorta, fechaCorta, horaCorta } from './fechas'
import { Encabezado, Vacio, AccionRegistrada, Cargando, Desplegable, Iniciales, ThOrden, type Orden } from './componentes'
import { boton, td, th } from './estilos'
import { exportarExcel } from './exportar'
import { ACCIONES_AUDITORIA, accionAuditoria } from './negocio'

/**
 * Todo lo que hicieron los superadmins: suspensiones, pagos, planes, notas, cada vez que
 * alguien entró a ver los datos de una vidriería y cada vez que se abrió el modo sudo. La
 * base lo registra sola (triggers) y nadie lo puede editar ni borrar desde la app.
 */
export function AuditoriaPage() {
  const { data: filas, isLoading } = useAuditoria(null, 1000)
  const [quien, setQuien] = useState('todos')
  const [accion, setAccion] = useState('todas')
  const [texto, setTexto] = useState('')
  const [orden, setOrden] = useState<Orden<'fecha'>>({ campo: 'fecha', dir: 'desc' })

  const personas = useMemo(() => [...new Set((filas ?? []).map((f) => f.actor_email).filter(Boolean))] as string[], [filas])

  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase()
    const lista = (filas ?? []).filter(
      (f) =>
        (quien === 'todos' || f.actor_email === quien) &&
        (accion === 'todas' || f.accion === accion) &&
        (!q || `${f.empresa_nombre ?? ''} ${f.detalle ?? ''}`.toLowerCase().includes(q))
    )
    return orden.dir === 'desc' ? lista : [...lista].reverse()
  }, [filas, quien, accion, texto, orden])

  const exportar = () =>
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
      visibles.map((f) => [
        fechaHoraCorta(f.created_at),
        f.actor_email,
        accionAuditoria(f.accion).nombre,
        f.empresa_nombre,
        f.detalle,
        f.ip,
      ])
    )

  return (
    <div className="space-y-6">
      <Encabezado
        titulo="Auditoría"
        descripcion="Cada acción del equipo queda registrada aquí automáticamente. Nadie la puede editar ni borrar."
      >
        <button type="button" className={boton('contorno')} onClick={exportar} disabled={visibles.length === 0}>
          Exportar a Excel
        </button>
      </Encabezado>

      <div className="flex flex-wrap gap-2">
        <Desplegable
          etiqueta="Quién"
          valor={quien}
          onCambio={setQuien}
          opciones={[{ valor: 'todos', etiqueta: 'Todo el equipo' }, ...personas.map((p) => ({ valor: p, etiqueta: p }))]}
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
          placeholder="Buscar" aria-label="Buscar por vidriería o detalle"
          maxLength={80}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="h-9 min-w-56 flex-1 rounded-lg px-3 text-sm sm:flex-none"
        />
        <span className="ml-auto self-center text-xs text-gris-400">{visibles.length} registros</span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : visibles.length === 0 ? (
          <Vacio>No hay registros con esos filtros.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-fixed text-sm">
              <colgroup>
                <col className="w-32" />
                <col />
                <col className="w-56" />
                <col className="w-28" />
              </colgroup>
              <thead className="border-b border-gris-200">
                <tr>
                  <ThOrden campo="fecha" orden={orden} onOrden={setOrden} primero="desc">
                    Fecha
                  </ThOrden>
                  <th className={th}>Qué pasó</th>
                  <th className={th}>Quién</th>
                  <th className={th}>IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {visibles.map((f) => (
                  <tr key={f.id} className="align-top">
                    <td className={cn(td, 'align-top tabular-nums')}>
                      <p className="text-gris-900">{fechaCorta(f.created_at)}</p>
                      <p className="text-xs text-gris-500">{horaCorta(f.created_at)}</p>
                    </td>
                    <td className={cn(td, 'align-top')}>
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
                    </td>
                    <td className={cn(td, 'align-top')}>
                      {f.actor_email ? (
                        <div className="flex min-w-0 items-center gap-2" title={f.actor_email}>
                          <Iniciales nombre={f.actor_email.split('@')[0].replace(/[._-]+/g, ' ').toUpperCase()} className="h-6 w-6 text-[10px]" />
                          <span className="truncate text-gris-700">{f.actor_email.split('@')[0]}</span>
                        </div>
                      ) : (
                        <span className="text-gris-400">—</span>
                      )}
                    </td>
                    <td className={cn(td, 'align-top whitespace-nowrap font-mono text-xs text-gris-500')}>{f.ip ?? '—'}</td>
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
