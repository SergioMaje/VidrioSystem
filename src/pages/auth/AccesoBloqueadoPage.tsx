import { useQuery } from '@tanstack/react-query'
import { ShieldOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth, type AccesoBloqueado } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { AuthShell } from './AuthShell'

const MENSAJES: Record<AccesoBloqueado, { titulo: string; texto: string }> = {
  sin_vidrieria: {
    titulo: 'Tu cuenta aún no está lista',
    texto: 'Tu usuario existe pero todavía no pertenece a ninguna vidriería. Escríbenos para terminar de activarla.',
  },
  cuenta_inactiva: {
    titulo: 'Tu cuenta está desactivada',
    texto: 'El administrador de tu vidriería desactivó este usuario. Habla con él si crees que es un error.',
  },
  vidrieria_inactiva: {
    titulo: 'La vidriería está suspendida',
    texto: 'El acceso de esta vidriería está suspendido por ahora. Escríbenos para reactivarlo.',
  },
}

export function AccesoBloqueadoPage({ motivo }: { motivo: AccesoBloqueado }) {
  const { user, signOut } = useAuth()
  const { titulo, texto } = MENSAJES[motivo]
  // Si la plataforma dejó un mensaje al suspender la vidriería, se muestra ese.
  const { data: mensaje } = useQuery({
    queryKey: ['mi-estado-empresa', user?.id],
    enabled: motivo === 'vidrieria_inactiva',
    queryFn: async () => {
      const { data } = await supabase.rpc('mi_estado_empresa')
      return ((data as { mensaje: string | null }[] | null) ?? [])[0]?.mensaje ?? null
    },
  })

  return (
    <AuthShell titulo={titulo} descripcion={user?.email}>
      <div className="space-y-4 text-sm">
        <div className="flex justify-center">
          <ShieldOff className="h-10 w-10 text-muted-foreground" />
        </div>
        <p>{mensaje || texto}</p>
        <Button variant="outline" className="w-full" onClick={signOut}>
          Cerrar sesión
        </Button>
      </div>
    </AuthShell>
  )
}
