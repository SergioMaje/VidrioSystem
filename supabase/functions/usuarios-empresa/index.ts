// Gestion de los usuarios de una vidrieria por su admin: crear, cambiar rol, activar o
// desactivar, restablecer la contrasena y borrar (con un codigo que llega al correo del
// admin; ver 20261206160000_borrar_usuario.sql).
//
// Va en una Edge Function y no en la app porque crear usuarios y cambiarles la
// contrasena necesita la service_role key, que salta todo el RLS y nunca debe llegar
// al navegador. Aqui se verifica quien llama (su JWT) y que sea admin o dueno activo de
// una vidrieria activa; todo se limita a los usuarios de SU vidrieria.
//
// Las cuentas de administracion (admin y dueno) solo las maneja el dueno: un admin no
// puede crearlas, cambiarlas, restablecerlas ni borrarlas, ni dar esos roles. La base
// aplica la misma regla a quien entre por la API (20261207120100_rol_dueno.sql).
//
// La contrasena temporal se devuelve una sola vez para que el admin se la entregue a
// la persona; al entrar, la app la obliga a cambiarla (usuarios.debe_cambiar_password).

import { createClient } from 'npm:@supabase/supabase-js@2'

const ROLES = ['dueno', 'admin', 'vendedor', 'bodega'] as const
type Rol = (typeof ROLES)[number]

const ROLES_ADMINISTRACION: readonly string[] = ['dueno', 'admin']
const SOLO_DUENO = 'Solo el dueño de la vidriería puede manejar administradores'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

class ErrorUsuario extends Error {
  constructor(mensaje: string, public status = 400) {
    super(mensaje)
  }
}

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

// Sin 0/O, 1/l/I: se dicta por telefono o se copia a mano.
const ALFABETO = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function passwordTemporal(largo = 10): string {
  // Auth exige letras y números (config.toml: password_requirements): se repite hasta tener ambos.
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(largo))
    const clave = Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
    if (/[a-zA-Z]/.test(clave) && /\d/.test(clave)) return clave
  }
}

function texto(valor: unknown, campo: string, { opcional = false } = {}): string {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return ''
    throw new ErrorUsuario(`Falta ${campo}`)
  }
  if (typeof valor !== 'string') throw new ErrorUsuario(`${campo} no es valido`)
  return valor.trim()
}

function rolValido(valor: unknown): Rol {
  if (typeof valor !== 'string' || !ROLES.includes(valor as Rol)) {
    throw new ErrorUsuario('Rol invalido')
  }
  return valor as Rol
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder({ error: 'Metodo no permitido' }, 405)

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )

  try {
    // ── Quien llama ──────────────────────────────────────────────────────────
    const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    if (!jwt) throw new ErrorUsuario('Debes iniciar sesion', 401)

    const { data: auth, error: errAuth } = await admin.auth.getUser(jwt)
    if (errAuth || !auth.user) throw new ErrorUsuario('La sesion no es valida', 401)

    const { data: yo } = await admin
      .from('usuarios')
      .select('id, rol, activo, empresa_id, empresas!inner(activa)')
      .eq('id', auth.user.id)
      .maybeSingle()

    // El join a empresas llega como objeto o como arreglo segun como lo infiera supabase-js.
    const empresa = (yo as { empresas?: { activa: boolean } | { activa: boolean }[] } | null)?.empresas
    const empresaActiva = (Array.isArray(empresa) ? empresa[0] : empresa)?.activa === true
    if (!yo || !yo.activo || !empresaActiva || !ROLES_ADMINISTRACION.includes(yo.rol)) {
      throw new ErrorUsuario('Solo el administrador de la vidrieria puede gestionar usuarios', 403)
    }
    const empresaId: string = yo.empresa_id
    const soyDueno = yo.rol === 'dueno'

    // Dar el rol de admin o dueno es cosa del dueno.
    function rolPermitido(rol: Rol): Rol {
      if (ROLES_ADMINISTRACION.includes(rol) && !soyDueno) throw new ErrorUsuario(SOLO_DUENO, 403)
      return rol
    }

    const cuerpo = await req.json().catch(() => {
      throw new ErrorUsuario('Cuerpo invalido')
    })

    // Usuario de la misma vidrieria, y nunca uno mismo: el admin no puede quitarse el
    // rol, desactivarse ni restablecerse (dejaria la vidrieria sin administrador). Por lo
    // mismo nunca queda sin dueno: quien cambia a un dueno es otro dueno activo.
    // Las cuentas de admin y dueno solo las toca el dueno.
    async function objetivo(id: unknown) {
      const userId = texto(id, 'el usuario')
      if (userId === yo!.id) {
        throw new ErrorUsuario('No puedes cambiar tu propia cuenta desde aqui')
      }
      const { data } = await admin
        .from('usuarios')
        .select('id, rol, activo')
        .eq('id', userId)
        .eq('empresa_id', empresaId)
        .is('eliminado_at', null)
        .maybeSingle()
      if (!data) throw new ErrorUsuario('El usuario no existe en tu vidrieria', 404)
      if (ROLES_ADMINISTRACION.includes(data.rol) && !soyDueno) throw new ErrorUsuario(SOLO_DUENO, 403)
      return data
    }

    switch (cuerpo.accion) {
      case 'crear': {
        const email = texto(cuerpo.email, 'el correo').toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErrorUsuario('El correo no es valido')
        const nombre = texto(cuerpo.nombre, 'el nombre')
        const apellido = texto(cuerpo.apellido, 'el apellido', { opcional: true })
        const rol = rolPermitido(rolValido(cuerpo.rol))
        const password = passwordTemporal()

        // handle_new_user() lee empresa y rol de app_metadata y crea la fila en
        // usuarios con debe_cambiar_password = true (el default de la columna).
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          app_metadata: { empresa_id: empresaId, rol },
          user_metadata: { nombre, apellido },
        })
        if (error) {
          if (/already|registered|exists/i.test(error.message)) {
            throw new ErrorUsuario('Ya existe una cuenta con ese correo')
          }
          throw error
        }
        return responder({ id: data.user.id, password })
      }

      case 'actualizar': {
        const actual = await objetivo(cuerpo.id)
        const cambios: { rol?: Rol; activo?: boolean } = {}
        if (cuerpo.rol !== undefined) cambios.rol = rolPermitido(rolValido(cuerpo.rol))
        if (cuerpo.activo !== undefined) {
          if (typeof cuerpo.activo !== 'boolean') throw new ErrorUsuario('activo no es valido')
          cambios.activo = cuerpo.activo
        }
        if (Object.keys(cambios).length === 0) throw new ErrorUsuario('No hay cambios')

        const { error } = await admin.from('usuarios').update(cambios).eq('id', actual.id)
        if (error) throw error

        // Desactivar tambien bloquea el ingreso en Auth, no solo el RLS: asi no puede
        // volver a entrar ni renovar la sesion que tenga abierta.
        const { error: errAuthUpd } = await admin.auth.admin.updateUserById(actual.id, {
          ...(cambios.rol ? { app_metadata: { empresa_id: empresaId, rol: cambios.rol } } : {}),
          ...(cambios.activo !== undefined
            ? { ban_duration: cambios.activo ? 'none' : '876000h' }
            : {}),
        })
        if (errAuthUpd) throw errAuthUpd
        return responder({ ok: true })
      }

      case 'restablecer': {
        const actual = await objetivo(cuerpo.id)
        if (!actual.activo) throw new ErrorUsuario('Activa la cuenta antes de restablecer su contrasena')
        const password = passwordTemporal()
        const { error } = await admin.auth.admin.updateUserById(actual.id, { password })
        if (error) throw error
        const { error: errMarca } = await admin
          .from('usuarios')
          .update({ debe_cambiar_password: true })
          .eq('id', actual.id)
        if (errMarca) throw errMarca
        return responder({ password })
      }

      case 'borrar': {
        const actual = await objetivo(cuerpo.id)
        const codigo = texto(cuerpo.codigo, 'el codigo del correo')

        // El codigo se comprueba como quien llama (su JWT): es el que le llego a SU correo.
        // consumir_codigo_correo lo gasta, asi no sirve para otra accion.
        const comoAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
          global: { headers: { Authorization: `Bearer ${jwt}` } },
          auth: { autoRefreshToken: false, persistSession: false },
        })
        const { data: resultado, error: errCodigo } = await comoAdmin.rpc('consumir_codigo_correo', { p_codigo: codigo })
        if (errCodigo) throw errCodigo
        if (resultado !== 'ok') {
          throw new ErrorUsuario(
            resultado === 'vencido'
              ? 'El codigo del correo vencio. Pide uno nuevo.'
              : resultado === 'bloqueado'
                ? 'Demasiados intentos con ese codigo. Pide uno nuevo.'
                : 'El codigo del correo no es correcto.',
          )
        }

        const { data: conHistorial, error: errHist } = await admin.rpc('usuario_tiene_historial', { p_usuario_id: actual.id })
        if (errHist) throw errHist

        if (!conHistorial) {
          // Nunca registro nada: se borra la cuenta entera (usuarios cae en cascada).
          const { error } = await admin.auth.admin.deleteUser(actual.id)
          if (error) throw error
          return responder({ resultado: 'borrado' })
        }

        // Con registros: la fila se queda por el historial, pero no puede entrar y su
        // correo queda libre para crearle otra cuenta.
        const emailLibre = `eliminado-${actual.id}@vidriosystem.invalid`
        const { error: errAuthUpd } = await admin.auth.admin.updateUserById(actual.id, {
          email: emailLibre,
          email_confirm: true,
          ban_duration: '876000h',
        })
        if (errAuthUpd) throw errAuthUpd
        const { error: errMarca } = await admin.rpc('marcar_usuario_eliminado', {
          p_usuario_id: actual.id,
          p_email_libre: emailLibre,
        })
        if (errMarca) throw errMarca
        return responder({ resultado: 'conservado' })
      }

      default:
        throw new ErrorUsuario('Accion desconocida')
    }
  } catch (err) {
    if (err instanceof ErrorUsuario) return responder({ error: err.message }, err.status)
    console.error(err)
    return responder({ error: 'No se pudo completar la operacion' }, 500)
  }
})
