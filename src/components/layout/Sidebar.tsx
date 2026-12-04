import { useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LogOut, X, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PiezaVidrio } from '@/components/ui/pieza-vidrio'
import { Marca } from '@/components/shared/FondoApple'
import { useIndicador } from '@/hooks/useIndicador'
import { Kbd } from '@/components/shared/Kbd'
import { teclasDeCombo, useAtajos } from '@/lib/atajos'
import { abrirAyudaAtajos } from '@/hooks/useAtajosGlobales'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { NAV_ITEMS, enSeccion } from './navegacion'

/**
 * «⌥ ↑↓ secciones» si los dos atajos de sección solo difieren en la flecha (lo normal);
 * si el usuario los cambió a otra cosa, se muestra el de «siguiente».
 */
function PistaSecciones() {
  const { seccionAnterior: a, seccionSiguiente: b } = useAtajos()
  const compacto = a.key === 'ArrowUp' && b.key === 'ArrowDown' && !!a.mod === !!b.mod && !!a.alt === !!b.alt && !!a.shift === !!b.shift
  const teclas = compacto ? [...teclasDeCombo(a).slice(0, -1), '↑↓'] : teclasDeCombo(b)
  return (
    <>
      {teclas.map((t, i) => <Kbd key={i}>{t}</Kbd>)}
      <span className="mr-2">{compacto ? 'secciones' : 'sección'}</span>
    </>
  )
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { usuario, signOut, esAdminPlataforma } = useAuth()
  const atajos = useAtajos()
  const location = useLocation()
  const navRef = useRef<HTMLElement>(null)
  const pos = useIndicador(navRef, '[data-activo="true"]')

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Marca className="[&>span:first-child]:h-8 [&>span:first-child]:w-8 [&>span:first-child]:rounded-[9px] [&_.block:first-child]:text-[15px]" />
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} className="lg:hidden" aria-label="Cerrar menú">
            <X className="h-5 w-5" />
          </Button>
        )}
      </div>

      {/* min-h-0 + overflow: si la pantalla es baja, la lista se desplaza y el pie sigue visible. */}
      <nav ref={navRef} className="relative min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        <PiezaVidrio pos={pos} />
        {(usuario ? NAV_ITEMS : [])
          .filter(({ soloAdmin }) => !soloAdmin || usuario?.rol === 'admin')
          .map((item) => {
            const { to, label, icon: Icon } = item
            return (
              <NavLink key={to} to={to} onClick={onClose}>
                {({ isActive }) => {
                  const activo = isActive || enSeccion(location.pathname, item)
                  return (
                    <span
                      data-activo={activo}
                      className={cn(
                        'relative z-10 flex items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-[14px] transition-colors duration-300',
                        activo ? 'font-medium text-gris-900' : 'text-gris-700 hover:bg-gris-900/[0.04]'
                      )}
                    >
                      <Icon className={cn('h-[17px] w-[17px] shrink-0 transition-colors duration-300', activo ? 'text-apple-azul' : 'text-gris-500')} strokeWidth={1.9} />
                      {label}
                    </span>
                  )
                }}
              </NavLink>
            )
          })}
        {/* Superadmin que además es usuario de una vidriería, o que la está viendo. */}
        {esAdminPlataforma && (
          <NavLink
            to="/plataforma"
            onClick={onClose}
            className="relative z-10 mt-3 flex items-center gap-2.5 rounded-[10px] border-t border-gris-900/[0.06] px-2.5 pb-[7px] pt-3 text-[14px] text-gris-700 transition-colors hover:text-gris-900"
          >
            <Building2 className="h-[17px] w-[17px] shrink-0 text-gris-500" strokeWidth={1.9} />
            Panel superadmin
          </NavLink>
        )}
      </nav>

      {/* Pista de los atajos; solo en escritorio, donde hay teclado. */}
      <p className="hidden items-center gap-1 px-5 pb-3 text-xs text-gris-500 lg:flex [@media(max-height:760px)]:!hidden">
        <PistaSecciones />
        <button
          type="button"
          onClick={abrirAyudaAtajos}
          className="inline-flex items-center gap-1 rounded transition-colors hover:text-gris-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title="Ver todos los atajos"
        >
          {teclasDeCombo(atajos.ayuda).map((t, i) => <Kbd key={i}>{t}</Kbd>)}
          <span>atajos</span>
        </button>
      </p>

      <div className="flex items-center justify-between gap-2 border-t border-gris-900/[0.06] px-4 py-3">
        {usuario && (
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-gris-500 to-gris-700 text-xs font-medium text-white">
              {`${usuario.nombre.charAt(0)}${usuario.apellido?.charAt(0) ?? ''}`.toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{usuario.nombre} {usuario.apellido}</p>
              <p className="text-xs capitalize text-gris-500">{usuario.rol}</p>
            </div>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 text-gris-500"
          onClick={signOut}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

/**
 * Menú lateral. En el celular se abre desde el botón de la barra superior (Navbar), que
 * va dentro de la barra y no flotando sobre la página.
 */
export function Sidebar({ mobileOpen, setMobileOpen }: { mobileOpen: boolean; setMobileOpen: (abierto: boolean) => void }) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-60 shrink-0 border-r border-gris-900/[0.06] bg-superficie/70 backdrop-blur-2xl transition-transform duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] lg:static lg:translate-x-0 lg:bg-superficie/55',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <SidebarContent onClose={() => setMobileOpen(false)} />
      </aside>
    </>
  )
}
