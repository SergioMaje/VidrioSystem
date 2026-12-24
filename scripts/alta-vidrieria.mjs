// Alta de vidrierias y de sus usuarios. Lo corre el dueno del sistema, nunca la app:
// necesita la service_role key, que salta todo el RLS.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/alta-vidrieria.mjs empresa "Vidrieria X" dueno@x.com "Nombre" "Apellido"
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/alta-vidrieria.mjs usuario <empresa_id> vendedor@x.com vendedor "Nombre" "Apellido"
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/alta-vidrieria.mjs rol admin@x.com dueno
//
// `empresa` crea la vidrieria (membrete y catalogos base, ver crear_empresa()) y su
// primer usuario, que queda como dueno. `usuario` suma un usuario a una vidrieria
// existente; rol: dueno, admin, vendedor o bodega. `rol` le cambia el rol a una cuenta
// que ya existe (p. ej. pasar a dueno al admin que dio de alta una vidrieria vieja).
//
// La empresa y el rol viajan en app_metadata: handle_new_user() los lee de ahi y
// rechaza el alta si no vienen. El usuario queda confirmado y con una contrasena
// temporal que se muestra una sola vez en consola: hay que entregarsela a mano, y la app
// le pide cambiarla al primer ingreso (usuarios.debe_cambiar_password). Los demas
// usuarios de la vidrieria los crea su admin desde Configuracion (ver docs/CUENTAS.md).

import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const ROLES = ['dueno', 'admin', 'vendedor', 'bodega']

function salir(mensaje) {
  console.error(mensaje)
  process.exit(1)
}

const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) salir('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.')

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function crearUsuario({ empresaId, email, rol, nombre, apellido }) {
  if (!ROLES.includes(rol)) salir(`Rol invalido "${rol}". Usa: ${ROLES.join(', ')}.`)
  const password = randomBytes(9).toString('base64url')
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { empresa_id: empresaId, rol },
    user_metadata: { nombre, apellido },
  })
  if (error) salir(`No se pudo crear el usuario ${email}: ${error.message}`)
  console.log(`Usuario ${email} (${rol}) creado: ${data.user.id}`)
  console.log(`Contrasena temporal: ${password}`)
}

const [comando, ...args] = process.argv.slice(2)

if (comando === 'empresa') {
  const [nombreEmpresa, email, nombre = 'Admin', apellido = ''] = args
  if (!nombreEmpresa || !email) salir('Uso: empresa "<nombre vidrieria>" <email dueno> [nombre] [apellido]')

  const { data: empresaId, error } = await supabase.rpc('crear_empresa', { p_nombre: nombreEmpresa })
  if (error) salir(`No se pudo crear la vidrieria: ${error.message}`)
  console.log(`Vidrieria "${nombreEmpresa}" creada: ${empresaId}`)
  console.log('Si falla el alta del dueno, reintentala con el comando `usuario` y este id.')

  await crearUsuario({ empresaId, email, rol: 'dueno', nombre, apellido })
} else if (comando === 'usuario') {
  const [empresaId, email, rol, nombre = 'Sin nombre', apellido = ''] = args
  if (!empresaId || !email || !rol) salir('Uso: usuario <empresa_id> <email> <rol> [nombre] [apellido]')
  await crearUsuario({ empresaId, email, rol, nombre, apellido })
} else if (comando === 'rol') {
  const [email, rol] = args
  if (!email || !rol) salir('Uso: rol <email> <rol>')
  if (!ROLES.includes(rol)) salir(`Rol invalido "${rol}". Usa: ${ROLES.join(', ')}.`)

  const { data: usuario, error } = await supabase
    .from('usuarios')
    .select('id, empresa_id, rol')
    .eq('email', email.toLowerCase())
    .is('eliminado_at', null)
    .maybeSingle()
  if (error) salir(`No se pudo buscar ${email}: ${error.message}`)
  if (!usuario) salir(`No hay un usuario de vidrieria con el correo ${email}.`)

  const { error: errFila } = await supabase.from('usuarios').update({ rol }).eq('id', usuario.id)
  if (errFila) salir(`No se pudo cambiar el rol: ${errFila.message}`)
  // app_metadata se reemplaza entero: se conserva la empresa.
  const { error: errAuth } = await supabase.auth.admin.updateUserById(usuario.id, {
    app_metadata: { empresa_id: usuario.empresa_id, rol },
  })
  if (errAuth) salir(`El rol quedo en la base pero no en Auth: ${errAuth.message}`)
  console.log(`${email}: ${usuario.rol} -> ${rol}`)
} else {
  salir('Comandos: empresa | usuario | rol. Ver el encabezado de scripts/alta-vidrieria.mjs.')
}
