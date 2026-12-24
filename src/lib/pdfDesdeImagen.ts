/**
 * Arma un PDF de una página (carta) con una imagen JPEG, sin dependencias: el JPEG va tal
 * cual dentro del PDF (filtro DCTDecode), así que pesa lo mismo que la imagen.
 *
 * Sirve para descargar un documento como archivo .pdf directo, sin el diálogo de imprimir.
 * El texto no se puede seleccionar (es una imagen); para eso está «Imprimir → Guardar como PDF».
 */

/** Carta en puntos PDF (1 pt = 1/72 in): 21,6 × 27,9 cm. */
const ANCHO_PT = 612
const ALTO_PT = 792

async function medir(jpeg: Blob): Promise<{ ancho: number; alto: number }> {
  const bmp = await createImageBitmap(jpeg)
  const medida = { ancho: bmp.width, alto: bmp.height }
  bmp.close()
  return medida
}

export async function pdfDesdeJpeg(jpeg: Blob, titulo: string): Promise<Blob> {
  const { ancho, alto } = await medir(jpeg)
  const datos = new Uint8Array(await jpeg.arrayBuffer())

  // La imagen ocupa el ancho de la hoja (los márgenes ya vienen en el documento); si es más
  // alta que la hoja, se reduce para que quepa entera.
  const escala = Math.min(ANCHO_PT / ancho, ALTO_PT / alto)
  const w = +(ancho * escala).toFixed(2)
  const h = +(alto * escala).toFixed(2)
  const x = +((ANCHO_PT - w) / 2).toFixed(2)
  const y = +(ALTO_PT - h).toFixed(2)

  const enc = new TextEncoder()
  const partes: Uint8Array[] = []
  const offsets: number[] = []
  let largo = 0
  const poner = (p: Uint8Array | string) => {
    const b = typeof p === 'string' ? enc.encode(p) : p
    partes.push(b)
    largo += b.length
  }
  const objeto = (n: number, cuerpo: (string | Uint8Array)[]) => {
    offsets[n] = largo
    poner(`${n} 0 obj\n`)
    cuerpo.forEach(poner)
    poner('\nendobj\n')
  }
  // Texto PDF: solo ASCII imprimible; lo demás se cambia por su equivalente sin tilde.
  const textoPdf = (t: string) =>
    t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/[\\()]/g, '\\$&')

  const contenido = `q ${w} 0 0 ${h} ${x} ${y} cm /Im0 Do Q`

  poner('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  objeto(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  objeto(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'])
  objeto(3, [
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO_PT} ${ALTO_PT}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  ])
  objeto(4, [
    `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${datos.length} >>\nstream\n`,
    datos,
    '\nendstream',
  ])
  objeto(5, [`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`])
  objeto(6, [`<< /Title (${textoPdf(titulo)}) /Producer (VidrioSystem) >>`])

  const inicioXref = largo
  poner(`xref\n0 7\n0000000000 65535 f \n`)
  for (let n = 1; n <= 6; n++) poner(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  poner(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`)

  return new Blob(partes as BlobPart[], { type: 'application/pdf' })
}
