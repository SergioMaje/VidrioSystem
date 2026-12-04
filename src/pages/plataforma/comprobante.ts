import { escapar } from '@/lib/documentos'
import { numeroALetras } from '@/lib/numeroALetras'
import { ANCHO_CARTA_PX, descargarBlob, htmlAPng } from '@/lib/htmlAImagen'
import { pdfDesdeJpeg } from '@/lib/pdfDesdeImagen'
import { formatCOP } from '@/lib/utils'
import type { ComprobantePago } from '@/types/database'
import { fechaCorta, fechaHoraCorta } from './fechas'
import { nombrePlan } from './negocio'

/**
 * Comprobante de pago de una vidriería a VidrioSystem: documento formal en carta, para
 * imprimir o descargar como PDF. Lo emite VidrioSystem; no es factura electrónica.
 */

const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })

export const numeroComprobante = (n: number) => `N.º ${String(n).padStart(5, '0')}`

export const periodoPago = (c: Pick<ComprobantePago, 'cubre_desde' | 'cubre_hasta'>) =>
  c.cubre_desde ? `${fechaCorta(c.cubre_desde)} – ${fechaCorta(c.cubre_hasta)}` : `Hasta ${fechaCorta(c.cubre_hasta)}`

const nombreArchivo = (c: ComprobantePago) =>
  `comprobante-${String(c.numero).padStart(5, '0')}-${c.empresa_nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`

const LOGO = `<svg width="34" height="34" viewBox="0 0 34 34" xmlns="http://www.w3.org/2000/svg"><rect width="34" height="34" rx="8" fill="#0071e3"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"><path d="M17 8 7 13l10 5 10-5-10-5Z"/><path d="m7 18 10 5 10-5"/><path d="m7 22.5 10 5 10-5" opacity=".7"/></g></svg>`

const css = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Segoe UI',-apple-system,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.45;color:#1d1d1f;
    background:#fff;padding:56px 60px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .cab{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:22px;border-bottom:1px solid #d2d2d7}
  .marca{display:flex;gap:12px;align-items:center}
  .marca b{display:block;font-size:19px;letter-spacing:-.01em}
  .marca span{font-size:11px;color:#6e6e73}
  .doc{text-align:right}
  .doc small{display:block;font-size:10px;font-weight:600;letter-spacing:.12em;color:#6e6e73;text-transform:uppercase}
  .doc b{display:block;font-size:22px;letter-spacing:-.01em;margin-top:2px}
  .doc span{font-size:11px;color:#6e6e73}
  .monto{display:flex;justify-content:space-between;align-items:center;margin:26px 0;padding:20px 24px;border-radius:12px;background:#f5f5f7}
  .monto small{display:block;font-size:11px;color:#6e6e73}
  .monto b{display:block;font-size:30px;letter-spacing:-.02em;margin-top:2px}
  .monto em{display:block;font-style:normal;font-size:11px;color:#424245;margin-top:2px}
  /* Sello de caucho: doble borde, tinta un poco transparente y ladeado, como en papel. */
  .sello{transform:rotate(-7deg);border:3px double #1e6f3a;border-radius:6px;padding:6px 18px 5px;color:#1e6f3a;
    text-align:center;opacity:.82;margin-right:8px}
  .sello b{display:block;font-size:21px;font-weight:800;letter-spacing:.22em;line-height:1.1;padding-left:.22em}
  .sello span{display:block;font-size:9.5px;font-weight:600;letter-spacing:.16em;border-top:1px solid #1e6f3a;margin-top:3px;padding-top:2px}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-bottom:26px}
  h2{font-size:10px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#6e6e73;margin-bottom:8px}
  .nombre{font-size:14px;font-weight:600;margin-bottom:3px}
  .gris{color:#6e6e73}
  dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px}
  dt{color:#6e6e73}
  dd{font-weight:500;word-break:break-word}
  table{width:100%;border-collapse:collapse;margin-bottom:8px}
  th{font-size:10px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#6e6e73;text-align:left;padding:0 0 8px;border-bottom:1px solid #d2d2d7}
  td{padding:12px 0;border-bottom:1px solid #e8e8ed;vertical-align:top}
  .der{text-align:right}
  .total td{border-bottom:0;font-weight:700;font-size:14px;padding-top:12px}
  .pie{margin-top:40px;padding-top:16px;border-top:1px solid #d2d2d7;font-size:10.5px;color:#6e6e73;display:flex;justify-content:space-between;gap:24px}
  .pie p+p{margin-top:3px}
  .codigo{font-family:Consolas,'SF Mono',monospace;color:#1d1d1f;letter-spacing:.04em}
  /* Margen 0: así el navegador no imprime «about:blank» ni la fecha en los bordes. */
  @media print{@page{size:letter;margin:0}}`

export function htmlComprobante(c: ComprobantePago): string {
  const e = escapar
  const contacto = [
    c.nit && `NIT ${e(c.nit)}`,
    [c.direccion, c.ciudad].filter(Boolean).map((x) => e(x!)).join(', ') || null,
    c.telefono && e(c.telefono),
    c.email && e(c.email),
  ].filter(Boolean)

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante de pago ${numeroComprobante(c.numero)}</title><style>${css}</style></head><body>
  <div class="cab">
    <div class="marca">${LOGO}<div><b>VidrioSystem</b><span>Software para vidrierías · vidriosystem.co</span></div></div>
    <div class="doc"><small>Comprobante de pago</small><b>${numeroComprobante(c.numero)}</b><span>Expedido el ${fechaCorta(diaBogota.format(new Date(c.registrado_at)))}</span></div>
  </div>

  <div class="monto">
    <div><small>Valor recibido</small><b>${formatCOP(c.valor)}</b><em>Son ${e(numeroALetras(c.valor))} m/cte.</em></div>
    <div class="sello"><b>PAGADO</b><span>${fechaCorta(c.fecha).toUpperCase()}</span></div>
  </div>

  <div class="cols">
    <div>
      <h2>Recibido de</h2>
      <p class="nombre">${e(c.empresa_nombre)}</p>
      ${contacto.length ? contacto.map((x) => `<p class="gris">${x}</p>`).join('') : '<p class="gris">Sin datos fiscales registrados</p>'}
    </div>
    <div>
      <h2>Datos del pago</h2>
      <dl>
        <dt>Fecha del pago</dt><dd>${fechaCorta(c.fecha)}</dd>
        <dt>Medio</dt><dd>${e(c.metodo)}</dd>
        <dt>Referencia</dt><dd>${c.referencia ? e(c.referencia) : '—'}</dd>
      </dl>
    </div>
  </div>

  <table>
    <thead><tr><th>Concepto</th><th>Periodo</th><th class="der">Valor</th></tr></thead>
    <tbody>
      <tr>
        <td><b>Suscripción a VidrioSystem</b><br><span class="gris">Plan ${e(nombrePlan(c.plan).toLowerCase())} · ${formatCOP(c.valor_plan)} / ${c.plan === 'anual' ? 'año' : 'mes'}</span></td>
        <td>${periodoPago(c)}</td>
        <td class="der">${formatCOP(c.valor)}</td>
      </tr>
      <tr class="total"><td colspan="2">Total pagado</td><td class="der">${formatCOP(c.valor)}</td></tr>
    </tbody>
  </table>
  <p class="gris">Próximo cobro: ${fechaCorta(c.cubre_hasta)}.</p>

  <div class="pie">
    <div>
      <p>Registrado por ${c.registrado_por_email ? e(c.registrado_por_email) : 'VidrioSystem'} el ${fechaHoraCorta(c.registrado_at)}</p>
      <p>Este comprobante certifica el pago recibido. No es una factura electrónica de venta.</p>
    </div>
  </div>
</body></html>`
}

export function imprimirComprobante(c: ComprobantePago) {
  const win = window.open('', '_blank')
  if (!win) throw new Error('El navegador bloqueó la ventana. Permite las ventanas emergentes e inténtalo de nuevo.')
  win.document.open()
  win.document.write(htmlComprobante(c))
  win.document.close()
  setTimeout(() => win.print(), 300)
}

export async function descargarComprobantePdf(c: ComprobantePago) {
  const jpeg = await htmlAPng(htmlComprobante(c), ANCHO_CARTA_PX, 2.5, 'image/jpeg')
  const pdf = await pdfDesdeJpeg(jpeg, `Comprobante de pago ${numeroComprobante(c.numero)} - ${c.empresa_nombre}`)
  descargarBlob(pdf, `${nombreArchivo(c)}.pdf`)
}
