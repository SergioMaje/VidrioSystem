// Regresión de la API de DB Factus en el SANDBOX. Cubre los puntos 1 a 13 de docs/DBFACTUS-PRUEBAS.md
// más algunos casos de control. Una petición a la vez, con 3,5 s de pausa. Gasta documentos de prueba.
// Uso: node scripts/dbfactus/regresion.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { exigirSandbox, llamar } from './dbf.mjs';

exigirSandbox();

const PAUSA_MS = 3500;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const leer = (n) => JSON.parse(readFileSync(new URL(`./casos/${n}.json`, import.meta.url), 'utf8'));

// Fecha y hora de hoy en Colombia (UTC-5, sin horario de verano).
const col = new Date(Date.now() - 5 * 3600e3).toISOString();
const hoy = col.slice(0, 10);
const hora = col.slice(11, 19);

const clon = (o) => JSON.parse(JSON.stringify(o));
function fechar(doc) {
  doc.date = hoy; doc.time = hora;
  if (doc.payment_form) doc.payment_form.payment_due_date = hoy;
  return doc;
}
const base = () => fechar(leer('01-valida'));
const totales = (v) => ({ line_extension_amount: v, tax_exclusive_amount: v, tax_inclusive_amount: v, payable_amount: v });
const linea0 = () => base().invoice_lines[0];

// ── Lectura de respuestas ───────────────────────────────────────────
function analizar(r) {
  let json = null;
  try { json = JSON.parse(r.texto); } catch { /* no es JSON */ }
  const doc = json?.documento ?? {};
  const qr = doc.qr ?? '';
  const campoQr = (k) => (qr.match(new RegExp(`${k}: *(\\S+)`)) ?? [])[1];
  return {
    ...r, json, doc, qr, esJson: /json/i.test(r.tipo) && json !== null,
    codigo: json?.error?.codigo, aprobado: doc.aprobado === true,
    mensaje: json?.error?.mensaje ?? doc.dian?.mensaje ?? '',
    valFac: campoQr('ValFac'), valOtroIm: campoQr('ValOtroIm'),
  };
}
const dosDecimales = (v) => typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v);

function resumen(a) {
  if (!a.esJson) return `HTTP ${a.status} · ${a.tipo.split(';')[0] || 'sin tipo'} · NO JSON: ${a.texto.slice(0, 90).replace(/\s+/g, ' ')}`;
  const extra = [a.codigo, a.aprobado ? 'aprobado' : null, a.doc.numero, a.valFac ? `ValFac ${a.valFac}` : null,
    a.valOtroIm ? `ValOtroIm ${a.valOtroIm}` : null, a.mensaje ? `"${a.mensaje.slice(0, 90)}"` : null].filter(Boolean);
  return `HTTP ${a.status} · ${extra.join(' · ')}`;
}

// ── Ejecución ───────────────────────────────────────────────────────
const resultados = [];
let primera = true;
async function caso({ nombre, punto, correcto, metodo = 'POST', ruta = '/facturas', cuerpo, crudo, headers, ok, omitir }) {
  const etiqueta = punto ? `[#${punto}] ${nombre}` : `[control] ${nombre}`;
  console.log(`\n${etiqueta}\n  lo correcto: ${correcto}`);
  if (omitir) {
    console.log(`  respondió:   (no se envió: ${omitir})\n  veredicto:   OMITIDO`);
    resultados.push({ nombre, punto, correcto, veredicto: 'OMITIDO', motivo: omitir });
    return null;
  }
  if (!primera) await esperar(PAUSA_MS);
  primera = false;
  const a = analizar(await llamar(metodo, ruta, { cuerpo, crudo, headers }));
  const bien = ok(a);
  const veredicto = bien ? (punto ? 'ARREGLADO' : 'OK') : (punto ? 'SIGUE IGUAL' : 'FALLA');
  console.log(`  respondió:   ${resumen(a)}\n  veredicto:   ${veredicto}`);
  resultados.push({
    nombre, punto, correcto, veredicto, status: a.status, ms: a.ms, tipo: a.tipo, codigo: a.codigo, aprobado: a.aprobado,
    numero: a.doc.numero, valFac: a.valFac, valOtroIm: a.valOtroIm, mensaje: a.mensaje, cuerpo_respuesta: a.texto.slice(0, 3000),
  });
  return a;
}

const es422 = (a) => a.status === 422;
const es422json = (a) => a.status === 422 && a.esJson;

console.log(`Regresión DB Factus (sandbox) · fecha ${hoy} ${hora} (Colombia)`);

// 0. Factura válida de referencia (da número y CUFE para las notas).
const factura = await caso({
  nombre: 'factura válida (referencia)', correcto: '201 aprobada, con número y CUFE',
  cuerpo: base(), ok: (a) => a.status === 201 && a.aprobado && !!a.doc.cufe,
});
const refOk = factura?.aprobado && factura.doc.cufe;
const ref = refOk ? { number: factura.doc.numero, uuid: factura.doc.cufe, issue_date: hoy } : null;
const sinRef = refOk ? undefined : 'la factura de referencia no salió aprobada';

const nota = (plantilla, extra = {}) => ({ ...fechar(leer(plantilla)), billing_reference: ref, ...extra });

// #1 monto enorme
await caso({
  nombre: 'monto de 1e15', punto: 1, correcto: '422 datos_invalidos en JSON, sin detalles internos (PDO/SQLSTATE)',
  cuerpo: (() => {
    const f = base(); const v = '1000000000000000.00';
    f.invoice_lines = [{ ...linea0(), invoiced_quantity: '1', price_amount: v, line_extension_amount: v }];
    delete f.invoice_lines[0].tax_totals; delete f.tax_totals;
    f.legal_monetary_totals = { ...totales(v), tax_exclusive_amount: '0.00' };
    return f;
  })(),
  ok: (a) => es422json(a) && !/PDOException|SQLSTATE/i.test(a.texto),
});

// #2 nota crédito por más que la factura
await caso({
  nombre: 'nota crédito por $1.190.000 sobre factura de $160.650', punto: 2, correcto: '422: no puede superar el saldo de la factura',
  ruta: '/notas-credito', omitir: sinRef,
  cuerpo: ref && (() => {
    const l = { ...linea0(), invoiced_quantity: '20', line_extension_amount: '1000000.00', tax_totals: [{ tax_id: 1, tax_amount: '190000.00', taxable_amount: '1000000.00', percent: '19.00' }] };
    return nota('20-nota-credito-anulacion', {
      discrepancyresponsecode: 1, discrepancyresponsedescription: 'Devolución', number: 9,
      legal_monetary_totals: { line_extension_amount: '1000000.00', tax_exclusive_amount: '1000000.00', tax_inclusive_amount: '1190000.00', payable_amount: '1190000.00' },
      tax_totals: [{ tax_id: 1, tax_amount: '190000.00', percent: '19.00', taxable_amount: '1000000.00' }], credit_note_lines: [l],
    });
  })(),
  ok: es422,
});

// Control: anulación total legítima (también da la NC que necesita el punto 4).
const anulacion = await caso({
  nombre: 'nota crédito de anulación total', correcto: '201 aprobada', ruta: '/notas-credito', omitir: sinRef,
  cuerpo: ref && nota('20-nota-credito-anulacion'), ok: (a) => a.status === 201 && a.aprobado,
});

// #3 segunda anulación
await caso({
  nombre: 'segunda anulación total de la misma factura', punto: 3, correcto: '422 (la factura ya quedó en cero)',
  ruta: '/notas-credito', omitir: sinRef ?? (anulacion?.aprobado ? undefined : 'la primera anulación no salió aprobada'),
  cuerpo: ref && nota('20-nota-credito-anulacion', { number: 2 }), ok: es422,
});

// #4 nota débito sobre una nota crédito
await caso({
  nombre: 'nota débito que referencia una nota crédito', punto: 4, correcto: '422: la nota débito solo referencia facturas',
  ruta: '/notas-debito', omitir: anulacion?.aprobado ? undefined : 'no hay nota crédito aprobada para referenciar',
  cuerpo: anulacion?.aprobado && nota('22-nota-debito', { billing_reference: { number: anulacion.doc.numero, uuid: anulacion.doc.cufe, issue_date: hoy } }),
  ok: es422,
});

// #5 emojis y caracteres de control
await caso({
  nombre: 'emoji y caracteres de control en notes', punto: 5, correcto: '201 limpiando, o 422 con mensaje claro (no «Server Error»)',
  cuerpo: { ...base(), notes: 'Obra 🏗️ ventana 🪟\u0000\u0007 fin' },
  ok: (a) => (a.status === 201 && a.aprobado) || (a.status === 422 && a.esJson && !/^server error$/i.test(a.mensaje.trim())),
});

// #6 tres decimales
await caso({
  nombre: 'montos con 3 decimales', punto: 6, correcto: '422, o redondeo a 2 decimales (el QR no debe traer 3)',
  cuerpo: (() => {
    const f = base();
    f.invoice_lines = [{ ...linea0(), invoiced_quantity: '1', price_amount: '100000.005', line_extension_amount: '100000.005', tax_totals: [{ tax_id: 1, tax_amount: '19000.00', taxable_amount: '100000.005', percent: '19.00' }] }];
    f.tax_totals = [{ tax_id: 1, tax_amount: '19000.00', percent: '19.00', taxable_amount: '100000.005' }];
    f.legal_monetary_totals = { line_extension_amount: '100000.005', tax_exclusive_amount: '100000.005', tax_inclusive_amount: '119000.005', payable_amount: '119000.005' };
    return f;
  })(),
  ok: (a) => a.status === 422 || (a.status === 201 && dosDecimales(a.valFac)),
});

// #7 montos como número
await caso({
  nombre: 'montos como número y no como texto', punto: 7, correcto: '422, o normalizar a 2 decimales en el QR (ValFac 10000.00)',
  cuerpo: (() => {
    const f = base();
    f.invoice_lines = [{ ...linea0(), invoiced_quantity: '1', price_amount: '10000.00', line_extension_amount: '10000.00', tax_totals: [{ tax_id: 1, tax_amount: '1900.00', taxable_amount: '10000.00', percent: '19.00' }] }];
    f.tax_totals = [{ tax_id: 1, tax_amount: '1900.00', percent: '19.00', taxable_amount: '10000.00' }];
    f.legal_monetary_totals = { line_extension_amount: 10000, tax_exclusive_amount: 10000, tax_inclusive_amount: 11900, payable_amount: 11900 };
    return f;
  })(),
  ok: (a) => a.status === 422 || (a.status === 201 && dosDecimales(a.valFac)),
});

// #8 cantidad × precio ≠ valor de la línea
await caso({
  nombre: '3 × 50.000 con línea de 100.000', punto: 8, correcto: '422: cantidad × precio debe dar el valor de la línea',
  cuerpo: (() => {
    const f = base();
    f.invoice_lines = [{ ...linea0(), invoiced_quantity: '3', price_amount: '50000.00', line_extension_amount: '100000.00', tax_totals: [{ tax_id: 1, tax_amount: '19000.00', taxable_amount: '100000.00', percent: '19.00' }] }];
    f.tax_totals = [{ tax_id: 1, tax_amount: '19000.00', percent: '19.00', taxable_amount: '100000.00' }];
    f.legal_monetary_totals = { line_extension_amount: '100000.00', tax_exclusive_amount: '100000.00', tax_inclusive_amount: '119000.00', payable_amount: '119000.00' };
    return f;
  })(),
  ok: es422,
});

// #9 numeración en sandbox
await caso({ nombre: 'prefijo de 6 letras (ABCDEF)', punto: 9, correcto: '422 numeracion_invalida',
  cuerpo: { ...base(), prefix: 'ABCDEF' }, ok: es422 });
await caso({ nombre: 'number negativo (-5)', punto: 9, correcto: '422 numeracion_invalida',
  cuerpo: { ...base(), number: -5 }, ok: es422 });

// #10 (números consumidos por datos_invalidos) no se puede verificar desde fuera sin listar todo; ver informe.

// #11 listado con fechas inválidas
await caso({ nombre: 'listado con fechas al revés', punto: 11, correcto: '422', metodo: 'GET',
  ruta: '/documentos?desde=2026-12-31&hasta=2026-12-01', ok: es422 });
await caso({ nombre: 'listado con fechas no válidas (hoy/mañana)', punto: 11, correcto: '422', metodo: 'GET',
  ruta: '/documentos?' + new URLSearchParams({ desde: 'hoy', hasta: 'mañana' }), ok: es422 });

// #12 %00 en la ruta
await caso({ nombre: 'número de documento con %00', punto: 12, correcto: '400 en JSON (no HTML de nginx)', metodo: 'GET',
  ruta: `/documentos/${ref?.number ?? 'SETP990000001'}%00`, ok: (a) => a.status === 400 && a.esJson });

// #13 ValOtroIm en un rechazo por totales
await caso({
  nombre: 'totales descuadrados ($1.000 de más en payable)', punto: 13, correcto: '422 rechazado, con ValOtroIm 0 en el QR (la diferencia no es «otros impuestos»)',
  cuerpo: (() => {
    const f = base();
    f.invoice_lines = [f.invoice_lines[0]];
    f.tax_totals = [{ tax_id: 1, tax_amount: '19000.00', percent: '19.00', taxable_amount: '100000.00' }];
    f.legal_monetary_totals = { line_extension_amount: '100000.00', tax_exclusive_amount: '100000.00', tax_inclusive_amount: '119000.00', payable_amount: '120000.00' };
    return f;
  })(),
  ok: (a) => a.status === 422 && !!a.qr && Number(a.valOtroIm) === 0,
});

// ── Controles: lo que ya funcionaba y no debe romperse ──────────────
await caso({ nombre: 'DV de NIT erróneo', correcto: '422 datos_invalidos', cuerpo: (() => { const f = base(); f.customer.dv = '3'; return f; })(), ok: (a) => es422json(a) && a.codigo === 'datos_invalidos' });
await caso({ nombre: 'factura sin cliente', correcto: '422 datos_invalidos', cuerpo: (() => { const f = base(); delete f.customer; return f; })(), ok: (a) => es422json(a) });
await caso({ nombre: 'correo del cliente inválido', correcto: '422', cuerpo: (() => { const f = base(); f.customer.email = 'esto-no-es-correo'; return f; })(), ok: es422json });
await caso({ nombre: 'hora inválida 25:61:00', correcto: '422', cuerpo: { ...base(), time: '25:61:00' }, ok: es422json });
await caso({ nombre: 'fecha futura', correcto: '422 (la DIAN no acepta fechas futuras)', cuerpo: (() => { const f = base(); f.date = '2027-03-01'; f.payment_form.payment_due_date = '2027-03-01'; return f; })(), ok: es422 });
await caso({ nombre: 'JSON roto', correcto: '400 json_invalido', crudo: '{"number": 1, "prefix": ', ok: (a) => a.status === 400 && a.esJson });
await caso({ nombre: 'cuerpo que es una lista', correcto: '400 json_invalido', cuerpo: [base()], ok: (a) => a.status === 400 && a.esJson });
await caso({ nombre: 'cuerpo de 1,2 MB', correcto: '413', cuerpo: { ...base(), notes: 'x'.repeat(1_200_000) }, ok: (a) => a.status === 413 });
await caso({ nombre: 'PUT a /facturas', correcto: '405', metodo: 'PUT', cuerpo: base(), ok: (a) => a.status === 405 });
await caso({ nombre: 'llave alterada', correcto: '401', metodo: 'GET', ruta: '/cuenta',
  headers: { Authorization: 'Bearer dbf_test_' + 'x'.repeat(48) }, ok: (a) => a.status === 401 });
await caso({ nombre: 'HTML y comillas en nombre y notas', correcto: '201 aprobada (texto normal)',
  cuerpo: (() => { const f = base(); f.notes = '<b>negrita</b> "comillas" & ampersand'; f.customer.name = 'CLIENTE <b>HTML</b> & "CIA"'; return f; })(), ok: (a) => a.status === 201 && a.aprobado });
await caso({ nombre: 'número de documento en minúsculas', correcto: '200 (mismo documento)', metodo: 'GET',
  ruta: `/documentos/${(ref?.number ?? 'SETP990000001').toLowerCase()}`, omitir: sinRef, ok: (a) => a.status === 200 });
await caso({ nombre: 'archivo de tipo desconocido', correcto: '404 en JSON', metodo: 'GET',
  ruta: `/documentos/${ref?.number ?? 'SETP990000001'}/zip`, omitir: sinRef, ok: (a) => a.status === 404 && a.esJson });
await caso({ nombre: 'PDF del documento aprobado', correcto: '200 con Content-Disposition', metodo: 'GET',
  ruta: `/documentos/${ref?.number ?? 'SETP990000001'}/pdf`, omitir: sinRef, ok: (a) => a.status === 200 && /pdf/i.test(a.tipo) });

// ── Resumen ─────────────────────────────────────────────────────────
const cuenta = (v) => resultados.filter((r) => r.veredicto === v).length;
const conocidos = resultados.filter((r) => r.punto);
const siguen = conocidos.filter((r) => r.veredicto === 'SIGUE IGUAL');
console.log('\n══ RESUMEN ══');
for (const r of resultados) console.log(`  ${r.veredicto.padEnd(11)} ${r.punto ? `#${String(r.punto).padEnd(2)}` : 'ctl'} ${r.nombre}`);
console.log(`\nPuntos del informe: ${conocidos.length} casos · ${cuenta('ARREGLADO')} arreglados · ${siguen.length} siguen igual`
  + ` · controles: ${cuenta('OK')} OK, ${cuenta('FALLA')} fallan · omitidos: ${cuenta('OMITIDO')}`);

const dir = new URL('./salida/', import.meta.url);
mkdirSync(dir, { recursive: true });
const archivo = new URL(`regresion-${hoy}-${hora.replace(/:/g, '')}.json`, dir);
writeFileSync(archivo, JSON.stringify({ fecha: `${hoy} ${hora}`, resultados }, null, 1));
console.log(`Detalle: scripts/dbfactus/salida/${archivo.pathname.split('/').pop()}`);
process.exitCode = siguen.length || cuenta('FALLA') || cuenta('OMITIDO') ? 1 : 0;
