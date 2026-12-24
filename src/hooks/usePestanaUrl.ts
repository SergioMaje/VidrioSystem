import { useSearchParams } from 'react-router-dom'

/**
 * La pestaña activa de una página, guardada en `?tab=`: al volver de un detalle
 * se abre la misma. La primera de la lista es la de por defecto y no se escribe.
 *
 * Cambiar de pestaña borra los demás parámetros: los filtros que trae la URL
 * (p. ej. `?estado=` desde el dashboard) son de la pestaña donde se entró, y
 * otra pestaña podría leerlos con otro significado.
 */
export function usePestanaUrl<T extends string>(pestanas: readonly T[]) {
  const [searchParams, setSearchParams] = useSearchParams()
  const pedida = searchParams.get('tab') as T | null
  const pestana: T = pedida && pestanas.includes(pedida) ? pedida : pestanas[0]
  const cambiarPestana = (t: string) =>
    setSearchParams(t === pestanas[0] ? {} : { tab: t }, { replace: true })
  return [pestana, cambiarPestana] as const
}
