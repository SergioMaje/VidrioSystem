import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { KeyRound, Keyboard, LogOut, Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { CambiarPasswordDialog } from '@/components/shared/CambiarPasswordDialog'
import { SelectorApariencia } from '@/components/shared/SelectorApariencia'
import { useAuth } from '@/hooks/useAuth'
import { abrirAyudaAtajos } from '@/hooks/useAtajosGlobales'
import { ID_BARRA_VOLVER } from './BotonVolver'

const routeTitles: Record<string, string> = {
  '/dashboard': 'Inicio',
  '/inventario': 'Inventario',
  '/proveedores': 'Proveedores',
  '/productos': 'Productos',
  '/cotizaciones': 'Cotizaciones',
  '/clientes': 'Clientes',
  '/ordenes': 'Órdenes de trabajo',
  '/trabajadores': 'Trabajadores',
  '/reportes': 'Reportes',
  '/caja': 'Caja',
  '/cartera': 'Cartera',
  '/ventas': 'Ventas',
  '/configuracion': 'Configuración',
}

function getTitle(pathname: string): string {
  for (const [path, title] of Object.entries(routeTitles)) {
    if (pathname === path || pathname.startsWith(path + '/')) return title
  }
  return 'VidrioSystem'
}

export function Navbar({ onAbrirMenu }: { onAbrirMenu: () => void }) {
  const location = useLocation()
  const { user, usuario, signOut } = useAuth()
  const [cambiarOpen, setCambiarOpen] = useState(false)
  const title = getTitle(location.pathname)
  // La pestaña del navegador dice dónde estás: «Inventario · VidrioSystem».
  useEffect(() => {
    document.title = title === 'VidrioSystem' ? title : `${title} · VidrioSystem`
  }, [title])
  // El apellido es opcional: sin él, `apellido[0]` daría "undefined".
  const initials = usuario
    ? `${usuario.nombre.charAt(0)}${usuario.apellido?.charAt(0) ?? ''}`.toUpperCase()
    : (user?.email?.charAt(0).toUpperCase() ?? 'VS')

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-gris-900/[0.06] bg-superficie/55 px-4 backdrop-blur-xl lg:px-6">
      <div className="flex min-w-0 items-center gap-1">
        <Button variant="ghost" size="icon" className="-ml-2 shrink-0 lg:hidden" onClick={onAbrirMenu} aria-label="Abrir menú">
          <Menu className="h-5 w-5" />
        </Button>
        <span id={ID_BARRA_VOLVER} className="contents" />
        <h1 className="truncate text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      </div>
      <div className="flex items-center gap-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Menú de la cuenta">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-gradient-to-b from-gris-500 to-gris-700 text-xs font-medium text-white">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              {usuario && <p className="truncate text-sm font-medium">{usuario.nombre} {usuario.apellido}</p>}
              <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setCambiarOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4" />
              Cambiar contraseña
            </DropdownMenuItem>
            {/* En el celular no hay teclado; en tablet o computador sí. */}
            <DropdownMenuItem onSelect={abrirAyudaAtajos} className="hidden sm:flex">
              <Keyboard className="mr-2 h-4 w-4" />
              Atajos de teclado
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <SelectorApariencia />
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={signOut} className="text-apple-rojo-texto focus:text-apple-rojo-texto">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <CambiarPasswordDialog open={cambiarOpen} onOpenChange={setCambiarOpen} />
    </header>
  )
}
