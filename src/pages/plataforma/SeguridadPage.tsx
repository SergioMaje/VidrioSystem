import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuditoria } from '@/hooks/usePlataforma'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { formatFechaHora, formatHora } from '@/lib/utils'
import { Encabezado, Etiqueta, Seccion, Vacio } from './componentes'
import { boton } from './estilos'
import { accionAuditoria } from './negocio'
import { useSudo } from './useSudo'

/** La seguridad de la cuenta propia: 2FA, modo sudo, reglas y lo que hizo esta cuenta. */
export function SeguridadPage() {
  const { user } = useAuth()
  const { sudoHasta } = useSudo()
  const qc = useQueryClient()
  const { data: factor } = useQuery({
    queryKey: ['plataforma', 'mi-factor'],
    queryFn: async () => {
      const { data } = await supabase.auth.mfa.listFactors()
      return data?.totp[0] ?? null
    },
  })
  const { data: filas } = useAuditoria(null, 1000)
  const mias = (filas ?? []).filter((f) => f.actor_email === user?.email).slice(0, 15)

  const cerrarSudo = async () => {
    await supabase.rpc('plataforma_terminar_sudo')
    await qc.invalidateQueries({ queryKey: ['plataforma', 'sudo'] })
  }

  return (
    <div className="space-y-8">
      <Encabezado titulo="Seguridad" descripcion={user?.email} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Seccion titulo="Verificación en dos pasos">
          <div className="flex items-start justify-between gap-4 text-sm">
            <div>
              <p className="font-medium">{factor ? 'App de autenticación vinculada' : 'Sin app vinculada'}</p>
              <p className="mt-1 text-stone-500">
                {factor ? `Desde el ${formatFechaHora(factor.created_at)}.` : 'Se vincula la próxima vez que entres.'}
              </p>
            </div>
            <Etiqueta tono={factor ? 'emerald' : 'red'}>{factor ? 'Activa' : 'Falta'}</Etiqueta>
          </div>
          <p className="mt-4 border-t border-stone-100 pt-4 text-xs leading-relaxed text-stone-500">
            ¿Cambiaste de celular? Otro superadmin te quita la app vinculada desde Supabase (ver docs/CUENTAS.md) y al
            entrar te sale un código QR nuevo.
          </p>
        </Seccion>

        <Seccion titulo="Verificación reciente">
          <div className="flex items-start justify-between gap-4 text-sm">
            <div>
              <p className="font-medium">{sudoHasta ? `Verificado hasta las ${formatHora(sudoHasta.toISOString())}` : 'Sin verificar'}</p>
              <p className="mt-1 text-stone-500">
                {sudoHasta
                  ? 'Las acciones delicadas no te piden el código hasta esa hora; cada una la corre 2 horas más.'
                  : 'La próxima acción delicada te pedirá el código.'}
              </p>
            </div>
            {sudoHasta && (
              <button type="button" className={boton('contorno', true)} onClick={cerrarSudo}>
                Terminar ahora
              </button>
            )}
          </div>
        </Seccion>
      </div>

      <Seccion titulo="Qué pide cada cosa">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-stone-100">
            {[
              ['Entrar al panel', 'Contraseña y código de la app'],
              ['Ver los datos de una vidriería, cambiar plan, registrar pagos', 'El código, si pasaron 2 horas sin acciones delicadas'],
              ['Suspender o reactivar una vidriería', 'Siempre un código nuevo, además del nombre escrito'],
              ['Notas internas', 'Solo la sesión con 2FA'],
              [`Panel abierto sin uso`, 'Se cierra la sesión a los 30 minutos'],
            ].map(([que, pide]) => (
              <tr key={que}>
                <td className="py-2.5 pr-4 text-stone-900">{que}</td>
                <td className="py-2.5 text-stone-500">{pide}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-xs text-stone-400">
          Todo esto lo comprueba la base de datos, no solo la pantalla: saltarse un paso desde el navegador no sirve.
        </p>
      </Seccion>

      <Seccion titulo="Tu actividad reciente" sinRelleno>
        {mias.length === 0 ? (
          <Vacio>Todavía no hay acciones tuyas registradas.</Vacio>
        ) : (
          <ul className="divide-y divide-stone-100 text-sm">
            {mias.map((f) => {
              const a = accionAuditoria(f.accion)
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5">
                  <span className="w-32 text-xs tabular-nums text-stone-400">{formatFechaHora(f.created_at)}</span>
                  <Etiqueta tono={a.tono}>{a.nombre}</Etiqueta>
                  {f.empresa_nombre && <span>{f.empresa_nombre}</span>}
                  <span className="ml-auto font-mono text-xs text-stone-400">{f.ip}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Seccion>
    </div>
  )
}
