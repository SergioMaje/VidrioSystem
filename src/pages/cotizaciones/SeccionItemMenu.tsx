import { Check, ChevronDown } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCambiarSeccionItem } from '@/hooks/useCotizaciones'
import { useToast } from '@/hooks/useToast'
import { estiloSeccion, SECCIONES } from '@/lib/secciones'
import { cn } from '@/lib/utils'
import type { CotizacionItem, Seccion } from '@/types/database'

/**
 * La sección de un ítem guardado. Con `editable` es un menú para cambiarla: así
 * se ordenan las cotizaciones viejas que quedaron «Sin clasificar».
 */
export function SeccionItemMenu({ item, editable }: { item: Pick<CotizacionItem, 'id' | 'cotizacion_id' | 'seccion'>; editable: boolean }) {
  const cambiar = useCambiarSeccionItem()
  const { toast } = useToast()
  const actual = item.seccion ? estiloSeccion(item.seccion) : null

  const contenido = (
    <>
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: actual?.color ?? 'rgb(var(--gris-400))' }}
        aria-hidden
      />
      {actual?.label ?? 'Sin clasificar'}
    </>
  )

  if (!editable) {
    return <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">{contenido}</span>
  }

  const elegir = async (seccion: Seccion) => {
    if (seccion === item.seccion) return
    try {
      await cambiar.mutateAsync({ itemId: item.id, cotizacionId: item.cotizacion_id, seccion })
      toast({ title: `Movido a ${estiloSeccion(seccion).plural}`, variant: 'success' })
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'No se pudo cambiar la sección', variant: 'destructive' })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'inline-flex items-center gap-1 rounded px-1 -mx-1 text-[11px] transition-colors hover:bg-muted hover:text-foreground',
          actual ? 'text-muted-foreground' : 'text-apple-naranja-texto'
        )}
        title="Cambiar la carpeta de este producto"
        disabled={cambiar.isPending}
      >
        {contenido}
        <ChevronDown className="h-3 w-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs">Carpeta del producto</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SECCIONES.map((s) => {
          const { label, color } = estiloSeccion(s)
          return (
            <DropdownMenuItem key={s} onSelect={() => elegir(s)} className="gap-2">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} aria-hidden />
              <span className="flex-1">{label}</span>
              {item.seccion === s && <Check className="h-3.5 w-3.5" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
