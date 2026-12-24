import { createClient } from '@supabase/supabase-js'

// La configuracion puede venir de dos lados:
//  1. window.__APP_CONFIG__ — reescrito por el contenedor al arrancar (public/config.js),
//     para que una sola imagen Docker sirva en cualquier entorno sin recompilar.
//  2. import.meta.env.VITE_* — horneado en build, que es como funciona `npm run dev`
//     y el despliegue a Cloudflare Workers.
// Gana el primero cuando trae un valor; si no, se usa el segundo.
function leerConfig(clave: 'SUPABASE_URL' | 'SUPABASE_ANON_KEY', fallback: string): string {
  const enTiempoDeArranque = window.__APP_CONFIG__?.[clave]
  return enTiempoDeArranque && enTiempoDeArranque.length > 0 ? enTiempoDeArranque : fallback
}

const ES_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/
const urlConfigurada = leerConfig('SUPABASE_URL', import.meta.env.VITE_SUPABASE_URL as string)

/**
 * En desarrollo, abriendo la app desde el celular (http://192.168.x.x:5180), la base local
 * en 127.0.0.1 apunta al propio celular. En ese caso se va por el proxy de Vite.
 */
function urlParaEsteAparato(url: string): string {
  if (!import.meta.env.DEV || !url) return url
  try {
    const base = new URL(url)
    if (ES_LOCAL.test(base.hostname) && !ES_LOCAL.test(window.location.hostname)) {
      return `${window.location.origin}/supabase-local`
    }
  } catch {
    /* URL inválida: se deja igual y el cliente avisará */
  }
  return url
}

const supabaseUrl = urlParaEsteAparato(urlConfigurada)
const supabaseAnonKey = leerConfig('SUPABASE_ANON_KEY', import.meta.env.VITE_SUPABASE_ANON_KEY as string)

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan las credenciales de Supabase. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY ' +
      'en .env.local, o SUPABASE_URL y SUPABASE_ANON_KEY en el entorno del contenedor.',
  )
}

// ── Modo solo lectura («ver como» del superadmin) ─────────────────────────────
// La base ya rechaza cualquier escritura mientras el superadmin ve una vidriería (ver la
// migración plataforma_ver_como). Esto solo da un mensaje claro en vez del error de la
// base, cortando la petición antes de salir. Se dejan pasar las lecturas (GET), las
// funciones de solo lectura que la app llama por POST y las de la plataforma.
let modoSoloLectura = false
export function setModoSoloLectura(valor: boolean) {
  modoSoloLectura = valor
}

const RPC_PERMITIDAS = /\/rest\/v1\/rpc\/(plataforma_|es_admin_plataforma|sugerir_materiales)/
export const MENSAJE_SOLO_LECTURA = 'Estás viendo esta vidriería en modo solo lectura: no se pueden hacer cambios.'

const fetchConGuardia: typeof fetch = (entrada, init) => {
  const metodo = (init?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase()
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const escribe = metodo !== 'GET' && metodo !== 'HEAD' && metodo !== 'OPTIONS'
  const esDatos = /\/(rest|storage|functions)\/v1\//.test(url)
  if (modoSoloLectura && escribe && esDatos && !RPC_PERMITIDAS.test(url)) {
    return Promise.resolve(
      new Response(JSON.stringify({ code: 'SOLO_LECTURA', message: MENSAJE_SOLO_LECTURA, error: MENSAJE_SOLO_LECTURA }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }
  return fetch(entrada, init)
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchConGuardia },
})

export type { Usuario, Categoria, UnidadMedida, Proveedor, ItemInventario, MovimientoInventario, TipoProducto, PlantillaProducto, PlantillaComponente, Cliente, Cotizacion, CotizacionItem, OrdenTrabajo } from '@/types/database'
