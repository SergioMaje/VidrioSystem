// Cliente mínimo para la API de DB Factus (SOLO sandbox).
// Lee la llave de supabase/functions/.env (o de la variable DBFACTUS_LLAVE) y NUNCA la imprime.
// Uso: node scripts/dbfactus/dbf.mjs <METODO> <ruta> [archivo.json] [--raw salida]
//      node scripts/dbfactus/dbf.mjs CHECK
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BASE = 'https://dbfactus.com/api/v1';

function leerLlave() {
  if (process.env.DBFACTUS_LLAVE) return process.env.DBFACTUS_LLAVE.trim();
  try {
    const env = readFileSync(new URL('../../supabase/functions/.env', import.meta.url), 'utf8');
    const linea = env.split(/\r?\n/).find((l) => l.startsWith('DBFACTUS_LLAVE='));
    return (linea ?? '').slice('DBFACTUS_LLAVE='.length).trim();
  } catch {
    return '';
  }
}

export const llave = leerLlave();
/** Reemplaza la llave por *** en cualquier texto. */
export const limpiar = (t) => (llave ? String(t).split(llave).join('***') : String(t));

/** Se niega a seguir si no hay llave de sandbox. */
export function exigirSandbox() {
  if (!llave.startsWith('dbf_test_')) {
    console.error('Falta DBFACTUS_LLAVE de sandbox (debe empezar por dbf_test_). Este script nunca corre contra producción.');
    process.exit(1);
  }
}

/** Una petición. Devuelve { status, tipo, disposicion, texto, ms }. La llave ya sale reemplazada por ***. */
export async function llamar(metodo, ruta, { cuerpo, crudo, headers } = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE + ruta, {
      method: metodo,
      headers: headers ?? { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
      body: crudo ?? (cuerpo === undefined ? undefined : JSON.stringify(cuerpo)),
      signal: AbortSignal.timeout(120_000),
    });
    return {
      status: res.status, ms: Date.now() - t0,
      tipo: res.headers.get('content-type') ?? '',
      disposicion: res.headers.get('content-disposition') ?? '',
      texto: limpiar(await res.text()),
    };
  } catch (e) {
    return { status: 'ERR', ms: Date.now() - t0, tipo: '', disposicion: '', texto: limpiar(String(e)) };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`))) {
  const [metodo = 'GET', ruta = '/cuenta', cuerpo, flag, salida] = process.argv.slice(2);
  if (metodo === 'CHECK') {
    console.log(`llave: ${llave ? "presente" : "falta"} · largo ${llave.length} · sandbox ${llave.startsWith('dbf_test_')}`);
    process.exit(0);
  }
  exigirSandbox();
  const t0 = Date.now();
  const res = await fetch(BASE + ruta, {
    method: metodo,
    headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
    body: cuerpo && cuerpo !== '-' ? readFileSync(cuerpo, 'utf8') : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  console.log(`${metodo} ${ruta} → HTTP ${res.status} · ${Date.now() - t0} ms · ${res.headers.get('content-type') ?? ''}`);
  if (flag === '--raw' && salida) {
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(salida, buf);
    console.log(`guardado ${salida} (${buf.length} bytes)`);
  } else {
    console.log(limpiar(await res.text()).slice(0, 6000));
  }
}
