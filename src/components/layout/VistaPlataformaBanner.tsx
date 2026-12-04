import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'

/**
 * Franja fija mientras el superadmin «ve como» una vidriería. «Volver al panel» solo
 * navega: el panel (PlataformaLayout) sale de la vista al montarse.
 * Colores fijos: la franja es oscura en los dos temas (gris-900 se vuelve claro en modo oscuro).
 */
export function VistaPlataformaBanner() {
  const { vista } = useAuth()
  const navigate = useNavigate()
  if (!vista) return null

  return (
    <div className="flex items-center justify-between gap-3 bg-[rgb(29_29_31/0.92)] px-4 py-2 text-[13px] text-white backdrop-blur-xl lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <Eye className="h-4 w-4 shrink-0 text-apple-naranja" />
        <span className="truncate">
          Viendo <strong>{vista.nombre}</strong> como superadmin
          <span className="ml-2 rounded-full bg-apple-naranja px-2 py-0.5 text-[11px] font-semibold text-[#1d1d1f]">Solo lectura</span>
          {!vista.activa && <span className="ml-2 text-white/60">(vidriería suspendida)</span>}
        </span>
      </div>
      <Button size="sm" variant="secondary" className="shrink-0 bg-white/15 text-white hover:bg-white/25" onClick={() => navigate('/plataforma/vidrierias')}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Volver al panel
      </Button>
    </div>
  )
}
