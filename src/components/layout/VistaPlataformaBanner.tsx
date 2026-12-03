import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'

/**
 * Franja fija mientras el superadmin «ve como» una vidriería. «Volver al panel» solo
 * navega: el panel (PlataformaLayout) sale de la vista al montarse.
 */
export function VistaPlataformaBanner() {
  const { vista } = useAuth()
  const navigate = useNavigate()
  if (!vista) return null

  return (
    <div className="flex items-center justify-between gap-3 bg-slate-900 px-4 py-2 text-sm text-white lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <Eye className="h-4 w-4 shrink-0 text-amber-400" />
        <span className="truncate">
          Viendo <strong>{vista.nombre}</strong> como superadmin
          <span className="ml-2 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-semibold text-slate-900">Solo lectura</span>
          {!vista.activa && <span className="ml-2 text-slate-300">(vidriería suspendida)</span>}
        </span>
      </div>
      <Button size="sm" variant="secondary" onClick={() => navigate('/plataforma/vidrierias')}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Volver al panel
      </Button>
    </div>
  )
}
