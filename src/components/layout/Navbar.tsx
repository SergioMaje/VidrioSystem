import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Bell, KeyRound, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { NuevaPasswordForm } from '@/pages/auth/NuevaPasswordForm'

const routeTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/inventario': 'Inventario',
  '/proveedores': 'Proveedores',
  '/productos': 'Configurador de Productos',
  '/cotizaciones': 'Cotizaciones',
  '/clientes': 'Clientes',
  '/ordenes': 'Órdenes de Trabajo',
  '/trabajadores': 'Trabajadores',
  '/reportes': 'Reportes',
  '/plataforma': 'Plataforma',
}

function getTitle(pathname: string): string {
  for (const [path, title] of Object.entries(routeTitles)) {
    if (pathname === path || pathname.startsWith(path + '/')) return title
  }
  return 'VidrioSystem'
}

export function Navbar() {
  const location = useLocation()
  const { user, usuario, signOut } = useAuth()
  const { toast } = useToast()
  const [cambiarOpen, setCambiarOpen] = useState(false)
  const title = getTitle(location.pathname)
  // El apellido es opcional: sin él, `apellido[0]` daría "undefined".
  const initials = usuario
    ? `${usuario.nombre.charAt(0)}${usuario.apellido?.charAt(0) ?? ''}`.toUpperCase()
    : (user?.email?.charAt(0).toUpperCase() ?? 'VS')

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:px-6">
      <div className="pl-10 lg:pl-0">
        <h1 className="text-lg font-semibold">{title}</h1>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-5 w-5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Menú de la cuenta">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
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
            <DropdownMenuItem onSelect={signOut}>
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={cambiarOpen} onOpenChange={setCambiarOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cambiar contraseña</DialogTitle>
            <DialogDescription>Elige una contraseña nueva para tu cuenta.</DialogDescription>
          </DialogHeader>
          {cambiarOpen && (
            <NuevaPasswordForm
              onListo={() => {
                setCambiarOpen(false)
                toast({ title: 'Contraseña actualizada', variant: 'success' })
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </header>
  )
}
