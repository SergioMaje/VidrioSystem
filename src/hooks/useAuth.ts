import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { Usuario } from '@/types/database'

/**
 * Por qué alguien con sesión no puede usar la app:
 * - `sin_vidrieria`: la cuenta existe en Auth pero nadie la vinculó a una vidriería.
 * - `cuenta_inactiva`: el admin de su vidriería la desactivó.
 * - `vidrieria_inactiva`: la plataforma desactivó la vidriería entera.
 */
export type AccesoBloqueado = 'sin_vidrieria' | 'cuenta_inactiva' | 'vidrieria_inactiva'

interface AuthContextType {
  user: User | null
  usuario: Usuario | null
  /** Baja apenas se sabe si hay sesión; el perfil puede llegar después. */
  loading: boolean
  /** Ya se cargó el perfil (o se supo que no hay) para la sesión actual. */
  perfilCargado: boolean
  accesoBloqueado: AccesoBloqueado | null
  /** Dueños del sistema (tabla plataforma_admins): ven todas las vidrierías en /plataforma. */
  esAdminPlataforma: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Cambia la contraseña de la sesión actual y quita la marca de contraseña temporal. */
  cambiarPassword: (password: string) => Promise<void>
  enviarRecuperacion: (email: string) => Promise<void>
}

export const AuthContext = createContext<AuthContextType | null>(null)

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}

interface Perfil {
  usuario: Usuario | null
  accesoBloqueado: AccesoBloqueado | null
  esAdminPlataforma: boolean
}

async function fetchPerfil(userId: string): Promise<Perfil> {
  const [{ data }, { data: esAdmin }] = await Promise.all([
    // `usuario_select_propio` deja leer la fila propia aunque la cuenta o la vidriería
    // estén inactivas. `empresas` en cambio solo se ve si la vidriería está activa.
    supabase.from('usuarios').select('*, empresa:empresas(activa)').eq('id', userId).maybeSingle(),
    supabase.rpc('es_admin_plataforma'),
  ])

  let accesoBloqueado: AccesoBloqueado | null = null
  let usuario: Usuario | null = null
  if (!data) {
    accesoBloqueado = 'sin_vidrieria'
  } else {
    const { empresa, ...fila } = data as Usuario & { empresa: { activa: boolean } | null }
    usuario = fila
    if (!fila.activo) accesoBloqueado = 'cuenta_inactiva'
    else if (!empresa?.activa) accesoBloqueado = 'vidrieria_inactiva'
  }
  return { usuario, accesoBloqueado, esAdminPlataforma: esAdmin === true }
}

const SIN_PERFIL: Perfil = { usuario: null, accesoBloqueado: null, esAdminPlataforma: false }

export function useAuthState() {
  const [user, setUser] = useState<User | null>(null)
  const [perfil, setPerfil] = useState<Perfil>(SIN_PERFIL)
  const [perfilDe, setPerfilDe] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()
  const ultimoUsuarioId = useRef<string | null | undefined>(undefined)

  const cargarPerfil = useCallback(async (userId: string) => {
    let nuevo: Perfil
    try {
      nuevo = await fetchPerfil(userId)
    } catch {
      nuevo = { ...SIN_PERFIL, accesoBloqueado: 'sin_vidrieria' }
    }
    // Si mientras tanto cambió la sesión, este resultado ya no aplica.
    if (ultimoUsuarioId.current !== userId) return
    setPerfil(nuevo)
    setPerfilDe(userId)
  }, [])

  useEffect(() => {
    // La cache de TanStack es por navegador, no por usuario: si en el mismo equipo sale
    // uno y entra otro de otra vidrieria, sin esto veria por unos minutos los clientes,
    // la caja y el logo del anterior hasta que cada query se refresque.
    const alCambiarUsuario = (id: string | null) => {
      if (ultimoUsuarioId.current !== undefined && ultimoUsuarioId.current !== id) {
        queryClient.clear()
      }
      ultimoUsuarioId.current = id
    }

    const aplicarSesion = (sessionUser: User | null) => {
      const id = sessionUser?.id ?? null
      const cambio = ultimoUsuarioId.current !== id
      alCambiarUsuario(id)
      setUser(sessionUser)
      if (!sessionUser) {
        setPerfil(SIN_PERFIL)
        setPerfilDe(null)
      } else if (cambio) {
        void cargarPerfil(sessionUser.id)
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      aplicarSesion(session?.user ?? null)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Sin await adentro: supabase-js recomienda no llamar a la API desde este callback.
      setTimeout(() => aplicarSesion(session?.user ?? null), 0)
    })

    return () => subscription.unsubscribe()
  }, [queryClient, cargarPerfil])

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(traducirError(error.message))
  }

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  const cambiarPassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw new Error(traducirError(error.message))
    const { error: errMarca } = await supabase.rpc('marcar_password_cambiada')
    if (errMarca) throw new Error('La contraseña se cambió, pero no se pudo registrar. Recarga la página.')
    setPerfil((p) => (p.usuario ? { ...p, usuario: { ...p.usuario, debe_cambiar_password: false } } : p))
  }

  const enviarRecuperacion = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/restablecer`,
    })
    if (error) throw new Error(traducirError(error.message))
  }

  return {
    user,
    usuario: perfil.usuario,
    loading,
    perfilCargado: user !== null && perfilDe === user.id,
    accesoBloqueado: perfil.accesoBloqueado,
    esAdminPlataforma: perfil.esAdminPlataforma,
    signIn,
    signOut,
    cambiarPassword,
    enviarRecuperacion,
  }
}

function traducirError(msg: string): string {
  if (msg.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos'
  if (msg.includes('Email not confirmed')) return 'Confirma tu correo electrónico'
  if (msg.includes('User is banned')) return 'Tu cuenta está desactivada. Habla con el administrador de tu vidriería.'
  if (msg.includes('should be different')) return 'La contraseña nueva debe ser distinta de la anterior'
  if (msg.includes('Password should be at least')) return 'La contraseña es muy corta'
  if (/rate limit|security purposes/i.test(msg)) return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.'
  if (msg.includes('Auth session missing')) return 'El enlace venció o ya se usó. Pide uno nuevo.'
  return 'Error de autenticación'
}
