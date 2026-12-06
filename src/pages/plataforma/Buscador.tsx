import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useResumenEmpresas, useUsuariosTodos } from '@/hooks/usePlataforma'
import { cn, nombreCompleto } from '@/lib/utils'
import { Iniciales } from './componentes'

interface Resultado {
  clave: string
  tipo: 'Vidriería' | 'Usuario'
  titulo: string
  detalle: string
  ir: string
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Ctrl+K: salta a cualquier vidriería o al usuario de cualquier vidriería. */
export function Buscador({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { data: empresas } = useResumenEmpresas()
  const { data: usuarios } = useUsuariosTodos(abierto)
  const navigate = useNavigate()
  const [texto, setTexto] = useState('')
  const [elegido, setElegido] = useState(0)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!abierto) {
      setTexto('')
      setElegido(0)
    }
  }, [abierto])

  const resultados = useMemo<Resultado[]>(() => {
    const q = sinTildes(texto.trim())
    const todos: Resultado[] = [
      ...(empresas ?? []).map((e) => ({
        clave: 'e' + e.id,
        tipo: 'Vidriería' as const,
        titulo: e.nombre,
        detalle: e.activa ? `${e.usuarios_activos} usuarios` : 'Suspendida',
        ir: `/plataforma/vidrierias/${e.id}`,
      })),
      ...(usuarios ?? []).map((u) => ({
        clave: 'u' + u.id,
        tipo: 'Usuario' as const,
        titulo: nombreCompleto(u),
        detalle: `${u.email} · ${u.empresa_nombre}`,
        ir: `/plataforma/vidrierias/${u.empresa_id}`,
      })),
    ]
    if (!q) return todos.filter((r) => r.tipo === 'Vidriería').slice(0, 8)
    return todos.filter((r) => sinTildes(`${r.titulo} ${r.detalle}`).includes(q)).slice(0, 12)
  }, [texto, empresas, usuarios])

  const ir = (r: Resultado | undefined) => {
    if (!r) return
    navigate(r.ir)
    onCerrar()
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent
        className="top-[8%] w-[calc(100%-1.5rem)] max-w-none translate-y-0 gap-0 overflow-hidden p-0 sm:top-[12%] sm:max-w-2xl [&>button]:hidden"
        onOpenAutoFocus={(e) => {
          // El foco va al campo aunque otro menú se esté cerrando (si no, Enter no llega).
          e.preventDefault()
          requestAnimationFrame(() => campo.current?.focus())
        }}
      >
        <DialogTitle className="sr-only">Buscar</DialogTitle>
        <div className="flex items-center gap-3 border-b border-gris-200 px-4">
          <Search className="h-4 w-4 text-gris-400" />
          <input
            ref={campo}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              setElegido(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setElegido((i) => Math.min(i + 1, resultados.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setElegido((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter') {
                ir(resultados[elegido])
              }
            }}
            placeholder="Vidriería, usuario o correo"
            aria-label="Buscar vidriería o usuario"
            maxLength={80}
            className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gris-400"
          />
          <kbd className="hidden shrink-0 sm:inline-block rounded border border-gris-200 px-1.5 font-mono text-[11px] text-gris-400">Esc</kbd>
        </div>
        <ul className="max-h-[min(70dvh,36rem)] overflow-y-auto overflow-x-hidden py-2">
          {resultados.length === 0 && <li className="truncate px-6 py-8 text-center text-sm text-gris-400">Nada con «{texto.trim()}»</li>}
          {!texto && resultados.length > 0 && (
            <li className="px-4 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wider text-gris-400">Vidrierías</li>
          )}
          {resultados.map((r, i) => (
            <li key={r.clave}>
              <button
                type="button"
                onMouseEnter={() => setElegido(i)}
                onClick={() => ir(r)}
                className={cn('flex w-full items-center gap-3 px-4 py-2 text-left', i === elegido && 'bg-gris-100')}
              >
                {r.tipo === 'Vidriería' ? (
                  <Iniciales nombre={r.titulo} className="h-7 w-7 text-[10px]" />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gris-100 text-[11px] font-medium text-gris-600">
                    {r.titulo[0]?.toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gris-900">{r.titulo}</span>
                  <span className="block truncate text-xs text-gris-500">{r.detalle}</span>
                </span>
                <span className="text-[11px] text-gris-400">{r.tipo}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
