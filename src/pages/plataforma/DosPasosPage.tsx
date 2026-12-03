import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { CodigoInput, VidaCodigo } from './CodigoInput'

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
    <div className="grid min-h-screen bg-stone-100 text-stone-900 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
      {/* Contexto: qué es este acceso y en qué paso va. */}
      <aside className="hidden flex-col justify-between border-r border-stone-200 p-12 lg:flex">
        <p className="text-sm font-semibold tracking-tight">
          VidrioSystem <span className="font-normal text-stone-400">/ administración</span>
        </p>

        <div className="max-w-md">
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight">
            Acceso del equipo
            <br />
            <span className="text-stone-400">de VidrioSystem.</span>
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-stone-600">
            Desde aquí se ven todas las vidrierías, sus cobros y sus datos. Por eso, además de la contraseña, pedimos el
            código de tu celular. Cada acción queda registrada con tu nombre.
          </p>
        </div>

        <ol className="space-y-3 text-sm">
          <Etapa hecho titulo="Contraseña" detalle={user?.email} />
          <Etapa actual titulo={vinculando ? 'Vincular tu celular' : 'Código del celular'} detalle="App de autenticación" />
        </ol>
      </aside>

      {/* Formulario. */}
      <main className="flex flex-col bg-white px-6 py-10 sm:px-12 lg:py-12">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold lg:hidden">VidrioSystem</span>
          <span className="text-stone-400 max-lg:hidden">Paso 2 de 2</span>
          <button type="button" onClick={signOut} className="text-stone-500 underline-offset-4 hover:text-stone-900 hover:underline">
            Salir
          </button>
        </div>

        <div className="my-auto w-full max-w-sm py-10 lg:mx-auto">
          {estado.paso === 'cargando' && <Loader2 className="h-5 w-5 animate-spin text-stone-400" />}

          {estado.paso === 'error' && (
            <p className="text-sm text-red-700">No se pudo preparar la verificación: {estado.mensaje}</p>
          )}

          {estado.paso === 'verificar' && (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">Código de verificación</h2>
              <p className="mt-2 text-sm leading-relaxed text-stone-500">
                Abre tu app de autenticación y escribe el código de <strong className="font-medium text-stone-800">VidrioSystem</strong>.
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
              {error ? <p className="text-sm text-red-700">{error}</p> : <VidaCodigo />}
              <button
                type="submit"
                disabled={codigo.length !== 6 || enviando}
                className="flex h-11 w-full items-center justify-center rounded-md bg-stone-900 text-sm font-medium text-white transition-colors hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400"
              >
                {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {vinculando ? 'Vincular y entrar' : 'Entrar al panel'}
              </button>
            </form>
          )}

          {estado.paso === 'verificar' && (
            <p className="mt-8 border-t border-stone-100 pt-5 text-xs leading-relaxed text-stone-400">
              ¿Perdiste el celular? Pide a otro superadmin que te quite la app vinculada; al entrar te saldrá un código QR
              nuevo.
            </p>
          )}
        </div>
      </main>
    </div>
  )
}

function Etapa({ titulo, detalle, hecho, actual }: { titulo: string; detalle?: string; hecho?: boolean; actual?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full border text-xs',
          hecho && 'border-stone-900 bg-stone-900 text-white',
          actual && 'border-stone-900 text-stone-900'
        )}
      >
        {hecho ? <Check className="h-3.5 w-3.5" /> : '2'}
      </span>
      <span className={cn('font-medium', !hecho && !actual && 'text-stone-400')}>{titulo}</span>
      {detalle && <span className="truncate text-stone-400">{detalle}</span>}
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
      <h2 className="text-2xl font-semibold tracking-tight">Vincula tu celular</h2>
      <p className="mt-2 text-sm leading-relaxed text-stone-500">Solo se hace esta vez. Después basta con el código.</p>

      <ol className="mt-8 space-y-6 text-sm">
        <Instruccion n={1} titulo="Abre tu app de autenticación">
          Google Authenticator, Microsoft Authenticator, Authy o 1Password.
        </Instruccion>
        <Instruccion n={2} titulo="Toca «+» y escanea este código">
          <div className="mt-3 flex items-end gap-4">
            <img src={qr} alt="Código QR para vincular la app" className="h-36 w-36 rounded-md border border-stone-200 p-1.5" />
            <p className="pb-1 text-xs leading-relaxed text-stone-400">
              Si ya tenías una entrada de VidrioSystem en la app, bórrala: ya no sirve.
            </p>
          </div>
          <details className="mt-3 text-xs text-stone-500">
            <summary className="cursor-pointer select-none hover:text-stone-800">No puedo escanear</summary>
            <p className="mt-2">Elige «Ingresar clave» en la app y escribe:</p>
            <button
              type="button"
              onClick={copiar}
              data-clave={clave}
              className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-[11px] text-stone-800 hover:bg-stone-100"
            >
              <span className="break-all text-left">{clave.replace(/(.{4})/g, '$1 ').trim()}</span>
              {copiada ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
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
      <span className="pt-px font-mono text-xs text-stone-400">0{n}</span>
      <div>
        <p className="font-medium">{titulo}</p>
        <div className="mt-1 text-stone-500">{children}</div>
      </div>
    </li>
  )
}
