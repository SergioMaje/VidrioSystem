import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { useAuditoria } from '@/hooks/usePlataforma'
import { cn, formatFechaHora } from '@/lib/utils'
import { Encabezado, Etiqueta, Vacio } from './componentes'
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

  const personas = useMemo(() => [...new Set((filas ?? []).map((f) => f.actor_email).filter(Boolean))] as string[], [filas])

  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase()
    return (filas ?? []).filter(
      (f) =>
        (quien === 'todos' || f.actor_email === quien) &&
        (accion === 'todas' || f.accion === accion) &&
        (!q || `${f.empresa_nombre ?? ''} ${f.detalle ?? ''}`.toLowerCase().includes(q))
    )
  }, [filas, quien, accion, texto])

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
        formatFechaHora(f.created_at),
        f.actor_email,
        accionAuditoria(f.accion).nombre,
        f.empresa_nombre,
        f.detalle,
        f.ip,
      ])
    )

  const select = 'h-9 rounded-md border border-stone-200 bg-white px-2 text-sm text-stone-700'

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
        <select value={quien} onChange={(e) => setQuien(e.target.value)} aria-label="Quién" className={select}>
          <option value="todos">Todo el equipo</option>
          {personas.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select value={accion} onChange={(e) => setAccion(e.target.value)} aria-label="Acción" className={select}>
          <option value="todas">Todas las acciones</option>
          {Object.entries(ACCIONES_AUDITORIA).map(([valor, a]) => (
            <option key={valor} value={valor}>
              {a.nombre}
            </option>
          ))}
        </select>
        <input
          placeholder="Vidriería o detalle"
          maxLength={80}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="h-9 min-w-56 flex-1 rounded-md border border-stone-200 bg-white px-3 text-sm outline-none focus:border-stone-400 sm:flex-none"
        />
        <span className="ml-auto self-center text-xs text-stone-400">{visibles.length} registros</span>
      </div>

      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
        {isLoading ? (
          <LoadingSpinner className="py-16" />
        ) : visibles.length === 0 ? (
          <Vacio>No hay registros con esos filtros.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200">
                <tr>
                  <th className={th}>Fecha</th>
                  <th className={th}>Quién</th>
                  <th className={th}>Acción</th>
                  <th className={th}>Vidriería</th>
                  <th className={th}>Detalle</th>
                  <th className={th}>IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visibles.map((f) => {
                  const a = accionAuditoria(f.accion)
                  return (
                    <tr key={f.id} className="align-top">
                      <td className={cn(td, 'whitespace-nowrap text-xs tabular-nums text-stone-500')}>{formatFechaHora(f.created_at)}</td>
                      <td className={cn(td, 'whitespace-nowrap')}>{f.actor_email ?? '—'}</td>
                      <td className={td}>
                        <Etiqueta tono={a.tono}>{a.nombre}</Etiqueta>
                      </td>
                      <td className={td}>
                        {f.empresa_id ? (
                          <Link to={`/plataforma/vidrierias/${f.empresa_id}`} className="hover:underline">
                            {f.empresa_nombre}
                          </Link>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </td>
                      <td className={cn(td, 'max-w-md whitespace-pre-line text-stone-600')}>{f.detalle}</td>
                      <td className={cn(td, 'font-mono text-xs text-stone-500')}>{f.ip ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
