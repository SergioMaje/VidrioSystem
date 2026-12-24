/**
 * Supabase (PostgREST) corta toda consulta en `max_rows` filas (1000, también en producción)
 * y no avisa: una vidriería con 3.000 cotizaciones veía solo 1.000 y los reportes sumaban de
 * menos. `traerTodo` pide por lotes con `.range()` hasta que llega un lote incompleto.
 *
 * La consulta debe tener un orden estable y único (p. ej. `.order('created_at').order('id')`):
 * si no, una fila puede repetirse o perderse entre lotes.
 *
 *   const filas = await traerTodo((desde, hasta) =>
 *     supabase.from('clientes').select('*').order('nombre').order('id').range(desde, hasta))
 */
export const LOTE_FILAS = 1000

export async function traerTodo<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  lote = LOTE_FILAS,
): Promise<T[]> {
  const todo: T[] = []
  for (let desde = 0; ; desde += lote) {
    const { data, error } = await pedir(desde, desde + lote - 1)
    if (error) throw error
    const filas = data ?? []
    todo.push(...filas)
    if (filas.length < lote) return todo
  }
}
