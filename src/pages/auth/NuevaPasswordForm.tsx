import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Check, Eye, EyeOff, Loader2, Mail } from 'lucide-react'
import { CodigoInput } from '@/components/shared/CodigoInput'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'

export const MIN_PASSWORD = 8
const MAX_PASSWORD = 72 // límite de bcrypt: más allá se ignora

/**
 * Reglas de la contraseña nueva. Las dos primeras las exige también Supabase Auth
 * (config.toml: minimum_password_length y password_requirements); las otras solo la app.
 */
function reglas(password: string, correo: string | undefined, actual: string) {
  const usuarioCorreo = (correo ?? '').split('@')[0].toLowerCase()
  return [
    { ok: password.length >= MIN_PASSWORD, texto: `Al menos ${MIN_PASSWORD} caracteres` },
    { ok: /[a-zA-Z]/.test(password) && /\d/.test(password), texto: 'Letras y números' },
    {
      ok: password.length > 0 && !(usuarioCorreo.length >= 3 && password.toLowerCase().includes(usuarioCorreo)),
      texto: 'Que no contenga tu correo',
    },
    ...(actual ? [{ ok: password.length > 0 && password !== actual, texto: 'Distinta de la actual' }] : []),
  ]
}

/** 0 a 4: largo y variedad. Solo orienta; las reglas de arriba son las que bloquean. */
function fortaleza(password: string): number {
  if (!password) return 0
  let puntos = 0
  if (password.length >= MIN_PASSWORD) puntos++
  if (password.length >= 12) puntos++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) puntos++
  if (/[^a-zA-Z0-9]/.test(password)) puntos++
  return Math.max(1, puntos)
}
const NIVELES = ['', 'Débil', 'Aceptable', 'Buena', 'Muy buena']

interface Form {
  actual: string
  password: string
  confirmar: string
}

/**
 * Pide la contraseña nueva dos veces y la guarda. Lo usan el cambio obligatorio del
 * primer ingreso (pide la temporal), el cambio voluntario del menú (pide la actual) y el
 * enlace de «olvidé mi contraseña» (no pide ninguna: el enlace del correo ya lo prueba).
 */
export function NuevaPasswordForm({
  textoBoton = 'Guardar contraseña',
  pedirActual,
  pedirCodigo,
  onListo,
  className,
  claseBoton,
}: {
  textoBoton?: string
  /** Etiqueta del campo de la contraseña actual; sin ella no se pide. */
  pedirActual?: string
  /** Antes de guardar, envía un código al correo y lo pide (cambio voluntario). */
  pedirCodigo?: boolean
  onListo: () => void
  className?: string
  /** Clases extra del botón (el panel de la plataforma lo usa oscuro). */
  claseBoton?: string
}) {
  const { cambiarPassword, enviarCodigoPassword, verificarCodigoPassword, user } = useAuth()
  const [error, setError] = useState<string | null>(null)
  // Segundo paso: el código del correo. `datos` guarda lo escrito en el primero.
  const [datos, setDatos] = useState<Form | null>(null)
  const [codigo, setCodigo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [reenviarEn, setReenviarEn] = useState(0)
  // Código ya comprobado: si solo falló la contraseña actual, no hay que pedir otro.
  const [codigoValido, setCodigoValido] = useState<string | null>(null)

  useEffect(() => {
    if (reenviarEn <= 0) return
    const t = setTimeout(() => setReenviarEn((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [reenviarEn])

  const schema = z
    .object({
      actual: pedirActual ? z.string().min(1, 'Escribe tu contraseña actual') : z.string(),
      password: z.string().max(MAX_PASSWORD, `Máximo ${MAX_PASSWORD} caracteres`),
      confirmar: z.string().min(1, 'Repite la contraseña nueva'),
    })
    .superRefine((d, ctx) => {
      if (reglas(d.password, user?.email, pedirActual ? d.actual : '').some((r) => !r.ok)) {
        ctx.addIssue({ code: 'custom', path: ['password'], message: 'La contraseña nueva no cumple todo lo de abajo' })
      }
      if (d.confirmar && d.password !== d.confirmar) {
        ctx.addIssue({ code: 'custom', path: ['confirmar'], message: 'No coincide con la contraseña nueva' })
      }
    })

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { actual: '', password: '', confirmar: '' },
  })
  const [actual, password, confirmar] = watch(['actual', 'password', 'confirmar'])
  const lista = reglas(password, user?.email, pedirActual ? actual : '')
  const nivel = fortaleza(password)

  const onSubmit = async (d: Form) => {
    setError(null)
    try {
      if (pedirCodigo && codigoValido) {
        await cambiarPassword(d.password, pedirActual ? d.actual : undefined, codigoValido)
        onListo()
        return
      }
      if (pedirCodigo) {
        await enviarCodigoPassword()
        setDatos(d)
        setCodigo('')
        setReenviarEn(60)
        return
      }
      await cambiarPassword(d.password, pedirActual ? d.actual : undefined)
      onListo()
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo cambiar la contraseña'
      if (mensaje.includes('código')) setCodigoValido(null)
      setError(mensaje)
    }
  }

  const confirmarCodigo = async (c = codigo) => {
    if (!datos || c.length !== 6 || guardando) return
    setError(null)
    setGuardando(true)
    try {
      await verificarCodigoPassword(c)
      setCodigoValido(c)
      await cambiarPassword(datos.password, pedirActual ? datos.actual : undefined, c)
      onListo()
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo cambiar la contraseña'
      // Si lo que falló fue la contraseña actual, se corrige en el primer paso.
      if (mensaje.includes('contraseña actual')) {
        setDatos(null)
        setError(`${mensaje}. Corrígela; el código del correo sigue sirviendo.`)
      } else {
        setCodigoValido(null)
        setError(mensaje)
      }
      setCodigo('')
    } finally {
      setGuardando(false)
    }
  }

  const reenviar = async () => {
    setError(null)
    try {
      await enviarCodigoPassword()
      setCodigo('')
      setReenviarEn(60)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el código')
    }
  }

  if (datos) {
    return (
      <div className={cn('space-y-5', className)}>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-apple-azul/10 text-apple-azul">
            <Mail className="h-5 w-5" />
          </span>
          <p className="text-sm leading-relaxed text-stone-600">
            Te enviamos un código de 6 dígitos a <strong className="font-medium text-stone-900">{user?.email}</strong>. Vale por
            15 minutos.
          </p>
        </div>
        <div>
          <Label htmlFor="codigo-correo" className="mb-2 block">
            Código del correo
          </Label>
          <CodigoInput id="codigo-correo" value={codigo} onChange={setCodigo} onCompleto={(c) => void confirmarCodigo(c)} disabled={guardando} error={!!error} />
        </div>
        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={() => {
              setDatos(null)
              setError(null)
            }}
            className="inline-flex items-center gap-1 text-stone-500 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Volver
          </button>
          <button
            type="button"
            onClick={() => void reenviar()}
            disabled={reenviarEn > 0}
            className="font-medium text-apple-azul hover:underline disabled:font-normal disabled:text-stone-400 disabled:no-underline"
          >
            {reenviarEn > 0 ? `Reenviar en ${reenviarEn} s` : 'Reenviar código'}
          </button>
        </div>
        <Button type="button" className={cn('w-full', claseBoton)} disabled={codigo.length !== 6 || guardando} onClick={() => void confirmarCodigo()}>
          {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Confirmar y cambiar
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={cn('space-y-5', className)} noValidate>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {pedirActual && (
        <Campo id="password-actual" etiqueta={pedirActual} error={errors.actual?.message}>
          <CampoClave id="password-actual" autoComplete="current-password" autoFocus registro={register('actual')} invalido={!!errors.actual} />
        </Campo>
      )}

      <Campo id="password-nueva" etiqueta="Contraseña nueva" error={errors.password?.message}>
        <CampoClave
          id="password-nueva"
          autoComplete="new-password"
          autoFocus={!pedirActual}
          registro={register('password')}
          invalido={!!errors.password}
          describe="reglas-password"
        />
        <div className="mt-2.5 flex items-center gap-3" aria-hidden={!password}>
          <div className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={cn(
                  'h-1 flex-1 rounded-full transition-colors',
                  i <= nivel ? (nivel <= 1 ? 'bg-red-500' : nivel === 2 ? 'bg-amber-500' : 'bg-emerald-600') : 'bg-stone-200'
                )}
              />
            ))}
          </div>
          <span className="w-20 text-right text-xs text-stone-500">{NIVELES[nivel]}</span>
        </div>
        <ul id="reglas-password" className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
          {lista.map((r) => (
            <li key={r.texto} className={cn('flex items-center gap-1.5', r.ok ? 'text-emerald-700' : 'text-stone-500')}>
              {r.ok ? <Check className="h-3.5 w-3.5" /> : <span className="mx-[5px] h-1 w-1 rounded-full bg-stone-400" />}
              {r.texto}
            </li>
          ))}
        </ul>
      </Campo>

      <Campo id="password-confirmar" etiqueta="Repite la contraseña nueva" error={errors.confirmar?.message}>
        <CampoClave id="password-confirmar" autoComplete="new-password" registro={register('confirmar')} invalido={!!errors.confirmar} />
        {!errors.confirmar && confirmar && confirmar === password && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Coinciden
          </p>
        )}
      </Campo>

      {pedirActual && (
        <p className="text-xs leading-relaxed text-stone-500">
          {pedirCodigo
            ? 'Te enviaremos un código al correo para confirmar. Al cambiarla cerramos tu sesión en los otros dispositivos.'
            : 'Al guardar cerramos tu sesión en los otros dispositivos y te enviamos un correo avisando del cambio.'}
        </p>
      )}

      <Button type="submit" className={cn('w-full', claseBoton)} disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {pedirCodigo ? (codigoValido ? 'Cambiar contraseña' : 'Enviarme el código') : textoBoton}
      </Button>
    </form>
  )
}

function Campo({ id, etiqueta, error, children }: { id: string; etiqueta: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5 block">
        {etiqueta}
      </Label>
      {children}
      {error && (
        <p className="mt-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function CampoClave({
  id,
  autoComplete,
  autoFocus,
  registro,
  invalido,
  describe,
}: {
  id: string
  autoComplete: string
  autoFocus?: boolean
  registro: ReturnType<ReturnType<typeof useForm<Form>>['register']>
  invalido: boolean
  describe?: string
}) {
  const [ver, setVer] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={ver ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        maxLength={MAX_PASSWORD}
        aria-invalid={invalido}
        aria-describedby={describe}
        className={cn(
          'flex h-10 w-full rounded-[10px] border bg-gris-900/[0.045] py-2 pl-3 pr-10 text-[15px] transition-[background-color,box-shadow] hover:bg-gris-900/[0.07] focus-visible:bg-superficie focus-visible:outline-none focus-visible:shadow-[0_0_0_1px_rgba(0,113,227,0.7),0_0_0_4px_rgba(0,113,227,0.18)]',
          invalido ? 'border-apple-rojo/50' : 'border-transparent'
        )}
        {...registro}
      />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-gris-400 transition-colors hover:text-gris-700"
        aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      >
        {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  )
}
