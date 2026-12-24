import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft } from 'lucide-react'

/** Lugar de la barra de arriba (Navbar) donde aparece el botón de volver de la página. */
export const ID_BARRA_VOLVER = 'barra-volver'

/**
 * Botón «‹ volver» en la barra de arriba, junto al título, como en iOS: no ocupa una fila
 * propia en la página. Escape lo sigue usando (data-volver).
 */
export function BotonVolver({ onClick, titulo }: { onClick: () => void; titulo: string }) {
  const [destino, setDestino] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setDestino(document.getElementById(ID_BARRA_VOLVER)), [])
  if (!destino) return null
  return createPortal(
    <button
      type="button"
      data-volver
      onClick={onClick}
      title={titulo}
      aria-label={titulo}
      className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-apple-azul transition-[background-color,transform] hover:bg-gris-900/[0.05] active:scale-90"
    >
      <ChevronLeft className="h-6 w-6" strokeWidth={2.25} />
    </button>,
    destino
  )
}
