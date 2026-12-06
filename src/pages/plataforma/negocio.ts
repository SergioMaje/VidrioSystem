import type { EmpresaResumen, MotivoSuspension, PlanEmpresa } from '@/types/database'
import { diasHasta } from '@/lib/utils'
import { sinUso } from './fechas'

export const PLANES: { valor: PlanEmpresa; nombre: string; descripcion: string }[] = [
  { valor: 'prueba', nombre: 'Prueba', descripcion: 'Sin cobro mientras la conocen' },
  { valor: 'mensual', nombre: 'Mensual', descripcion: 'Se cobra cada mes' },
  { valor: 'anual', nombre: 'Anual', descripcion: 'Se cobra cada año' },
  { valor: 'gratis', nombre: 'Gratis', descripcion: 'Sin cobro y sin fecha' },
]

export function nombrePlan(plan: PlanEmpresa): string {
  return PLANES.find((p) => p.valor === plan)?.nombre ?? plan
}

export const MOTIVOS: { valor: MotivoSuspension; nombre: string; mensaje: string }[] = [
  {
    valor: 'falta_pago',
    nombre: 'Falta de pago',
    mensaje: 'Tu cuenta de VidrioSystem está suspendida por un pago pendiente. Escríbenos para ponerte al día y reactivarla.',
  },
  {
    valor: 'solicitud_cliente',
    nombre: 'Lo pidió el cliente',
    mensaje: 'Tu cuenta de VidrioSystem está pausada a petición de la vidriería. Tus datos se conservan: escríbenos cuando quieras volver.',
  },
  {
    valor: 'uso_indebido',
    nombre: 'Uso indebido',
    mensaje: 'Tu cuenta de VidrioSystem está suspendida mientras revisamos su uso. Escríbenos para más información.',
  },
  {
    valor: 'otro',
    nombre: 'Otro',
    mensaje: 'Tu cuenta de VidrioSystem está suspendida por ahora. Escríbenos para más información.',
  },
]

export function nombreMotivo(motivo: MotivoSuspension | null): string {
  return MOTIVOS.find((m) => m.valor === motivo)?.nombre ?? 'Sin motivo'
}

export const MEDIOS_PAGO = ['Transferencia', 'Nequi', 'Daviplata', 'Efectivo', 'Otro']

/** Plan de pago con fecha: «vencido», «por vencer» (7 días o menos) o «al día». */
export type EstadoCobro = 'vencido' | 'por_vencer' | 'al_dia'
export const DIAS_POR_VENCER = 7

export function estadoCobro(e: Pick<EmpresaResumen, 'activa' | 'plan' | 'proximo_cobro'>): EstadoCobro | null {
  if (!e.activa || !e.proximo_cobro || (e.plan !== 'mensual' && e.plan !== 'anual')) return null
  const dias = diasHasta(e.proximo_cobro)
  if (dias < 0) return 'vencido'
  if (dias <= DIAS_POR_VENCER) return 'por_vencer'
  return 'al_dia'
}

/** Lo que entra al mes por planes de las vidrierías activas (el anual, prorrateado). */
export function ingresoMensual(e: Pick<EmpresaResumen, 'activa' | 'plan' | 'valor_plan'>): number {
  if (!e.activa) return 0
  if (e.plan === 'mensual') return e.valor_plan
  if (e.plan === 'anual') return Math.round(e.valor_plan / 12)
  return 0
}

export function textoCobro(fecha: string): string {
  const dias = diasHasta(fecha)
  if (dias < -1) return `Vencido hace ${-dias} días`
  if (dias === -1) return 'Venció ayer'
  if (dias === 0) return 'Vence hoy'
  if (dias === 1) return 'Vence mañana'
  return `En ${dias} días`
}

/** Para los filtros de la lista. */
export type Filtro = 'todas' | 'activas' | 'atencion' | 'suspendidas' | 'por_borrar'

export function necesitaAtencion(e: EmpresaResumen): boolean {
  const cobro = estadoCobro(e)
  return cobro === 'vencido' || cobro === 'por_vencer' || sinUso(e)
}

/** Quita el prefijo técnico de los errores de la base («SUDO_REQUERIDO: …»). */
export function sinCodigo(mensaje: string): string {
  return mensaje.replace(/^[A-Z_]+:\s*/, '')
}

/** Cómo se lee cada acción de la auditoría. */
/** Acciones de la auditoría y su color (paleta de Etiqueta en componentes.tsx). */
export const ACCIONES_AUDITORIA: Record<string, { nombre: string; tono: 'stone' | 'emerald' | 'amber' | 'red' | 'blue' | 'violet' }> = {
  suspendida: { nombre: 'Suspendió', tono: 'red' },
  reactivada: { nombre: 'Reactivó', tono: 'emerald' },
  pago: { nombre: 'Registró un pago', tono: 'emerald' },
  ver_datos: { nombre: 'Vio sus datos', tono: 'blue' },
  plan: { nombre: 'Cambió el plan', tono: 'violet' },
  nota: { nombre: 'Agregó una nota', tono: 'stone' },
  sudo: { nombre: 'Confirmó su identidad', tono: 'amber' },
  password: { nombre: 'Cambió su contraseña', tono: 'amber' },
  sesion_reemplazada: { nombre: 'Entró desde otro dispositivo', tono: 'amber' },
  borrado_programado: { nombre: 'Programó el borrado', tono: 'red' },
  borrado_cancelado: { nombre: 'Canceló el borrado', tono: 'stone' },
  borrada: { nombre: 'Vidriería borrada', tono: 'red' },
}

export function accionAuditoria(accion: string) {
  return ACCIONES_AUDITORIA[accion] ?? { nombre: accion, tono: 'stone' as const }
}

/** Colores de los gráficos del panel. */
export const COLOR_TINTA = '#0071e3'
export const COLOR_VENTA = '#34c759'

const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })

/**
 * Cuánto cambió el ingreso mensual este mes (hora de Colombia): suma lo que pagan las
 * vidrierías dadas de alta este mes y resta las suspendidas este mes. No ve cambios de
 * plan (la base no guarda su historial).
 */
export function cambioIngresoDelMes(lista: EmpresaResumen[], mes: string): { cambio: number; nuevas: number; bajas: number } {
  const deEsteMes = (f: string | null) => !!f && diaBogota.format(new Date(f)).slice(0, 7) === mes
  const mensual = (e: EmpresaResumen) => ingresoMensual({ ...e, activa: true })
  const nuevas = lista.filter((e) => e.activa && deEsteMes(e.created_at))
  const bajas = lista.filter((e) => !e.activa && deEsteMes(e.suspendida_at))
  return {
    cambio: nuevas.reduce((t, e) => t + mensual(e), 0) - bajas.reduce((t, e) => t + mensual(e), 0),
    nuevas: nuevas.length,
    bajas: bajas.length,
  }
}

/**
 * Suma meses (o años) a una fecha 'YYYY-MM-DD' como Postgres (`fecha + interval`): si el
 * día no existe en el mes de llegada, queda en el último (31 ene + 1 mes = 28 feb).
 */
export function sumarPeriodos(fecha: string, n: number, anual: boolean): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const total = (anual ? a + n : a) * 12 + (m - 1) + (anual ? 0 : n)
  const anio = Math.floor(total / 12)
  const mes = (total % 12) + 1
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate()
  return `${anio}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

/** Periodos que quedan vencidos (empezaron antes de `hoy`) si el cobro queda en `proximo`. */
export function periodosVencidos(proximo: string, hoy: string, anual: boolean): number {
  let n = 0
  while (sumarPeriodos(proximo, n, anual) < hoy && n < 120) n++
  return n
}
