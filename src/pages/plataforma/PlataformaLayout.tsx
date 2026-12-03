import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Building2, KeyRound, LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CambiarPasswordDialog } from '@/components/shared/CambiarPasswordDialog'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/plataforma', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: '/plataforma/vidrierias', label: 'Vidrierías', icon: Building2, end: false },
]

/**
 * Panel del superadmin: aparte de la app de las vidrierías, con su propio menú. Desde
 * «Vidrierías» se entra a ver cualquiera en solo lectura.
 */
export function PlataformaLayout() {
  const { user, usuario, vista, salirDeVista, signOut } = useAuth()
  const [cambiarOpen, setCambiarOpen] = useState(false)

  // Si llega al panel viendo una vidriería (menú, barra de direcciones), deja de verla.
  // Solo al montar: mientras el panel sigue abierto, «Ver sus datos» activa la vista
  // justo antes de navegar a /dashboard y no hay que deshacerla.
  const vistaAlEntrar = useRef(vista)
  const salir = useRef(salirDeVista)
  useEffect(() => {
    if (vistaAlEntrar.current) void salir.current()
  }, [])

  return (
    <div className="flex h-screen overflow-hidden bg-muted/30">
      <aside className="hidden w-60 shrink-0 flex-col bg-slate-900 text-slate-100 md:flex">
        <div className="px-5 py-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-amber-400" />
            <span className="text-lg font-bold">VidrioSystem</span>
          </div>
          <p className="mt-1 text-xs uppercase tracking-wider text-slate-400">Superadmin</p>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
          {/* Quien además es usuario de una vidriería puede volver a su app. */}
          {usuario && !vista && (
            <NavLink
              to="/dashboard"
              className="mt-4 flex items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              ← Mi vidriería
            </NavLink>
          )}
        </nav>

        <div className="border-t border-slate-800 px-4 py-3">
          <p className="truncate text-sm">{user?.email}</p>
          <div className="mt-2 flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:bg-slate-800 hover:text-white"
              onClick={() => setCambiarOpen(true)}
            >
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Contraseña
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:bg-slate-800 hover:text-white"
              onClick={signOut}
            >
              <LogOut className="mr-1.5 h-3.5 w-3.5" />
              Salir
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Menú compacto en pantallas chicas. */}
        <header className="flex items-center gap-2 bg-slate-900 px-4 py-3 text-white md:hidden">
          <ShieldCheck className="h-5 w-5 text-amber-400" />
          <span className="font-semibold">Superadmin</span>
          <nav className="ml-auto flex gap-1">
            {NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => cn('rounded px-2 py-1 text-sm', isActive ? 'bg-slate-700' : 'text-slate-300')}
              >
                {label}
              </NavLink>
            ))}
            <button type="button" onClick={signOut} className="rounded px-2 py-1 text-sm text-slate-300" aria-label="Salir">
              <LogOut className="h-4 w-4" />
            </button>
          </nav>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-8">
          <Outlet />
        </main>
      </div>

      <CambiarPasswordDialog open={cambiarOpen} onOpenChange={setCambiarOpen} />
    </div>
  )
}
