import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast'

const ICONOS = {
  success: { icono: CheckCircle2, clase: 'text-[#34c759]' },
  destructive: { icono: AlertCircle, clase: 'text-[#ff3b30]' },
  default: { icono: Info, clase: 'text-[#0071e3]' },
} as const

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        const { icono: Icono, clase } = ICONOS[props.variant ?? 'default']
        return (
          <Toast key={id} {...props}>
            <div className="flex min-w-0 items-start gap-3">
              <Icono aria-hidden className={cn('aviso-icono mt-0.5 hidden h-5 w-5 shrink-0', clase)} />
              <div className="grid gap-1">
                {title && <ToastTitle>{title}</ToastTitle>}
                {description && <ToastDescription>{description}</ToastDescription>}
              </div>
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
