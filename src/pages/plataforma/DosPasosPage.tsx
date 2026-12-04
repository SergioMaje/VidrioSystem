import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { FondoApple, Marca } from '@/components/shared/FondoApple'
import { cn } from '@/lib/utils'
import { CodigoInput, VidaCodigo } from '@/components/shared/CodigoInput'

type Estado =
  | { paso: 'cargando' }
  | { paso: 'inscribir'; factorId: string; qr: string; clave: string }
  | { paso: 'verificar'; factorId: string }
  | { paso: 'error'; mensaje: string }

/**
 * Puerta del panel superadmin: exige el código de la app de autenticación (TOTP). La
 * primera vez muestra el QR para vincular la app. La base revisa lo mismo (`aal2` en el
 * JWT), así que saltarse esta pantalla no sirve de nada.
 */
export function DosPasosPage() {
  const { user, signOut } = useAuth()
  const qc = useQueryClient()
  const [estado, setEstado] = useState<Estado>({ paso: 'cargando' })
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const iniciado = useRef(false)

  useEffect(() => {
    // StrictMode monta dos veces: sin esto se inscribirían dos apps.
    if (iniciado.current) return
    iniciado.current = true
    void (async () => {
      const { data, error: errLista } = await supabase.auth.mfa.listFactors()
      if (errLista) return setEstado({ paso: 'error', mensaje: errLista.message })
      const verificado = data.totp[0]
      if (verificado) return setEstado({ paso: 'verificar', factorId: verificado.id })

      // Un intento de vinculación que quedó a medias se descarta y se arranca de cero.
      for (const f of data.all.filter((f) => f.factor_type === 'totp' && f.status === 'unverified')) {
        await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data: nuevo, error: errAlta } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'VidrioSystem superadmin',
        issuer: 'VidrioSystem',
      })
      if (errAlta) return setEstado({ paso: 'error', mensaje: errAlta.message })
      setEstado({ paso: 'inscribir', factorId: nuevo.id, qr: nuevo.totp.qr_code, clave: nuevo.totp.secret })
    })()
  }, [])

  const confirmar = async (valor = codigo) => {
    if ((estado.paso !== 'inscribir' && estado.paso !== 'verificar') || valor.length !== 6 || enviando) return
    setEnviando(true)
    setError(null)
    const { error: errCodigo } = await supabase.auth.mfa.challengeAndVerify({ factorId: estado.factorId, code: valor })
    if (errCodigo) {
      setEnviando(false)
      setCodigo('')
      setError(
        /invalid|expired/i.test(errCodigo.message)
          ? 'Ese código no sirve. Revisa que sea el de VidrioSystem y que la hora del celular esté bien.'
          : errCodigo.message
      )
      return
    }
    // Esta sesión se queda con el panel (una sola a la vez); la de otro aparato se cierra.
    await supabase.rpc('plataforma_tomar_sesion')
    // Acaba de confirmar el código: arranca en modo sudo, como GitHub después de entrar.
    await supabase.rpc('plataforma_iniciar_sudo')
    // El panel pudo montarse y leer el estado antes de esto: que lo lea de nuevo.
    await qc.invalidateQueries({ queryKey: ['plataforma', 'sudo'] })
    // La sesión ya es aal2: AuthProvider lo nota y el panel reemplaza esta pantalla.
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    void confirmar()
  }

  const vinculando = estado.paso === 'inscribir'

  return (
    <FondoApple>
    <div className="grid min-h-screen text-gris-900 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
      {/* Contexto: qué es este acceso y en qué paso va. */}
      <aside className="hidden flex-col p-12 lg:flex">
        <Marca subtitulo="Administración" />
        <p className="sr-only">
          VidrioSystem administración
        </p>

        <div className="my-auto max-w-md space-y-10">
          <div>
          <h1 className="text-[44px] font-bold leading-[1.05] tracking-[-0.03em]">
            Acceso del equipo
            <br />
            <span className="bg-gradient-to-r from-[#0071e3] to-[#5e5ce6] bg-clip-text text-transparent">de VidrioSystem.</span>
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-gris-600">
            Desde aquí se ven todas las vidrierías, sus cobros y sus datos. Por eso, además de la contraseña, pedimos el
            código de tu celular. Cada acción queda registrada con tu nombre.
          </p>
          </div>
        <ol className="rounded-2xl border border-superficie/80 bg-superficie/60 p-2 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
          <Etapa hecho n={1} titulo="Contraseña" detalle={user?.email} />
          <Etapa actual n={2} titulo={vinculando ? 'Vincular tu celular' : 'Código del celular'} detalle="Abre tu app de autenticación" />
        </ol>
        </div>


      </aside>

      {/* Formulario. */}
      <main className="flex flex-col px-4 py-6 sm:px-8 lg:py-8">
        <div className="flex flex-1 flex-col rounded-[28px] border border-superficie/80 bg-superficie/70 px-6 py-8 shadow-[0_0_0_0.5px_rgba(0,0,0,0.05),0_30px_70px_-24px_rgba(0,0,0,0.25)] backdrop-blur-2xl sm:px-10">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold lg:hidden">VidrioSystem</span>
          <span className="text-gris-400 max-lg:hidden">Paso 2 de 2</span>
          <button type="button" onClick={signOut} className="text-gris-500 underline-offset-4 hover:text-gris-900 hover:underline">
            Salir
          </button>
        </div>

        <div className="my-auto w-full max-w-sm py-10 lg:mx-auto">
          {estado.paso === 'cargando' && <Loader2 className="h-5 w-5 animate-spin text-gris-400" />}

          {estado.paso === 'error' && (
            <p className="text-sm text-apple-rojo-texto">No se pudo preparar la verificación: {estado.mensaje}</p>
          )}

          {estado.paso === 'verificar' && (
            <>
              <h2 className="text-[28px] font-semibold tracking-[-0.02em]">Código de verificación</h2>
              <p className="mt-2 text-sm leading-relaxed text-gris-500">
                Abre tu app de autenticación y escribe el código de <strong className="font-medium text-gris-800">VidrioSystem</strong>.
              </p>
            </>
          )}

          {estado.paso === 'inscribir' && <Vincular qr={estado.qr} clave={estado.clave} />}

          {(estado.paso === 'inscribir' || estado.paso === 'verificar') && (
            <form onSubmit={enviar} className="mt-8 space-y-4">
              {vinculando && <p className="text-sm font-medium">Escribe el código que te muestra la app</p>}
              <CodigoInput
                id="codigo-2fa"
                value={codigo}
                onChange={(v) => {
                  setCodigo(v)
                  if (error) setError(null)
                }}
                onCompleto={(v) => void confirmar(v)}
                disabled={enviando}
                error={!!error}
              />
              {error ? <p className="text-sm text-apple-rojo-texto">{error}</p> : <VidaCodigo />}
              <button
                type="submit"
                disabled={codigo.length !== 6 || enviando}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-apple-azul text-[15px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,113,227,0.35)] transition-colors hover:bg-apple-azul-oscuro disabled:bg-gris-900/[0.06] disabled:text-gris-400 disabled:shadow-none"
              >
                {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {vinculando ? 'Vincular y entrar' : 'Entrar al panel'}
              </button>
            </form>
          )}

          {estado.paso === 'verificar' && (
            <p className="mt-8 border-t border-gris-100 pt-5 text-xs leading-relaxed text-gris-400">
              ¿Perdiste el celular? Pide a otro superadmin que te quite la app vinculada; al entrar te saldrá un código QR
              nuevo.
            </p>
          )}
        </div>
        </div>
      </main>
    </div>
    </FondoApple>
  )
}

function Etapa({
  titulo,
  detalle,
  hecho,
  actual,
  n,
}: {
  titulo: string
  detalle?: string
  hecho?: boolean
  actual?: boolean
  n: number
}) {
  return (
    <li
      aria-current={actual ? 'step' : undefined}
      className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5', actual && 'bg-superficie/90 shadow-[0_0_0_0.5px_rgba(0,0,0,0.06),0_2px_8px_-2px_rgba(0,0,0,0.1)]')}
    >
      <span
        className={cn(
          'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold',
          hecho && 'bg-apple-verde text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]',
          actual && 'bg-apple-azul/10 text-apple-azul',
          !hecho && !actual && 'bg-gris-900/[0.05] text-gris-400'
        )}
      >
        {hecho ? <Check className="h-4 w-4" strokeWidth={2.75} /> : n}
        {actual && <span className="absolute inset-0 animate-ping rounded-full bg-apple-azul/20 [animation-duration:2.4s] motion-reduce:hidden" />}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="font-semibold text-gris-900">{titulo}</span>
          <span className={cn('text-xs', hecho ? 'text-apple-verde-texto' : 'text-apple-azul')}>{hecho ? 'Listo' : 'Ahora'}</span>
        </span>
        {detalle && <span className="block truncate text-[13px] text-gris-500">{detalle}</span>}
      </span>
    </li>
  )
}

function Vincular({ qr, clave }: { qr: string; clave: string }) {
  const [copiada, setCopiada] = useState(false)
  const copiar = async () => {
    await navigator.clipboard.writeText(clave)
    setCopiada(true)
    setTimeout(() => setCopiada(false), 2000)
  }
  return (
    <>
      <h2 className="text-[28px] font-semibold tracking-[-0.02em]">Vincula tu celular</h2>
      <p className="mt-2 text-sm leading-relaxed text-gris-500">Solo se hace esta vez. Después basta con el código.</p>

      <ol className="mt-8 space-y-6 text-sm">
        <Instruccion n={1} titulo="Abre tu app de autenticación">
          Google Authenticator, Microsoft Authenticator, Authy o 1Password.
        </Instruccion>
        <Instruccion n={2} titulo="Toca «+» y escanea este código">
          <div className="mt-3 flex items-end gap-4">
            <img src={qr} alt="Código QR para vincular la app" className="h-36 w-36 rounded-2xl bg-superficie p-2 shadow-[0_0_0_0.5px_rgba(0,0,0,0.08),0_4px_14px_-4px_rgba(0,0,0,0.15)]" />
            <p className="pb-1 text-xs leading-relaxed text-gris-400">
              Si ya tenías una entrada de VidrioSystem en la app, bórrala: ya no sirve.
            </p>
          </div>
          <details className="mt-3 text-xs text-gris-500">
            <summary className="cursor-pointer select-none hover:text-gris-800">No puedo escanear</summary>
            <p className="mt-2">Elige «Ingresar clave» en la app y escribe:</p>
            <button
              type="button"
              onClick={copiar}
              data-clave={clave}
              className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl bg-gris-900/[0.05] px-3 py-2 font-mono text-[11px] text-gris-800 hover:bg-gris-100"
            >
              <span className="break-all text-left">{clave.replace(/(.{4})/g, '$1 ').trim()}</span>
              {copiada ? <Check className="h-3.5 w-3.5 shrink-0 text-apple-verde" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
            </button>
          </details>
        </Instruccion>
      </ol>
    </>
  )
}

function Instruccion({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.5rem_1fr] gap-3">
      <span className="pt-px font-mono text-xs text-gris-400">0{n}</span>
      <div>
        <p className="font-medium">{titulo}</p>
        <div className="mt-1 text-gris-500">{children}</div>
      </div>
    </li>
  )
}
