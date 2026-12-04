import { Button } from '@/components/ui/button'

/** Pie de tabla: «Mostrando 50 de 3.234» y «Ver 50 más». No se muestra si cabe todo. */
export function MostrarMas({
  mostradas,
  total,
  restantes,
  porPagina,
  onVerMas,
}: {
  mostradas: number
  total: number
  restantes: number
  porPagina: number
  onVerMas: () => void
}) {
  if (total <= porPagina) return null
  return (
    <div className="flex items-center justify-between gap-3 border-t border-gris-900/[0.06] px-4 py-3 text-xs text-gris-500">
      <span>
        Mostrando {mostradas.toLocaleString('es-CO')} de {total.toLocaleString('es-CO')}
      </span>
      {restantes > 0 ? (
        <Button variant="outline" size="sm" onClick={onVerMas}>
          Ver {Math.min(porPagina, restantes).toLocaleString('es-CO')} más
        </Button>
      ) : (
        <span>Es todo</span>
      )}
    </div>
  )
}
