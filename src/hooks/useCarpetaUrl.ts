import { useSearchParams } from 'react-router-dom'
import { esFiltroSeccion, type FiltroSeccion } from '@/lib/secciones'

/**
 * La carpeta elegida en un listado, guardada en `?seccion=`: al volver del
 * detalle sigue elegida. Cambiarla conserva los demás parámetros (estado,
 * pestaña) y no agrega una entrada al historial.
 */
export function useCarpetaUrl() {
  const [searchParams, setSearchParams] = useSearchParams()
  const pedida = searchParams.get('seccion')
  const carpeta: FiltroSeccion = esFiltroSeccion(pedida) ? pedida : 'todas'
  const cambiarCarpeta = (filtro: FiltroSeccion) =>
    setSearchParams((actuales) => {
      const nuevos = new URLSearchParams(actuales)
      if (filtro === 'todas') nuevos.delete('seccion')
      else nuevos.set('seccion', filtro)
      return nuevos
    }, { replace: true })
  return [carpeta, cambiarCarpeta] as const
}
