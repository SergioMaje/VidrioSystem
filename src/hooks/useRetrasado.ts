import { useEffect, useState } from 'react'

/**
 * El valor, pero cuando deja de cambiar por `ms`. Para buscadores que
 * consultan la base: no se pregunta en cada letra.
 */
export function useRetrasado<T>(valor: T, ms = 300): T {
  const [retrasado, setRetrasado] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setRetrasado(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return retrasado
}
