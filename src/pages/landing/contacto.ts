/**
 * WhatsApp que recibe las demostraciones, con indicativo y sin signos: '573001234567'.
 * Mientras esté vacío, los botones que escriben por WhatsApp no aparecen en ninguna parte.
 */
const WHATSAPP = ''

export function enlaceWhatsApp(texto: string): string | null {
  return WHATSAPP ? `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}` : null
}
