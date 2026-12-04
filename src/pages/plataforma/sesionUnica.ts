import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

/**
 * Panel superadmin abierto en un solo aparato a la vez (la base lo exige: ver la migración
 * `plataforma_sesion_unica`). La última sesión que entra se queda con el panel; las demás
 * se cierran aquí y vuelven al login con un aviso.
 */

const MARCA = 'sesion-reemplazada'
const CADA_MS = 20_000

/** Cierra SOLO la sesión de este aparato (la global sacaría también al aparato nuevo). */
export async function expulsarDeEsteDispositivo() {
  sessionStorage.setItem(MARCA, '1')
  await supabase.auth.signOut({ scope: 'local' })
}

/** Para el login: ¿se cerró porque el panel se abrió en otro aparato? */
export function fueReemplazada() {
  return sessionStorage.getItem(MARCA) === '1'
}

/** El login ya mostró el aviso: que no vuelva a salir. */
export function olvidarReemplazo() {
  sessionStorage.removeItem(MARCA)
}

const esDeOtroDispositivo = (mensaje: string) => /SESION_REEMPLAZADA|CODIGO_REQUERIDO/.test(mensaje)

/**
 * Al abrir el panel: toma la sesión (o confirma que ya la tiene). Mientras tanto
 * `lista` es false y el panel no pide datos, que la base rechazaría.
 */
export function useTomarSesionPanel() {
  const [lista, setLista] = useState(false)
  useEffect(() => {
    let vivo = true
    void supabase.rpc('plataforma_tomar_sesion').then(({ error }) => {
      if (!vivo) return
      if (error && esDeOtroDispositivo(error.message)) void expulsarDeEsteDispositivo()
      // Otro error (red, etc.): se deja pasar; cada consulta del panel lo volverá a revisar.
      else setLista(true)
    })
    return () => {
      vivo = false
    }
  }, [])
  return lista
}

/**
 * Saca a este aparato apenas otro toma el panel. Al entrar, el aparato nuevo avisa por un
 * canal en tiempo real del usuario (`anunciar`); los demás lo oyen al instante y preguntan
 * a la base si siguen teniendo el panel. Si no, cierran. El aviso solo dispara la pregunta:
 * uno falso no saca a nadie. Por si el canal se cae, también se revisa cada 20 s y al
 * volver a la pestaña. `usuarioId` = null no vigila (usuarios normales).
 */
export function useVigilarSesionPanel(usuarioId: string | null, anunciar = false) {
  useEffect(() => {
    if (!usuarioId) return
    let cerrando = false
    const revisar = async () => {
      if (cerrando) return
      const { data, error } = await supabase.rpc('plataforma_sesion_vigente')
      if (!error && data === false) {
        cerrando = true
        await expulsarDeEsteDispositivo()
      }
    }
    const canal = supabase
      .channel(`panel-sesion:${usuarioId}`)
      .on('broadcast', { event: 'tomada' }, () => void revisar())
      .subscribe((estado) => {
        if (estado === 'SUBSCRIBED' && anunciar) void canal.send({ type: 'broadcast', event: 'tomada', payload: {} })
      })
    const intervalo = setInterval(() => {
      if (document.visibilityState !== 'hidden') void revisar()
    }, CADA_MS)
    const alVolver = () => {
      if (document.visibilityState !== 'hidden') void revisar()
    }
    window.addEventListener('focus', alVolver)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(intervalo)
      window.removeEventListener('focus', alVolver)
      document.removeEventListener('visibilitychange', alVolver)
      void supabase.removeChannel(canal)
    }
  }, [usuarioId, anunciar])
}
