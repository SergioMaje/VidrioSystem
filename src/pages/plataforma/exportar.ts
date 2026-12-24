/**
 * Exporta una tabla del panel a .xlsx con el estilo de los demás Excel de la app. exceljs
 * pesa: se carga solo al exportar.
 */
export async function exportarExcel(
  nombreArchivo: string,
  hojaNombre: string,
  columnas: { titulo: string; ancho?: number; dinero?: boolean }[],
  filas: (string | number | null)[][]
) {
  const { nuevoLibro, estilarEncabezado, agregarFilaCebra, descargarLibro } = await import('@/lib/excel')
  const wb = nuevoLibro()
  const hoja = wb.addWorksheet(hojaNombre)
  hoja.columns = columnas.map((c) => ({ header: c.titulo, width: c.ancho ?? 20 }))
  estilarEncabezado(hoja, 'FF292524')
  filas.forEach((valores, i) => {
    const fila = agregarFilaCebra(hoja, valores, i, 'FFF5F5F4')
    columnas.forEach((c, j) => {
      if (c.dinero) fila.getCell(j + 1).numFmt = '"$"#,##0'
    })
  })
  hoja.views = [{ state: 'frozen', ySplit: 1 }]
  await descargarLibro(wb, nombreArchivo)
}
