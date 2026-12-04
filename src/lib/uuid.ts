/**
 * UUID v4. `crypto.randomUUID` solo existe en páginas seguras (https o localhost) y en
 * iOS 15.4 o más nuevo: abriendo la app por http://192.168.x.x desde el celular no está y
 * la página se caía. `crypto.getRandomValues` sí está en cualquier página.
 */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40 // versión 4
  b[8] = (b[8] & 0x3f) | 0x80 // variante RFC 4122
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
