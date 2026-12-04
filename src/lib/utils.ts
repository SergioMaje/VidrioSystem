import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Texto legible de un error. Los errores de supabase-js son objetos planos
 * (`PostgrestError`), no instancias de `Error`, así que un `instanceof Error`
 * solo se queda con el mensaje genérico y esconde lo que dijo la base.
 */
export function mensajeError(err: unknown, porDefecto: string): string {
  // Errores de la base que nadie entiende, en palabras de la vidriería.
  const codigo = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : ''
  if (codigo === '22003') return 'Un valor es demasiado grande. Revisa precios y cantidades.'
  if (codigo === '22001') return 'Un texto es demasiado largo.'
  if (codigo === '23505') return 'Ya existe un registro con ese dato (por ejemplo, el mismo código).'
  if (codigo === '23503') return 'No se puede: hay otros registros que dependen de este.'
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const mensaje = (err as { message: unknown }).message
    if (typeof mensaje === 'string' && mensaje.trim()) return mensaje
  }
  return porDefecto
}

const milesCOP = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/**
 * Único formateo de pesos de la app: 1250000 → "$1.250.000", -12000 → "-$12.000".
 * Se arma a mano porque `Intl` con `style: 'currency'` mete un espacio duro
 * entre el símbolo y la cifra en es-CO. Con `signo` también marca los
 * positivos ("+$5.000"), para diferencias y descuadres. El signo menos es U+2212,
 * que en tabular-nums tiene el mismo ancho que el más.
 */
export function formatCOP(amount: number, { signo = false }: { signo?: boolean } = {}): string {
  const redondeado = Math.round(amount)
  const cifra = `$${milesCOP.format(Math.abs(redondeado))}`
  if (redondeado < 0) return `${signo ? '−' : '-'}${cifra}`
  if (signo && redondeado > 0) return `+${cifra}`
  return cifra
}

/** Agrupa en miles sin símbolo de moneda, para inputs: 1500000 → "1.500.000". */
export function formatMiles(valor: number): string {
  return milesCOP.format(valor)
}

/** Cantidades y stock: agrupa miles y deja hasta `decimales` decimales: 1500.5 → "1.500,5". */
export function formatCantidad(valor: number, decimales = 2): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: decimales }).format(valor)
}

/** Deja solo los dígitos de lo que el usuario escribió en un input de dinero. */
export function soloDigitos(texto: string): string {
  return texto.replace(/\D/g, '')
}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/

/**
 * `new Date('2026-11-05')` se lee como medianoche UTC y en Colombia (UTC-5)
 * cae en el día anterior, así que las columnas `date` se parsean como fecha local.
 */
const mesCortoApp = new Intl.DateTimeFormat('es-CO', { month: 'short' })

/** Fecha al estilo Apple: «2 dic 2026» (sin ceros a la izquierda ni barras). */
export function formatFecha(dateStr: string): string {
  const date = new Date(SOLO_FECHA.test(dateStr) ? dateStr + 'T00:00:00' : dateStr)
  return `${date.getDate()} ${mesCortoApp.format(date).replace('.', '')} ${date.getFullYear()}`
}

/** «2 dic 2026, 5:13 p. m.» */
export function formatFechaHora(dateStr: string): string {
  const date = new Date(dateStr)
  const hora = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' }).format(date)
  return `${formatFecha(dateStr)}, ${hora}`
}

/** Solo la hora: "08:14". Para cuando la fecha ya está en el contexto. */
export function formatHora(dateStr: string): string {
  return new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' }).format(new Date(dateStr))
}

/**
 * Saludo según la hora, con variantes para que no sea siempre el mismo al entrar. Sin
 * palabras con género (no se sabe si es «listo» o «lista»). De 0 a 5 h es madrugada: ya no
 * es «Buenos días» aunque el reloj diga a. m.
 */
export function getSaludo(nombre: string, ahora: Date = new Date()): string {
  const hora = ahora.getHours()
  const dia = ahora.getDay() // 0 domingo … 6 sábado
  const n = nombre
  // Siempre caben estos, a cualquier hora.
  const opciones = [`Hola, ${n}`, `Qué gusto verte, ${n}`]
  if (hora < 5) {
    opciones.push(`Buenas noches, ${n}`, `Trasnochando, ${n}`, `Ya es de madrugada, ${n}`, `Tarde en la noche, ${n}`)
  } else if (hora < 12) {
    opciones.push(`Buenos días, ${n}`, `Buen día, ${n}`, `A darle, ${n}`, `Arranquemos, ${n}`, `Que tengas un buen día, ${n}`)
    if (hora < 7) opciones.push(`Madrugaste, ${n}`)
    if (dia === 1) opciones.push(`Feliz lunes, ${n}`, `Arranca la semana, ${n}`)
  } else if (hora < 19) {
    opciones.push(`Buenas tardes, ${n}`, `¿Cómo va el día, ${n}?`, `Sigamos, ${n}`, `Que rinda la tarde, ${n}`)
    if (dia === 5) opciones.push(`Por fin viernes, ${n}`)
  } else {
    opciones.push(`Buenas noches, ${n}`, `Cerrando el día, ${n}`, `Última revisada del día, ${n}`)
  }
  if (dia === 0 || dia === 6) opciones.push(`Buen fin de semana, ${n}`)
  opciones.push(...saludosEspeciales(n, ahora))
  return opciones[Math.floor(Math.random() * opciones.length)]
}

/** Último día (28–31) del mes de `fecha`. */
const ultimoDiaDelMes = (fecha: Date) => new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0).getDate()

/** Tercer sábado de septiembre: Amor y Amistad en Colombia. */
function esAmorYAmistad(fecha: Date) {
  if (fecha.getMonth() !== 8 || fecha.getDay() !== 6) return false
  return fecha.getDate() >= 15 && fecha.getDate() <= 21
}

/**
 * Frases extra según el día de la semana, el momento del mes y fechas de Colombia. Se suman
 * a las de la hora, así que salen de vez en cuando y no siempre.
 */
function saludosEspeciales(n: string, ahora: Date): string[] {
  const hora = ahora.getHours()
  const dia = ahora.getDay()
  const fecha = ahora.getDate()
  const mes = ahora.getMonth() // 0 enero … 11 diciembre
  const fin = ultimoDiaDelMes(ahora)
  const extras: string[] = []

  // Días de la semana.
  if (dia === 1) extras.push(`Nueva semana, ${n}`)
  if (dia === 2) extras.push(`Buen martes, ${n}`)
  if (dia === 3) extras.push(`Mitad de semana, ${n}`, `Ya vamos por la mitad, ${n}`)
  if (dia === 4) extras.push(`Ya casi es viernes, ${n}`)
  if (dia === 5 && hora >= 19) extras.push(`Buen viernes, ${n}`)
  if (dia === 6) extras.push(`Buen sábado, ${n}`)
  if (dia === 0) extras.push(`Feliz domingo, ${n}`, `Trabajando en domingo, ${n}`)
  if (hora >= 17 && hora < 19 && dia >= 1 && dia <= 5) extras.push(`Ya casi se acaba la jornada, ${n}`)

  // Momentos del mes.
  if (fecha === 1) extras.push(`Arranca el mes, ${n}`, `Mes nuevo, ${n}`)
  if (fecha === 15 || fecha === fin) extras.push(`Feliz quincena, ${n}`)
  if (fecha === fin) extras.push(`Cierre de mes, ${n}`)

  // Fechas de Colombia.
  if (mes === 0 && fecha === 1) extras.push(`Feliz año nuevo, ${n}`)
  if (mes === 0 && fecha > 1 && fecha <= 10) extras.push(`Feliz año, ${n}`)
  if (mes === 4 && fecha === 1) extras.push(`Feliz día del trabajo, ${n}`)
  if (mes === 6 && fecha === 20) extras.push(`Feliz día de la independencia, ${n}`)
  if (esAmorYAmistad(ahora)) extras.push(`Feliz amor y amistad, ${n}`)
  if (mes === 9 && fecha === 31) extras.push(`Feliz Halloween, ${n}`)
  if (mes === 11) {
    extras.push(`Feliz diciembre, ${n}`)
    if (fecha === 7 && hora >= 17) extras.push(`Feliz noche de velitas, ${n}`)
    if (fecha >= 16 && fecha <= 24) extras.push(`Feliz novena, ${n}`)
    if (fecha === 24 || fecha === 25) extras.push(`Feliz Navidad, ${n}`)
    if (fecha === 31) extras.push(`Feliz fin de año, ${n}`)
  }
  return extras
}

/** Frase bajo el saludo del inicio; varía para que no sea siempre la misma. */
export function getSubtituloSaludo(): string {
  const opciones = [
    'Aquí tienes el resumen de hoy',
    'Así va la vidriería hoy',
    'Lo importante de hoy, de un vistazo',
    'Esto es lo que tienes pendiente hoy',
  ]
  return opciones[Math.floor(Math.random() * opciones.length)]
}

/** Clave YYYY-MM-DD en zona horaria local (no UTC): `toISOString()` adelanta el día. */
export function fechaISOLocal(fecha: Date | string): string {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

const fechaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })

/**
 * Fecha de hoy (YYYY-MM-DD) en hora Colombia. `toISOString()` usa UTC y desde
 * las 19:00 ya devuelve el día siguiente.
 */
export function hoyBogota(): string {
  return fechaBogota.format(new Date())
}

/** Suma días a una fecha YYYY-MM-DD sin pasar por UTC. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(fecha + 'T00:00:00')
  d.setDate(d.getDate() + dias)
  return fechaISOLocal(d)
}

/**
 * Instante absoluto del inicio del día siguiente, para usarlo como límite
 * superior exclusivo (`.lt`) de un rango. Mandar `fecha + 'T23:59:59'` sin
 * offset hace que Postgres lo lea como UTC y recorte la tarde en zonas
 * negativas: en Colombia (UTC-5) el corte real caía a las 18:59:59.
 */
export function finDeDia(fecha: string): string {
  const d = new Date(fecha + 'T00:00:00')
  d.setDate(d.getDate() + 1)
  return d.toISOString()
}

/** Duración entre dos instantes, legible: "3h 25m". */
export function formatDuracion(desde: string, hasta: string): string {
  const minutos = Math.max(0, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000))
  const horas = Math.floor(minutos / 60)
  return horas > 0 ? `${horas}h ${minutos % 60}m` : `${minutos}m`
}

/** Días de diferencia entre hoy y una fecha (YYYY-MM-DD). Negativo si ya pasó. */
export function diasHasta(fecha: string): number {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const objetivo = new Date(fecha + 'T00:00:00')
  const msPorDia = 1000 * 60 * 60 * 24
  return Math.round((objetivo.getTime() - hoy.getTime()) / msPorDia)
}

/** Nombre y apellido sin espacio colgante: el apellido es opcional. */
export function nombreCompleto(p: { nombre: string; apellido?: string | null }): string {
  return [p.nombre, p.apellido].filter(Boolean).join(' ')
}
