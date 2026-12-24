import { avisoLegalHtml, escapar, membreteCss, membreteHtml, paginaCss, papelCss } from '@/lib/documentos'
import { abrirYImprimir } from '@/lib/imprimirCotizacion'
import { TIPO_MOVIMIENTO_EMPLEADO, etiquetaQuincena } from '@/lib/quincenas'
import { formatCOP, formatFecha, formatFechaHora } from '@/lib/utils'
import type {
  ConfiguracionEmpresa,
  Empleado,
  EmpleadoLiquidacion,
  EmpleadoMovimiento,
  FormaPagoLiquidacion,
} from '@/types/database'

/**
 * Comprobante de la quincena para el trabajador: qué se le pagó, qué se le
 * descontó y el neto, con espacio para su firma.
 */

export interface ContextoLiquidacion {
  empresa: ConfiguracionEmpresa | null | undefined
  /** Data URI del logo (ver useLogoEmpresaDataUri). */
  logo: string | null | undefined
}

const FORMA_PAGO: Record<FormaPagoLiquidacion, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  por_fuera: 'Pagado por fuera de caja',
}

const css = `
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,Helvetica,sans-serif;font-size:10.5px;line-height:1.35;color:#1d1d1f;padding:1cm;
      -webkit-print-color-adjust:exact;print-color-adjust:exact}
${membreteCss}
    .datos{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 16px;margin-bottom:10px}
    .datos dt{color:#6e6e73;font-size:9px}
    .datos dd{font-weight:600}
    table{width:100%;border-collapse:collapse}
    th{text-align:left;padding:4px 6px;font-size:8.5px;text-transform:uppercase;letter-spacing:.05em;
      background:#f5f5f7;color:#6e6e73;font-weight:600;border-bottom:1px solid #d2d2d7}
    td{padding:4px 6px;border-bottom:1px solid #e8e8ed;vertical-align:top}
    .r{text-align:right;white-space:nowrap}
    .dim{color:#6e6e73;font-size:9px}
    .sub td{font-weight:600;background:#f5f5f7}
    .total td{font-weight:700;font-size:12px;border-top:1px solid #86868b;border-bottom:1px solid #86868b}
    .firmas{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:40px}
    .firma{border-top:1px solid #86868b;padding-top:4px;font-size:9.5px}
    .firma b{display:block;font-size:10.5px}
`

function fila(m: EmpleadoMovimiento) {
  const aFavor = TIPO_MOVIMIENTO_EMPLEADO[m.tipo].aFavor
  const detalle = m.horas != null && m.tarifa != null
    ? ` <span class="dim">(${m.horas} h × ${formatCOP(m.tarifa)})</span>` : ''
  return `<tr>
    <td>${escapar(TIPO_MOVIMIENTO_EMPLEADO[m.tipo].label)}</td>
    <td>${escapar(m.concepto)}${detalle}</td>
    <td class="r">${aFavor ? formatCOP(m.monto) : ''}</td>
    <td class="r">${aFavor ? '' : formatCOP(m.monto)}</td>
  </tr>`
}

export function htmlLiquidacion(
  empleado: Empleado,
  liquidacion: EmpleadoLiquidacion,
  movimientos: EmpleadoMovimiento[],
  ctx: ContextoLiquidacion,
) {
  const vivos = movimientos
    .filter((m) => !m.anulado_at && m.liquidacion_id === liquidacion.id)
    // Primero lo que se le paga, después los descuentos.
    .sort((a, b) =>
      Number(TIPO_MOVIMIENTO_EMPLEADO[b.tipo].aFavor) - Number(TIPO_MOVIMIENTO_EMPLEADO[a.tipo].aFavor)
      || a.created_at.localeCompare(b.created_at))

  const neto = Number(liquidacion.neto)
  const filaNeto = neto >= 0
    ? `<tr class="total"><td colspan="3">Neto pagado</td><td class="r">${formatCOP(neto)}</td></tr>`
    : `<tr class="total"><td colspan="3">Queda debiendo (pasa a la quincena siguiente)</td><td class="r">${formatCOP(-neto)}</td></tr>`

  const cuerpo = `
  ${membreteHtml(ctx.empresa, ctx.logo, {
    titulo: 'Liquidación de quincena',
    numero: etiquetaQuincena(liquidacion.quincena),
    fecha: `Liquidada el ${formatFecha(liquidacion.created_at)}`,
  })}
  <dl class="datos">
    <div><dt>Trabajador</dt><dd>${escapar(empleado.nombre)}</dd></div>
    <div><dt>Documento</dt><dd>${escapar(empleado.documento ?? '—')}</dd></div>
    <div><dt>Cargo</dt><dd>${escapar(empleado.cargo ?? '—')}</dd></div>
    <div><dt>Forma de pago</dt><dd>${FORMA_PAGO[liquidacion.forma_pago]}</dd></div>
  </dl>
  <table>
    <thead><tr><th>Tipo</th><th>Concepto</th><th class="r">Devengado</th><th class="r">Descuento</th></tr></thead>
    <tbody>
      ${vivos.map(fila).join('')}
      <tr class="sub"><td colspan="2">Totales</td>
        <td class="r">${formatCOP(liquidacion.total_a_favor)}</td>
        <td class="r">${formatCOP(liquidacion.total_en_contra)}</td></tr>
      ${filaNeto}
    </tbody>
  </table>
  <div class="firmas">
    <div class="firma"><b>${escapar(empleado.nombre)}</b>Recibí conforme</div>
    <div class="firma"><b>&nbsp;</b>Entregó</div>
  </div>
  <p class="dim" style="margin-top:14px">Impreso el ${formatFechaHora(new Date().toISOString())}</p>`

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>Liquidación ${escapar(empleado.nombre)} ${escapar(etiquetaQuincena(liquidacion.quincena))}</title>
  <style>${css}${papelCss}${paginaCss({ pie: `Liquidación ${empleado.nombre} · ${etiquetaQuincena(liquidacion.quincena)}`, margen: '1cm' })}
  </style>
</head>
<body>
${cuerpo}
${avisoLegalHtml('interno')}
</body>
</html>`
}

export function imprimirLiquidacion(
  empleado: Empleado,
  liquidacion: EmpleadoLiquidacion,
  movimientos: EmpleadoMovimiento[],
  ctx: ContextoLiquidacion,
) {
  abrirYImprimir(htmlLiquidacion(empleado, liquidacion, movimientos, ctx))
}
