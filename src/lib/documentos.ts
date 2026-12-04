import type { ConfiguracionEmpresa } from '@/types/database'

/**
 * Los documentos se arman como strings de HTML que se escriben en una ventana nueva, asi
 * que todo texto que venga de la base de datos tiene que pasar por aqui antes de entrar
 * al markup.
 */
export const escapar = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Nombre a mostrar cuando la fila de configuracion todavia no cargo. */
export const nombreEmpresa = (empresa?: ConfiguracionEmpresa | null) => empresa?.nombre ?? ''

export const membreteCss = `
    .membrete{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;
      padding-bottom:12px;border-bottom:1px solid #d2d2d7;margin-bottom:16px}
    .emisor{display:flex;align-items:flex-start;gap:12px}
    /* Alto fijo y object-fit: un logo apaisado y uno cuadrado ocupan lo mismo y el
       membrete no cambia de alto segun el archivo que suba cada vidrieria. */
    .emisor img{max-height:56px;max-width:190px;object-fit:contain}
    .marca{font-size:17px;font-weight:700;letter-spacing:-.01em}
    .marca span{display:block;font-size:10px;font-weight:400;color:#6e6e73;letter-spacing:0}
    .marca .contacto{font-size:9px;color:#6e6e73;line-height:1.45;margin-top:3px}
    .doc{text-align:right}
    .doc h1{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:#6e6e73}
    .doc .numero{font-size:17px;font-weight:700}
    .doc .fecha{font-size:10px;color:#6e6e73}`

interface DatosDocumento {
  titulo: string
  numero: string
  fecha: string
}

/**
 * Membrete con el logo y los datos de la empresa a la izquierda y la identificacion del
 * documento a la derecha.
 *
 * `logo` es un data URI, no una URL: ver `useLogoEmpresaDataUri`. Si no hay logo ni datos
 * de contacto, el bloque queda igual que cuando la marca estaba escrita en el codigo.
 */
export function membreteHtml(
  empresa: ConfiguracionEmpresa | null | undefined,
  logo: string | null | undefined,
  { titulo, numero, fecha }: DatosDocumento,
) {
  const logoHtml = logo ? `<img src="${logo}" alt=""/>` : ''

  const direccion = [empresa?.direccion, empresa?.ciudad].filter(Boolean).join(', ')
  const contacto = [
    empresa?.nit ? `NIT ${empresa.nit}` : null,
    direccion || null,
    empresa?.telefono ? `Tel. ${empresa.telefono}` : null,
    empresa?.email ?? null,
  ].filter((linea): linea is string => !!linea)

  const contactoHtml = contacto.length === 0 ? '' :
    `<div class="contacto">${contacto.map(escapar).join(' · ')}</div>`

  const eslogan = empresa?.eslogan ? `<span>${escapar(empresa.eslogan)}</span>` : ''

  return `<div class="membrete">
    <div class="emisor">
      ${logoHtml}
      <div class="marca">${escapar(empresa?.nombre ?? '')}${eslogan}${contactoHtml}</div>
    </div>
    <div class="doc">
      <h1>${escapar(titulo)}</h1>
      <div class="numero">${escapar(numero)}</div>
      <div class="fecha">${escapar(fecha)}</div>
    </div>
  </div>`
}

// ── Papel ────────────────────────────────────────────────────────────────────
// Todos los documentos impresos comparten la misma tinta: grafito en vez de negro puro y
// filetes grises finos (#86868b los fuertes, #d2d2d7 los medios, #e8e8ed los suaves),
// como el comprobante del panel. Se agrega DESPUÉS del CSS propio de cada documento.

const LETRA = `-apple-system,'Segoe UI',Helvetica,Arial,sans-serif`

export const papelCss = `
    body{font-family:${LETRA};color:#1d1d1f;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .caja,.saldo,.observacion,.detalle .eleccion{border-radius:6px}
    .resultado{border-radius:6px;overflow:hidden}
    .aviso-legal{margin-top:14px;padding-top:6px;border-top:1px solid #e8e8ed;text-align:center;
      font-size:8.5px;color:#86868b;letter-spacing:.01em;page-break-inside:avoid}`

/** Texto dentro de un `content:"…"` de CSS. */
const textoCss = (texto: string) => `"${texto.replace(/["\\]/g, '\\$&').replace(/\n/g, ' ')}"`

interface Pagina {
  /** Abajo a la izquierda de cada hoja: el documento y su número. */
  pie: string
  /** `size` de @page: letter, «21.6cm 14cm» (media carta)… */
  tamano?: string
  margen?: string
}

/**
 * Hoja del documento con pie propio: «Cuenta de cobro CC-0005» a la izquierda y
 * «Página 1 de 2» a la derecha. Al definir sus propios márgenes con contenido, Chrome
 * (131+) y Edge dejan de imprimir los suyos: la fecha, el título y «about:blank».
 * Sin @page al imprimir, el padding del body solo se ve en pantalla (y en la imagen PNG).
 */
export function paginaCss({ pie, tamano = 'letter', margen = '1.3cm' }: Pagina) {
  const letra = `font-family:${LETRA};font-size:8px;color:#86868b`
  return `
    @page{size:${tamano};margin:${margen} ${margen} 1.5cm;
      @top-left{content:""}
      @top-center{content:""}
      @top-right{content:""}
      @bottom-left{content:${textoCss(pie)};${letra}}
      @bottom-center{content:""}
      @bottom-right{content:"Página " counter(page) " de " counter(pages);${letra}}
    }
    @media print{body{padding:0}}`
}

/**
 * Nota al final del documento. Va en el cuerpo (no en el pie de la hoja) para que salga
 * también en la imagen PNG que se manda por WhatsApp y en navegadores sin pie propio.
 */
export function avisoLegalHtml(tipo: 'comercial' | 'interno') {
  const texto = tipo === 'comercial'
    ? 'Este documento no es una factura electrónica de venta.'
    : 'Documento interno de control. No es una factura electrónica de venta.'
  return `<p class="aviso-legal">${texto}</p>`
}
