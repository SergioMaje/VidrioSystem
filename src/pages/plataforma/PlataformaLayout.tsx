import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ChevronsUpDown, KeyRound, LogOut, Search, ShieldCheck } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { CambiarPasswordDialog } from '@/components/shared/CambiarPasswordDialog'
import { useAuth } from '@/hooks/useAuth'
import { cn, formatHora } from '@/lib/utils'
import { Buscador } from './Buscador'
import { SudoProvider } from './sudo'
import { useSudo } from './useSudo'

const SECCIONES = [
  {
    titulo: 'Negocio',
    items: [
      { to: '/plataforma', label: 'Resumen', end: true },
      { to: '/plataforma/vidrierias', label: 'Vidrierías' },
      { to: '/plataforma/cobros', label: 'Cobros' },
      { to: '/plataforma/usuarios', label: 'Usuarios' },
    ],
  },
  {
    titulo: 'Control',
    items: [
      { to: '/plataforma/auditoria', label: 'Auditoría' },
      { to: '/plataforma/seguridad', label: 'Seguridad' },
    ],
  },
]

/** Sin tocar el teclado ni el mouse durante este tiempo, se cierra la sesión. */
const MINUTOS_INACTIVIDAD = 30

/**
 * Panel del superadmin: aparte de la app de las vidrierías. Para llegar aquí ya pasó por
 * el 2FA (DosPasosPage); las acciones delicadas piden además el código otra vez.
 */
export function PlataformaLayout() {
  const { vista, salirDeVista } = useAuth()
  const [buscando, setBuscando] = useState(false)

  // Si llega al panel viendo una vidriería (menú, barra de direcciones), deja de verla.
  // Solo al montar: mientras el panel sigue abierto, «Ver sus datos» activa la vista
  // justo antes de navegar a /dashboard y no hay que deshacerla.
  const vistaAlEntrar = useRef(vista)
  const salir = useRef(salirDeVista)
  useEffect(() => {
    if (vistaAlEntrar.current) void salir.current()
  }, [])

  useCierrePorInactividad()

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setBuscando(true)
      }
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])

  return (
    <SudoProvider>
      <div className="flex h-screen overflow-hidden bg-stone-50 text-stone-900">
        <Menu />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <BarraSuperior onBuscar={() => setBuscando(true)} />
          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-6xl px-4 py-8 lg:px-10">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      <Buscador abierto={buscando} onCerrar={() => setBuscando(false)} />
    </SudoProvider>
  )
}

function useCierrePorInactividad() {
  const { signOut } = useAuth()
  const ultima = useRef(Date.now())
  useEffect(() => {
    const marcar = () => (ultima.current = Date.now())
    const eventos = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'] as const
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true }))
    const revisar = setInterval(() => {
      if (Date.now() - ultima.current > MINUTOS_INACTIVIDAD * 60_000) {
        clearInterval(revisar)
        sessionStorage.setItem('cierre-inactividad', '1')
        void signOut()
      }
    }, 30_000)
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, marcar))
      clearInterval(revisar)
    }
  }, [signOut])
}

function Menu() {
  const { user, usuario, vista, signOut } = useAuth()
  const [cambiarOpen, setCambiarOpen] = useState(false)
  const navigate = useNavigate()
  const meta = (user?.user_metadata ?? {}) as { nombre?: string; apellido?: string }
  const nombre = [meta.nombre, meta.apellido].filter(Boolean).join(' ') || user?.email?.split('@')[0] || 'Cuenta'
  const iniciales = nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <aside className="hidden w-56 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
      <div className="flex h-14 items-center border-b border-stone-200 px-5">
        <p className="text-sm font-semibold tracking-tight">
          VidrioSystem <span className="font-normal text-stone-400">/ admin</span>
        </p>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {SECCIONES.map((s) => (
          <div key={s.titulo}>
            <p className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-stone-400">{s.titulo}</p>
            {s.items.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center rounded-md px-2 py-1.5 text-sm transition-colors',
                    isActive
                      ? 'bg-stone-100 font-medium text-stone-900 before:absolute before:-left-3 before:top-1.5 before:h-5 before:w-0.5 before:rounded-full before:bg-stone-900'
                      : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </div>
        ))}
        {/* Quien además es usuario de una vidriería puede volver a su app. */}
        {usuario && !vista && (
          <NavLink to="/dashboard" className="block px-2 text-sm text-stone-500 hover:text-stone-900">
            ← Mi vidriería
          </NavLink>
        )}
      </nav>

      <div className="border-t border-stone-200 p-3">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-stone-300 data-[state=open]:bg-stone-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stone-900 text-xs font-medium text-white">
              {iniciales}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{nombre}</span>
              <span className="block truncate text-xs text-stone-500">{user?.email}</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-stone-400" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="text-xs text-stone-500">Equipo VidrioSystem</p>
              <p className="truncate text-sm">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate('/plataforma/seguridad')}>
              <ShieldCheck className="mr-2 h-4 w-4 text-stone-500" />
              Seguridad
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCambiarOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4 text-stone-500" />
              Cambiar contraseña
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()} className="text-red-700 focus:text-red-700">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <CambiarPasswordDialog open={cambiarOpen} onOpenChange={setCambiarOpen} claseBoton="bg-stone-900 hover:bg-stone-800" />
    </aside>
  )
}

function BarraSuperior({ onBuscar }: { onBuscar: () => void }) {
  const { sudoHasta } = useSudo()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  return (
    <div className="flex h-14 shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-4 lg:px-6">
      <p className="text-sm font-semibold md:hidden">VidrioSystem</p>
      <button
        type="button"
        onClick={onBuscar}
        className="flex h-9 w-full max-w-sm items-center gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 text-sm text-stone-400 hover:border-stone-300"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left">Buscar vidriería o usuario…</span>
        <kbd className="hidden rounded border border-stone-200 bg-white px-1.5 font-mono text-[11px] text-stone-500 sm:inline">
          Ctrl K
        </kbd>
      </button>

      <div className="ml-auto flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/plataforma/seguridad')}
          className={cn(
            'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs',
            sudoHasta ? 'bg-amber-50 text-amber-900' : 'text-stone-500 hover:bg-stone-50'
          )}
          title="Confirmaste tu código hace poco: las acciones delicadas no lo piden otra vez hasta esa hora (salvo suspender y reactivar)."
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', sudoHasta ? 'bg-amber-500' : 'bg-stone-300')} />
          {sudoHasta ? `Verificado hasta las ${formatHora(sudoHasta.toISOString())}` : 'Sin verificar'}
        </button>
        <button type="button" onClick={signOut} className="text-xs text-stone-500 hover:text-stone-900 md:hidden">
          Salir
        </button>
      </div>
    </div>
  )
}
