import { useEffect, useRef, useState, type RefObject } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChevronsUpDown, CreditCard, KeyRound, Layers, LayoutGrid, LogOut, Menu as MenuIcono, ScrollText, Search, Shield, ShieldCheck, Store, Users, X } from 'lucide-react'
import { SelectorApariencia } from '@/components/shared/SelectorApariencia'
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
import { PageLoader } from '@/components/shared/LoadingSpinner'
import { cn } from '@/lib/utils'
import { horaCorta } from './fechas'
import { Buscador } from './Buscador'
import { SudoProvider } from './sudo'
import { useSudo } from './useSudo'
import { PiezaVidrio } from './componentes'
import { useTomarSesionPanel, useVigilarSesionPanel } from './sesionUnica'
import { useIndicador } from './indicador'

const SECCIONES = [
  {
    titulo: 'Negocio',
    items: [
      { to: '/plataforma', label: 'Resumen', end: true, icono: LayoutGrid },
      { to: '/plataforma/vidrierias', label: 'Vidrierías', icono: Store },
      { to: '/plataforma/cobros', label: 'Cobros', icono: CreditCard },
      { to: '/plataforma/usuarios', label: 'Usuarios', icono: Users },
    ],
  },
  {
    titulo: 'Control',
    items: [
      { to: '/plataforma/auditoria', label: 'Auditoría', icono: ScrollText },
      { to: '/plataforma/seguridad', label: 'Seguridad', icono: ShieldCheck },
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
  const { user, vista, salirDeVista } = useAuth()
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
  const { pathname } = useLocation()
  const contenido = useRef<HTMLElement>(null)
  // Una sola sesión del panel a la vez: la toma al abrir y vigila que siga siendo suya.
  const sesionLista = useTomarSesionPanel()
  useVigilarSesionPanel(sesionLista ? (user?.id ?? null) : null, true)
  const [menuAbierto, setMenuAbierto] = useState(false)
  // Al cambiar de página (también desde el buscador) el menú del celular se cierra.
  useEffect(() => setMenuAbierto(false), [pathname])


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
      <div className="relative flex h-[100dvh] overflow-hidden bg-gris-100 text-gris-900">
        {/* Luz de fondo suave para que se note el vidrio de menús y tarjetas. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(55rem_38rem_at_95%_-8%,rgba(0,113,227,0.13),transparent_70%),radial-gradient(45rem_32rem_at_-5%_105%,rgba(175,82,222,0.10),transparent_70%),radial-gradient(35rem_25rem_at_45%_55%,rgba(52,199,89,0.05),transparent_70%)]"
        />
        <Menu abierto={menuAbierto} onCerrar={() => setMenuAbierto(false)} />
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <BarraSuperior onBuscar={() => setBuscando(true)} onMenu={() => setMenuAbierto(true)} contenido={contenido} />
          <main ref={contenido} className="flex-1 overflow-y-auto">
            <div key={pathname} className="panel-apple-pagina mx-auto max-w-6xl px-4 py-8 lg:px-10">
              {sesionLista ? <Outlet /> : <PageLoader />}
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

/** Menú lateral. En el celular se desliza desde la izquierda con el botón ☰ de la barra. */
function Menu({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { user, usuario, vista, signOut } = useAuth()
  const [cambiarOpen, setCambiarOpen] = useState(false)
  const navRef = useRef<HTMLElement>(null)
  const pos = useIndicador(navRef, '[aria-current="page"]')
  const navigate = useNavigate()
  const meta = (user?.user_metadata ?? {}) as { nombre?: string; apellido?: string }
  const nombre = [meta.nombre, meta.apellido].filter(Boolean).join(' ') || user?.email?.split('@')[0] || 'Cuenta'
  const iniciales = nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <>
    {abierto && <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-sm md:hidden" onClick={onCerrar} aria-hidden />}
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-gris-900/[0.06] bg-superficie/80 backdrop-blur-2xl transition-transform duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)]',
        'md:relative md:z-auto md:w-60 md:translate-x-0 md:bg-superficie/55',
        abierto ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      <div className="flex h-16 items-center gap-2.5 px-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#2f8cff] to-[#5e5ce6] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_6px_-1px_rgba(0,113,227,0.5)]">
          <Layers className="h-4 w-4" strokeWidth={2.25} />
        </span>
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-[-0.01em]">VidrioSystem</span>
          <span className="block text-[11px] text-gris-500">Administración</span>
        </span>
        <button type="button" onClick={onCerrar} className="ml-auto rounded-full p-1.5 text-gris-500 hover:bg-gris-900/[0.05] md:hidden" aria-label="Cerrar menú">
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav ref={navRef} className="relative flex-1 space-y-5 overflow-y-auto px-3 py-3">
        <PiezaVidrio pos={pos} />
        {SECCIONES.map((s) => (
          <div key={s.titulo}>
            <p className="px-2.5 pb-1 text-[11px] font-semibold text-gris-400">{s.titulo}</p>
            {s.items.map(({ to, label, end, icono: Icono }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onCerrar}
                className={({ isActive }) =>
                  cn(
                    'relative z-10 flex items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-[14px] transition-colors duration-300',
                    isActive ? 'font-medium text-gris-900' : 'text-gris-700 hover:bg-gris-900/[0.04]'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icono className={cn('h-[17px] w-[17px] transition-colors duration-300', isActive ? 'text-apple-azul' : 'text-gris-500')} strokeWidth={1.9} />
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
        {/* Quien además es usuario de una vidriería puede volver a su app. */}
        {usuario && !vista && (
          <NavLink to="/dashboard" className="relative z-10 block px-2.5 text-sm text-gris-500 hover:text-gris-900">
            ← Mi vidriería
          </NavLink>
        )}
      </nav>

      <div className="border-t border-gris-900/[0.06] p-3">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-gris-900/[0.05] focus-visible:ring-2 focus-visible:ring-gris-300 data-[state=open]:bg-gris-100">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-gris-500 to-gris-700 text-xs font-medium text-white">
              {iniciales}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{nombre}</span>
              <span className="block truncate text-xs text-gris-500">Superadmin</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-gris-400" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="text-xs text-gris-500">Equipo VidrioSystem</p>
              <p className="truncate text-sm">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate('/plataforma/seguridad')}>
              <ShieldCheck className="mr-2 h-4 w-4 text-gris-500" />
              Seguridad
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCambiarOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4 text-gris-500" />
              Cambiar contraseña
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <SelectorApariencia />
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()} className="text-apple-rojo-texto focus:text-apple-rojo-texto">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <CambiarPasswordDialog open={cambiarOpen} onOpenChange={setCambiarOpen} claseBoton="rounded-full bg-apple-azul hover:bg-apple-azul-oscuro" />
    </aside>
    </>
  )
}

/**
 * Como la barra de las apps de Apple: sin línea mientras está arriba; al bajar aparece la
 * línea fina y el título de la página, pequeño y centrado, cuando el título grande se esconde.
 */
function useBarraAlBajar(contenido: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const [estado, setEstado] = useState<{ linea: boolean; titulo: string | null }>({ linea: false, titulo: null })
  useEffect(() => {
    const caja = contenido.current
    if (!caja) return
    const medir = () => {
      const h1 = caja.querySelector('h1')
      const arriba = caja.getBoundingClientRect().top
      const escondido = !!h1 && h1.getBoundingClientRect().bottom < arriba + 4
      // Sin lo decorativo (iniciales, íconos): «VEVidrieria» salía con las letras del avatar.
      const texto = () => {
        const copia = h1!.cloneNode(true) as HTMLElement
        copia.querySelectorAll('[aria-hidden="true"], [aria-hidden=""]').forEach((n) => n.remove())
        return copia.textContent?.trim() || null
      }
      const titulo = escondido ? texto() : null
      setEstado((e) => (e.linea === caja.scrollTop > 2 && e.titulo === titulo ? e : { linea: caja.scrollTop > 2, titulo }))
    }
    medir()
    caja.addEventListener('scroll', medir, { passive: true })
    return () => caja.removeEventListener('scroll', medir)
  }, [contenido, pathname])
  return estado
}

// El atajo funciona con Ctrl+K (Windows) y ⌘K (Mac); esto solo decide qué mostrar en la ayuda.
const esMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function BarraSuperior({ onBuscar, onMenu, contenido }: { onBuscar: () => void; onMenu: () => void; contenido: RefObject<HTMLElement | null> }) {
  const { sudoHasta } = useSudo()
  const navigate = useNavigate()
  const { linea, titulo } = useBarraAlBajar(contenido)
  return (
    <div
      className={cn(
        'relative z-20 flex h-14 shrink-0 items-center gap-3 border-b px-4 backdrop-blur-xl transition-[background-color,border-color] duration-300 lg:px-6',
        linea ? 'border-gris-900/[0.08] bg-superficie/60' : 'border-transparent bg-transparent'
      )}
    >
      <button type="button" onClick={onMenu} className="-ml-1.5 shrink-0 rounded-full p-1.5 text-gris-700 hover:bg-gris-900/[0.05] md:hidden" aria-label="Abrir menú">
        <MenuIcono className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={onBuscar}
        title={`Buscar (${esMac ? '⌘K' : 'Ctrl K'})`}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg bg-gris-900/[0.05] px-3 text-sm text-gris-600 transition-colors hover:bg-gris-900/[0.08] sm:max-w-xs xl:max-w-sm"
      >
        <Search className="h-4 w-4 shrink-0 text-gris-500" />
        <span className="flex-1 truncate text-left">Buscar<span className="hidden sm:inline"> vidriería o usuario</span>…</span>
      </button>

      {/* Título pequeño de la página: aparece cuando el grande se esconde al bajar. */}
      <p
        aria-hidden={!titulo}
        className={cn(
          'pointer-events-none absolute left-1/2 hidden max-w-[30%] -translate-x-1/2 truncate text-[15px] font-semibold text-gris-900 transition-all duration-300 lg:block',
          titulo ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
        )}
      >
        {titulo}
      </p>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/plataforma/seguridad')}
          aria-label={sudoHasta ? 'Verificado' : 'Sin verificar'}
          className={cn(
            'flex items-center gap-1.5 rounded-full bg-gradient-to-b from-superficie/90 to-superficie/60 py-1.5 pl-2.5 pr-3 text-xs backdrop-blur-md transition-shadow',
            'shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,1),0_0_0_0.5px_rgba(0,0,0,0.1),0_3px_10px_-2px_rgba(0,0,0,0.14)]'
          )}
          title={
            sudoHasta
              ? 'Confirmaste tu código hace poco: las acciones delicadas no lo piden otra vez hasta esa hora (salvo suspender y reactivar).'
              : 'La próxima acción delicada te pedirá el código del celular.'
          }
        >
          {sudoHasta ? (
            <ShieldCheck className="h-4 w-4 text-apple-verde" strokeWidth={2.2} />
          ) : (
            <Shield className="h-4 w-4 text-gris-400" strokeWidth={2.2} />
          )}
          {/* En el celular basta el escudo (verde = verificado). */}
          <span className={cn('hidden font-medium sm:inline', sudoHasta ? 'text-gris-800' : 'text-gris-500')}>
            {sudoHasta ? 'Verificado' : 'Sin verificar'}
          </span>
          {sudoHasta && <span className="hidden text-gris-500 sm:inline">hasta {horaCorta(sudoHasta.toISOString())}</span>}
        </button>
      </div>
    </div>
  )
}
