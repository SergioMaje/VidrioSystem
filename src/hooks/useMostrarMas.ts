import { useEffect, useState } from 'react'

/**
 * Lista larga en páginas de `porPagina`: muestra las primeras y crece con «Ver N más». Vuelve a
 * la primera página cuando cambia `clave` (los filtros y la búsqueda, en texto); no depende de
 * la identidad del arreglo, que se recrea en cada render. Evita tablas de miles de filas
 * que se sienten como un scroll infinito y pesan al pintar.
 */
export function useMostrarMas<T>(lista: T[] | undefined, clave: string, porPagina = 50) {
  const [cuantas, setCuantas] = useState(porPagina)
  useEffect(() => setCuantas(porPagina), [clave, porPagina])
  const total = lista?.length ?? 0
  return {
    visibles: (lista ?? []).slice(0, cuantas),
    total,
    mostradas: Math.min(cuantas, total),
    restantes: Math.max(0, total - cuantas),
    verMas: () => setCuantas((c) => c + porPagina),
    porPagina,
  }
}
