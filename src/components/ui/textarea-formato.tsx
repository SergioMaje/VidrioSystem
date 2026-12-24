import * as React from 'react'
import { alternarNegrita } from '@/lib/formatoTexto'
import { cn } from '@/lib/utils'

export type TextareaFormatoProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>

/**
 * Cambia `[desde, hasta)` del cuadro por `texto` como si el usuario lo hubiera
 * escrito: dispara `input`, así lo ven tanto un `value`/`onChange` controlado
 * como `register` de react-hook-form, y Ctrl+Z lo deshace.
 */
function reemplazar(el: HTMLTextAreaElement, desde: number, hasta: number, texto: string) {
  el.focus()
  el.setSelectionRange(desde, hasta)
  // execCommand está en desuso pero es lo único que deja el cambio en el historial de deshacer.
  const hecho = texto !== '' && document.execCommand?.('insertText', false, texto)
  if (hecho && el.value.slice(desde, desde + texto.length) === texto) return
  const nuevo = el.value.slice(0, desde) + texto + el.value.slice(hasta)
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, nuevo)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Cuadro de texto con negrita: botón N arriba a la derecha y Ctrl+B (⌘B en Mac).
 * Guarda `**texto**`; los documentos y las pantallas de detalle lo pintan en
 * negrita con `textoConFormatoHtml` / `TextoConFormato`.
 */
const TextareaFormato = React.forwardRef<HTMLTextAreaElement, TextareaFormatoProps>(
  ({ className, onKeyDown, disabled, ...props }, ref) => {
    const interno = React.useRef<HTMLTextAreaElement | null>(null)

    const unirRef = React.useCallback(
      (el: HTMLTextAreaElement | null) => {
        interno.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      },
      [ref]
    )

    const negrita = () => {
      const el = interno.current
      if (!el || el.disabled || el.readOnly) return
      const cambio = alternarNegrita(el.value, el.selectionStart, el.selectionEnd)
      reemplazar(el, cambio.desde, cambio.hasta, cambio.texto)
      el.setSelectionRange(cambio.selInicio, cambio.selFin)
    }

    return (
      <div className="relative">
        <textarea
          ref={unirRef}
          disabled={disabled}
          className={cn(className, 'pr-10')}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
              // En Firefox Ctrl+B abre los marcadores.
              e.preventDefault()
              negrita()
              return
            }
            onKeyDown?.(e)
          }}
          {...props}
        />
        <button
          type="button"
          aria-label="Negrita"
          title="Negrita (Ctrl+B)"
          disabled={disabled}
          // Sin robar el foco: la selección del cuadro tiene que seguir ahí.
          onMouseDown={(e) => e.preventDefault()}
          onClick={negrita}
          className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[13px] font-bold text-gris-700 transition-colors hover:bg-gris-900/[0.06] hover:text-gris-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apple-azul/40 disabled:pointer-events-none disabled:opacity-45"
        >
          N
        </button>
      </div>
    )
  }
)
TextareaFormato.displayName = 'TextareaFormato'

export { TextareaFormato }
