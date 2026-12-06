import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, CreditCard, Loader2, MoreHorizontal, PanelRightOpen, Play, RotateCcw, Sparkles, Trash2, Wallet } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useEstadoBorrado } from '@/hooks/usePlataforma'
import type { EmpresaResumen } from '@/types/database'
import { PagoDialog, PlanDialog, ReactivarDialog, SuspenderDialog } from './AccionesEmpresa'
import { BorrarDialog, CancelarBorradoDialog } from './BorrarEmpresa'

type Dialogo = 'suspender' | 'reactivar' | 'plan' | 'activar' | 'pago' | 'borrar' | 'cancelar-borrado' | null

/**
 * Menú «⋯» de una vidriería en el listado, con las mismas acciones que su ficha y las
 * mismas reglas: borrar solo si está suspendida, y cada acción pide su código.
 */
export function MenuEmpresa({ empresa }: { empresa: EmpresaResumen }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  // Si tiene un borrado programado solo se pregunta al abrir el menú, no por cada fila.
  const { data: borrado, isLoading: cargandoBorrado } = useEstadoBorrado(empresa.id, abierto && !empresa.activa)
  const cerrar = (open: boolean) => !open && setDialogo(null)
  const conPlanDePago = empresa.plan === 'mensual' || empresa.plan === 'anual'

  return (
    // La fila entera abre la ficha: los clics del menú y de sus diálogos no deben llegar a ella.
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <DropdownMenu open={abierto} onOpenChange={setAbierto}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Acciones de ${empresa.nombre}`}
            className="flex h-8 w-8 items-center justify-center rounded-full text-gris-400 transition-colors hover:bg-gris-900/[0.06] hover:text-gris-700 data-[state=open]:bg-gris-900/[0.06] data-[state=open]:text-gris-700"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => navigate(`/plataforma/vidrierias/${empresa.id}`)}>
            <PanelRightOpen className="mr-2 h-4 w-4" /> Abrir ficha
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {empresa.plan === 'prueba' && (
            <DropdownMenuItem onSelect={() => setDialogo('activar')}>
              <Sparkles className="mr-2 h-4 w-4" /> Activar plan de pago
            </DropdownMenuItem>
          )}
          {conPlanDePago && (
            <DropdownMenuItem onSelect={() => setDialogo('pago')}>
              <Wallet className="mr-2 h-4 w-4" /> Registrar pago
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setDialogo('plan')}>
            <CreditCard className="mr-2 h-4 w-4" /> Cambiar plan
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {empresa.activa ? (
            <DropdownMenuItem className="text-apple-rojo-texto focus:text-apple-rojo-texto" onSelect={() => setDialogo('suspender')}>
              <Ban className="mr-2 h-4 w-4" /> Suspender
            </DropdownMenuItem>
          ) : cargandoBorrado ? (
            <DropdownMenuItem disabled>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando…
            </DropdownMenuItem>
          ) : borrado ? (
            <DropdownMenuItem onSelect={() => setDialogo('cancelar-borrado')}>
              <RotateCcw className="mr-2 h-4 w-4" /> Cancelar borrado
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onSelect={() => setDialogo('reactivar')}>
                <Play className="mr-2 h-4 w-4" /> Reactivar
              </DropdownMenuItem>
              <DropdownMenuItem className="text-apple-rojo-texto focus:text-apple-rojo-texto" onSelect={() => setDialogo('borrar')}>
                <Trash2 className="mr-2 h-4 w-4" /> Borrar…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <SuspenderDialog empresa={empresa} open={dialogo === 'suspender'} onOpenChange={cerrar} />
      <ReactivarDialog empresa={empresa} open={dialogo === 'reactivar'} onOpenChange={cerrar} />
      <PlanDialog empresa={empresa} open={dialogo === 'plan'} onOpenChange={cerrar} />
      <PlanDialog empresa={empresa} open={dialogo === 'activar'} onOpenChange={cerrar} planInicial="mensual" />
      <PagoDialog empresa={empresa} open={dialogo === 'pago'} onOpenChange={cerrar} />
      <BorrarDialog empresa={empresa} open={dialogo === 'borrar'} onOpenChange={cerrar} />
      <CancelarBorradoDialog empresa={empresa} open={dialogo === 'cancelar-borrado'} onOpenChange={cerrar} />
    </span>
  )
}
