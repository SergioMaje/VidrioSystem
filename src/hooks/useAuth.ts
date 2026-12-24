import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, setModoSoloLectura } from '@/lib/supabase'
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
  /**
   * Vidriería que el superadmin está viendo («ver como»), en solo lectura. Mientras
   * dure, `usuario` es un admin sintético de esa vidriería y la base rechaza escrituras.
   */
  vista: EmpresaVista | null
  /**
   * Nivel de la sesión: `aal1` = solo contraseña, `aal2` = también el código de la app de
   * 2FA. El panel superadmin y «ver como» exigen aal2 (lo revisa la base).
   */
  aal: NivelSesion
  verVidrieria: (empresaId: string) => Promise<void>
  salirDeVista: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Cambia la contraseña de la sesión actual y quita la marca de contraseña temporal. */
  cambiarPassword: (password: string, actual?: string, codigo?: string) => Promise<void>
  /** Envía al correo el código de 6 dígitos para cambiar la contraseña. */
  enviarCodigoPassword: () => Promise<void>
  /** Comprueba el código en la base (máx. 5 intentos, vale 15 min). */
  verificarCodigoPassword: (codigo: string) => Promise<void>
  enviarRecuperacion: (email: string) => Promise<void>
}

export const AuthContext = createContext<AuthContextType | null>(null)

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}

export type NivelSesion = 'aal1' | 'aal2' | null

/** Lee `aal` del JWT de la sesión (lo firma Supabase Auth; aquí solo se muestra). */
function nivelDe(session: Session | null): NivelSesion {
  if (!session) return null
  try {
    const base64 = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const aal = (JSON.parse(atob(base64)) as { aal?: string }).aal
    return aal === 'aal2' ? 'aal2' : 'aal1'
  } catch {
    return 'aal1'
  }
}

export interface EmpresaVista {
  id: string
  nombre: string
  activa: boolean
}

interface Perfil {
  usuario: Usuario | null
  accesoBloqueado: AccesoBloqueado | null
  esAdminPlataforma: boolean
  vista: EmpresaVista | null
}

async function fetchPerfil(sessionUser: User): Promise<Perfil> {
  const userId = sessionUser.id
  const [{ data }, { data: esAdmin }, { data: vistas }] = await Promise.all([
    // `usuario_select_propio` deja leer la fila propia aunque la cuenta o la vidriería
    // estén inactivas. `empresas` en cambio solo se ve si la vidriería está activa.
    supabase.from('usuarios').select('*, empresa:empresas(activa)').eq('id', userId).maybeSingle(),
    supabase.rpc('es_admin_plataforma'),
    supabase.rpc('plataforma_empresa_vista'),
  ])

  const vista = ((vistas as EmpresaVista[] | null) ?? [])[0] ?? null
  if (esAdmin === true && vista) {
    // Admin sintético de la vidriería vista: las pantallas lo tratan como su admin y la
    // base solo le deja leer (ver la migración plataforma_ver_como).
    const propio = data as (Usuario & { empresa?: unknown }) | null
    const meta = (sessionUser.user_metadata ?? {}) as { nombre?: string; apellido?: string }
    return {
      usuario: {
        id: userId,
        nombre: meta.nombre?.trim() || propio?.nombre || 'Superadmin',
        apellido: meta.nombre?.trim() ? (meta.apellido ?? '') : (propio?.apellido ?? ''),
        email: sessionUser.email ?? '',
        rol: 'admin',
        activo: true,
        empresa_id: vista.id,
        debe_cambiar_password: false,
        created_at: '',
        updated_at: '',
      },
      accesoBloqueado: null,
      esAdminPlataforma: true,
      vista,
    }
  }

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
  return { usuario, accesoBloqueado, esAdminPlataforma: esAdmin === true, vista: null }
}

const SIN_PERFIL: Perfil = { usuario: null, accesoBloqueado: null, esAdminPlataforma: false, vista: null }

export function useAuthState() {
  const [user, setUser] = useState<User | null>(null)
  const [perfil, setPerfil] = useState<Perfil>(SIN_PERFIL)
  const [perfilDe, setPerfilDe] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [aal, setAal] = useState<NivelSesion>(null)
  const queryClient = useQueryClient()
  const ultimoUsuarioId = useRef<string | null | undefined>(undefined)

  const cargarPerfil = useCallback(async (sessionUser: User) => {
    const userId = sessionUser.id
    let nuevo: Perfil
    try {
      nuevo = await fetchPerfil(sessionUser)
    } catch {
      nuevo = { ...SIN_PERFIL, accesoBloqueado: 'sin_vidrieria' }
    }
    // Si mientras tanto cambió la sesión, este resultado ya no aplica.
    if (ultimoUsuarioId.current !== userId) return
    // Antes de pintar: las queries de las pantallas salen apenas cambia el perfil.
    setModoSoloLectura(nuevo.vista !== null)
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

    const aplicarSesion = (session: Session | null) => {
      const sessionUser = session?.user ?? null
      // Cambia al verificar el código de 2FA, sin cambiar de usuario.
      setAal(nivelDe(session))
      const id = sessionUser?.id ?? null
      const cambio = ultimoUsuarioId.current !== id
      alCambiarUsuario(id)
      setUser(sessionUser)
      if (!sessionUser) {
        setModoSoloLectura(false)
        setPerfil(SIN_PERFIL)
        setPerfilDe(null)
      } else if (cambio) {
        void cargarPerfil(sessionUser)
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      aplicarSesion(session)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Sin await adentro: supabase-js recomienda no llamar a la API desde este callback.
      setTimeout(() => aplicarSesion(session), 0)
    })

    return () => subscription.unsubscribe()
  }, [queryClient, cargarPerfil])

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(traducirError(error.message))
    // Queda en la auditoría de su vidriería (sin IP). Si falla, igual entra.
    void supabase.rpc('auditoria_registrar_entrada').then(({ error: e }) => {
      if (e) console.warn('No se registró la entrada en la auditoría', e.message)
    })
  }

  const signOut = async () => {
    // Que el próximo ingreso del superadmin arranque en su panel, no dentro de una vidriería.
    if (perfil.vista) await supabase.rpc('plataforma_ver_empresa', { p_empresa_id: null })
    // Y que el modo sudo no sobreviva a la sesión.
    if (perfil.esAdminPlataforma) await supabase.rpc('plataforma_terminar_sudo')
    await supabase.auth.signOut()
  }

  const cambiarVista = async (empresaId: string | null) => {
    const { error } = await supabase.rpc('plataforma_ver_empresa', { p_empresa_id: empresaId })
    if (error) throw new Error(error.message)
    if (!user) return
    // Lo que estaba en cache era de otra vidriería (o del panel).
    queryClient.clear()
    await cargarPerfil(user)
  }

  const verVidrieria = (empresaId: string) => cambiarVista(empresaId)
  const salirDeVista = () => cambiarVista(null)

  const enviarCodigoPassword = async () => {
    const { error } = await supabase.auth.reauthenticate()
    if (error) throw new Error(traducirError(error.message, error.code))
  }

  const verificarCodigoPassword = async (codigo: string) => {
    const { data, error } = await supabase.rpc('verificar_codigo_password', { p_codigo: codigo })
    if (error) throw new Error('No se pudo comprobar el código. Intenta de nuevo.')
    if (data === 'ok') return
    throw new Error(
      data === 'vencido'
        ? 'El código venció. Pide uno nuevo.'
        : data === 'bloqueado'
          ? 'Demasiados intentos con este código. Pide uno nuevo.'
          : 'El código no es correcto. Revisa el último correo que te enviamos.'
    )
  }

  const cambiarPassword = async (password: string, actual?: string, codigo?: string) => {
    // Auth exige la actual (config.toml: require_current_password), salvo con el enlace
    // de recuperación, que ya prueba que es la dueña del correo. El código del correo va
    // como nonce: Auth lo valida si la sesión tiene más de 24 h (secure_password_change).
    const { error } = await supabase.auth.updateUser({
      password,
      ...(actual ? { current_password: actual } : {}),
      ...(codigo ? { nonce: codigo } : {}),
    })
    if (error) throw new Error(traducirError(error.message, error.code))
    // Quien tenga la contraseña vieja y una sesión abierta en otro equipo queda fuera.
    await supabase.auth.signOut({ scope: 'others' })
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
    vista: perfil.vista,
    aal,
    verVidrieria,
    salirDeVista,
    signIn,
    signOut,
    cambiarPassword,
    enviarCodigoPassword,
    verificarCodigoPassword,
    enviarRecuperacion,
  }
}

function traducirError(msg: string, codigo?: string): string {
  if (codigo === 'reauthentication_not_valid') return 'El código del correo venció o no es correcto. Pide uno nuevo.'
  if (codigo === 'reauthentication_needed') return 'Falta el código que te enviamos al correo'
  const espera = msg.match(/only request this after (\d+) seconds/)
  if (espera) return `Espera ${espera[1]} segundos antes de pedir otro código`
  if (codigo === 'over_email_send_rate_limit') return 'Ya te enviamos varios correos. Espera unos minutos y vuelve a intentar.'
  if (codigo === 'current_password_invalid') return 'La contraseña actual no es correcta'
  if (codigo === 'current_password_required') return 'Escribe tu contraseña actual'
  if (codigo === 'weak_password') return 'La contraseña nueva es muy débil: usa al menos 8 caracteres con letras y números'
  if (codigo === 'insufficient_aal') return 'Vuelve a entrar con tu código de verificación para cambiar la contraseña'
  if (msg.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos'
  if (msg.includes('Email not confirmed')) return 'Confirma tu correo electrónico'
  if (msg.includes('User is banned')) return 'Tu cuenta está desactivada. Habla con el administrador de tu vidriería.'
  if (msg.includes('should be different')) return 'La contraseña nueva debe ser distinta de la anterior'
  if (msg.includes('Password should be at least')) return 'La contraseña es muy corta'
  if (/rate limit|security purposes/i.test(msg)) return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.'
  if (msg.includes('Auth session missing')) return 'El enlace venció o ya se usó. Pide uno nuevo.'
  return 'Error de autenticación'
}
