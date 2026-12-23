/** Si este navegador guarda una sesión de Supabase (`sb-…-auth-token`), aunque falte comprobarla. */
export function haySesionGuardada(): boolean {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k))
  } catch {
    return false
  }
}
