import { createContext, useContext } from 'react'

/**
 * «Modo sudo», como GitHub: antes de una acción delicada (suspender, reactivar, ver los
 * datos de una vidriería, plan y pagos) se confirma otra vez el código de 2FA. Dura 2 horas
 * de inactividad y cada acción delicada reinicia el contador. Lo lleva la base
 * (`plataforma_admins.sudo_hasta`); esto solo pide el código cuando hace falta.
 */
interface SudoContextType {
  /** Hasta cuándo dura el modo sudo, o null si no está activo. */
  sudoHasta: Date | null
  /** Se está pidiendo el código: los diálogos de las acciones se ocultan mientras tanto. */
  pidiendoCodigo: boolean
  /** Corre `accion` en modo sudo: si no está activo, primero pide el código. */
  conSudo: <T>(accion: () => Promise<T>) => Promise<T | undefined>
  /**
   * Para lo más grave (suspender, reactivar): pide SIEMPRE un código nuevo, aunque el modo
   * sudo esté activo. La base exige que el código sea de los últimos 2 minutos.
   */
  conCodigoNuevo: <T>(accion: () => Promise<T>, que: string) => Promise<T | undefined>
}

export const SudoContext = createContext<SudoContextType | null>(null)

export function useSudo(): SudoContextType {
  const ctx = useContext(SudoContext)
  if (!ctx) throw new Error('useSudo debe usarse dentro de SudoProvider')
  return ctx
}

