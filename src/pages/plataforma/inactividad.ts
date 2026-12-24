import { useEffect, useRef } from 'react'
import { useAuth } from '@/hooks/useAuth'

/** Sin tocar el teclado ni el mouse durante este tiempo, se cierra la sesión del superadmin. */
export const MINUTOS_INACTIVIDAD = 30
const LIMITE = MINUTOS_INACTIVIDAD * 60_000
const CLAVE = 'panel-ultima-actividad'

function guardada(): number {
  const n = Number(localStorage.getItem(CLAVE))
  return Number.isFinite(n) ? n : 0
}

/**
 * Cierra la sesión del superadmin tras 30 minutos sin actividad, en el panel y viendo los
 * datos de una vidriería.
 *
 * Antes el primer movimiento del mouse al volver reiniciaba el contador antes de que el
 * revisor (cada 30 s) lo viera vencido, y con la pestaña congelada o cerrada nunca se
 * revisaba: la sesión seguía abierta. Ahora:
 *  - cada evento mira primero si ya pasó el tiempo y, si pasó, cierra en vez de reiniciar;
 *  - la última actividad se guarda en localStorage (compartida entre pestañas), así que
 *    al reabrir la app después de 30 minutos también se cierra;
 *  - se revisa también al volver a la pestaña.
 */
export function useCierrePorInactividad(activo = true) {
  const { user, signOut } = useAuth()
  const salir = useRef(signOut)
  salir.current = signOut
  const inicioSesion = user?.last_sign_in_at ? Date.parse(user.last_sign_in_at) : 0

  useEffect(() => {
    if (!activo) return
    let cerrado = false
    // Lo guardado de una sesión anterior no cuenta: manda el último ingreso.
    let ultima = Math.max(guardada(), inicioSesion) || Date.now()
    let escrita = 0

    const cerrar = () => {
      if (cerrado) return
      cerrado = true
      localStorage.removeItem(CLAVE)
      sessionStorage.setItem('cierre-inactividad', '1')
      void salir.current()
    }

    const vencida = () => {
      // Otra pestaña pudo tener actividad más reciente.
      ultima = Math.max(ultima, guardada())
      return Date.now() - ultima > LIMITE
    }

    const marcar = () => {
      if (cerrado) return
      if (vencida()) return cerrar()
      ultima = Date.now()
      // Escribir en cada movimiento del mouse sobra: basta cada 15 s.
      if (ultima - escrita > 15_000) {
        localStorage.setItem(CLAVE, String(ultima))
        escrita = ultima
      }
    }

    const revisar = () => {
      if (vencida()) cerrar()
    }

    revisar()
    if (!cerrado) {
      localStorage.setItem(CLAVE, String(ultima))
      escrita = ultima
    }

    const eventos = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'] as const
    eventos.forEach((e) => window.addEventListener(e, marcar, { passive: true, capture: true }))
    const alVolver = () => document.visibilityState === 'visible' && revisar()
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('focus', revisar)
    const intervalo = setInterval(revisar, 15_000)

    return () => {
      eventos.forEach((e) => window.removeEventListener(e, marcar, { capture: true }))
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('focus', revisar)
      clearInterval(intervalo)
    }
  }, [activo, inicioSesion])
}
