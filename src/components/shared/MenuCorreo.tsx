import type { ReactNode } from 'react'
import { Copy, Mail } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/hooks/useToast'

const UA = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const ES_IOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/i.test(UA) && typeof document !== 'undefined' && 'ontouchend' in document)
const ES_CELULAR = ES_IOS || /Android|Mobile/i.test(UA)

/**
 * Formas de escribirle a un correo. `mailto:` solo sirve si el aparato tiene una app
 * de correo configurada (en un PC sin Outlook no pasa nada), así que se ofrecen varias:
 * - Computador: Gmail y Outlook en el navegador (sus enlaces de redacción solo llenan
 *   el destinatario en escritorio), la app de correo y copiar.
 * - Celular: la app de correo (en Android suele ser Gmail), Gmail en iPhone
 *   (`googlegmail://`, no oficial) y copiar.
 */
function opciones(email: string) {
  const to = encodeURIComponent(email)
  const app = { nombre: 'App de correo', href: `mailto:${email}`, externo: false }
  if (ES_CELULAR) {
    return [
      app,
      ...(ES_IOS ? [{ nombre: 'Gmail', href: `googlegmail:///co?to=${to}`, externo: false }] : []),
    ]
  }
  return [
    { nombre: 'Gmail', href: `https://mail.google.com/mail/?view=cm&fs=1&to=${to}`, externo: true },
    { nombre: 'Outlook', href: `https://outlook.live.com/mail/0/deeplink/compose?to=${to}`, externo: true },
    app,
  ]
}

/** Copia al portapapeles. Sin https (la app abierta por IP en el celular) no hay
 * `navigator.clipboard`: se usa el método viejo con un textarea temporal. */
async function copiarTexto(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = texto
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

/** Menú «Escribir con…» sobre el elemento que se le pase (el botón de Correo). */
export function MenuCorreo({ email, children }: { email: string; children: ReactNode }) {
  const { toast } = useToast()

  const copiar = async () => {
    if (await copiarTexto(email)) toast({ title: 'Correo copiado', description: email, variant: 'success' })
    else toast({ title: 'No se pudo copiar', description: email })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {opciones(email).map((o) => (
          <DropdownMenuItem key={o.nombre} asChild>
            <a href={o.href} {...(o.externo ? { target: '_blank', rel: 'noreferrer' } : {})}>
              <Mail className="mr-2 h-4 w-4" />
              {o.nombre}
            </a>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={copiar}>
          <Copy className="mr-2 h-4 w-4" />
          Copiar correo
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
