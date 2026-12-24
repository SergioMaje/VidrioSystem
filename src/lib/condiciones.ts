import type { ConfiguracionEmpresa } from '@/types/database'

/**
 * Condiciones que salen al pie de la cotización si la vidriería no escribió las suyas.
 * Son prudentes a propósito: nada de garantías ni plazos que la vidriería no prometió.
 */
export const CONDICIONES_DEFECTO = [
  'Las medidas se confirman en obra antes de producir.',
  'El tiempo de entrega cuenta desde que se confirman las medidas y se recibe el anticipo.',
  'Los precios se mantienen hasta la fecha de vencimiento de esta cotización.',
].join('\n')

/** Largo máximo (check de configuracion_empresa.condiciones_cotizacion). */
export const CONDICIONES_MAX = 1200

/** Una condición por línea, sin líneas vacías ni viñetas escritas a mano. */
export function condicionesCotizacion(
  empresa: Pick<ConfiguracionEmpresa, 'condiciones_cotizacion'> | null | undefined,
  texto?: string | null,
): string[] {
  const fuente = (texto ?? empresa?.condiciones_cotizacion)?.trim() || CONDICIONES_DEFECTO
  return fuente
    .split('\n')
    // Un `*` suelto es viñeta; `**` es el comienzo de una negrita y se deja.
    .map((l) => l.replace(/^\s*(?:[-•·]|\*(?!\*))\s*/, '').trim())
    .filter(Boolean)
}
