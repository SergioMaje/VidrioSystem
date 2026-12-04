import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuditoria, useResumenEmpresas } from '@/hooks/usePlataforma'
import { cn, diasHasta, formatCOP } from '@/lib/utils'
import type { EmpresaResumen } from '@/types/database'
import { Cifras, Encabezado, Etiqueta, Iniciales, Seccion, Vacio, type Tono, AccionRegistrada } from './componentes'
import { GraficoEstudio } from './GraficoEstudio'
import { DIAS_SIN_USO, diasDesde, haceCuanto, sinUso, fechaHoraCorta, fechaCorta } from './fechas'
import { hoyISO } from './periodos'
import { estadoCobro, ingresoMensual, textoCobro } from './negocio'

const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' })
const hoyLargo = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' })

/** Portada del panel del superadmin: el negocio y el uso de todas las vidrierías. */
export function ResumenPlataformaPage() {
  const { data: empresas, isLoading } = useResumenEmpresas()

  const t = useMemo(() => {
    const lista = empresas ?? []
    const activas = lista.filter((e) => e.activa)
    const vencidas = activas.filter((e) => estadoCobro(e) === 'vencido')
    // Movimiento del mes (hora de Colombia): altas nuevas y suspensiones.
    const mes = hoyISO().slice(0, 7)
    const deEsteMes = (f: string | null) => !!f && diaBogota.format(new Date(f)).slice(0, 7) === mes
    const nuevas = activas.filter((e) => deEsteMes(e.created_at))
    const bajas = lista.filter((e) => !e.activa && deEsteMes(e.suspendida_at))
    const mensual = (e: EmpresaResumen) => ingresoMensual({ ...e, activa: true })
    const masViejo = vencidas.reduce<string | null>((m, e) => (!m || (e.proximo_cobro ?? m) < m ? e.proximo_cobro : m), null)
    return {
      activas: activas.length,
      enPrueba: activas.filter((e) => e.plan === 'prueba').length,
      suspendidas: lista.length - activas.length,
      mrr: lista.reduce((s, e) => s + ingresoMensual(e), 0),
      cambioMrr: nuevas.reduce((s, e) => s + mensual(e), 0) - bajas.reduce((s, e) => s + mensual(e), 0),
      nuevas: nuevas.length,
      bajas: bajas.length,
      vencidas: vencidas.length,
      diasVencido: masViejo ? (diasDesde(masViejo) ?? 0) : 0,
      valorVencido: vencidas.reduce((s, e) => s + e.valor_plan, 0),
      usuarios: lista.reduce((s, e) => s + e.usuarios_activos, 0),
      usuariosTotal: lista.reduce((s, e) => s + e.usuarios_total, 0),
    }
  }, [empresas])

  return (
    <div className="space-y-8">
      <Encabezado titulo="Resumen" descripcion={<span className="first-letter:uppercase">{hoyLargo.format(new Date())}</span>} />

      <Cifras
        cargando={isLoading}
        items={[
          {
            etiqueta: 'Ingreso mensual',
            valor: formatCOP(t.mrr),
            cambio:
              t.cambioMrr > 0
                ? { texto: `+${formatCOP(t.cambioMrr)} este mes`, tono: 'bien', icono: 'sube' }
                : t.cambioMrr < 0
                  ? { texto: `−${formatCOP(-t.cambioMrr)} este mes`, tono: 'mal', icono: 'baja' }
                  : { texto: 'Sin cambios este mes', tono: 'neutro' },
          },
          {
            etiqueta: 'Vidrierías activas',
            valor: t.activas,
            cambio: {
              texto: [
                t.nuevas > 0 ? `+${t.nuevas} este mes` : 'Ninguna nueva este mes',
                t.suspendidas > 0 ? `${t.suspendidas} suspendida${t.suspendidas === 1 ? '' : 's'}` : null,
              ]
                .filter(Boolean)
                .join(' · '),
              tono: t.nuevas > 0 ? 'bien' : 'neutro',
              icono: t.nuevas > 0 ? 'sube' : undefined,
            },
          },
          {
            etiqueta: 'Cobros vencidos',
            valor: formatCOP(t.valorVencido),
            alerta: t.vencidas > 0,
            cambio:
              t.vencidas > 0
                ? {
                    texto: `${t.vencidas} vidriería${t.vencidas === 1 ? '' : 's'} · la más vieja hace ${t.diasVencido} día${t.diasVencido === 1 ? '' : 's'}`,
                    tono: 'mal',
                  }
                : { texto: 'Todas al día', tono: 'bien', icono: 'check' },
          },
          {
            etiqueta: 'Usuarios activos',
            valor: t.usuarios,
            progreso: { valor: t.usuarios, total: t.usuariosTotal, texto: `${t.usuarios} de ${t.usuariosTotal} con acceso`, color: 'azul' },
          },
        ]}
      />

      <GraficoEstudio titulo="Actividad de todas las vidrierías" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Atencion empresas={empresas ?? []} />
        <MasActivas empresas={empresas ?? []} />
        <ProximosCobros empresas={empresas ?? []} />
      </div>

      <ActividadEquipo />
    </div>
  )
}

interface Alerta {
  empresa: EmpresaResumen
  tono: Tono
  texto: string
  orden: number
}

function alertasDe(empresas: EmpresaResumen[]): Alerta[] {
  const alertas: Alerta[] = []
  for (const e of empresas) {
    const cobro = estadoCobro(e)
    if (cobro === 'vencido' && e.proximo_cobro) {
      alertas.push({ empresa: e, tono: 'red', texto: `Cobro ${textoCobro(e.proximo_cobro).toLowerCase()}`, orden: 0 })
    } else if (cobro === 'por_vencer' && e.proximo_cobro) {
      alertas.push({ empresa: e, tono: 'amber', texto: `Cobro ${textoCobro(e.proximo_cobro).toLowerCase()}`, orden: 1 })
    }
    if (sinUso(e)) {
      alertas.push({ empresa: e, tono: 'stone', texto: `Sin uso, última actividad ${haceCuanto(e.ultima_actividad).toLowerCase()}`, orden: 2 })
    }
  }
  return alertas.sort((a, b) => a.orden - b.orden)
}

function Atencion({ empresas }: { empresas: EmpresaResumen[] }) {
  const alertas = useMemo(() => alertasDe(empresas), [empresas])
  return (
    <Seccion
      titulo="Requieren atención"
      descripcion={`Cobros vencidos o por vencer y vidrierías sin uso en ${DIAS_SIN_USO} días`}
      sinRelleno
    >
      {alertas.length === 0 ? (
        <Vacio bien>Todo en orden.</Vacio>
      ) : (
        <ul className="divide-y divide-gris-100">
          {alertas.slice(0, 7).map((a, i) => (
            <li key={`${a.empresa.id}-${i}`}>
              <Link to={`/plataforma/vidrierias/${a.empresa.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-gris-50">
                <Iniciales nombre={a.empresa.nombre} className="h-8 w-8 text-[11px]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{a.empresa.nombre}</p>
                  <Etiqueta tono={a.tono}>{a.texto}</Etiqueta>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  )
}

function MasActivas({ empresas }: { empresas: EmpresaResumen[] }) {
  const top = useMemo(
    () => [...empresas].filter((e) => e.activa && e.cotizaciones_30d > 0).sort((a, b) => b.cotizaciones_30d - a.cotizaciones_30d).slice(0, 5),
    [empresas]
  )
  const max = top[0]?.cotizaciones_30d ?? 1
  return (
    <Seccion titulo="Las que más usan el sistema" descripcion="Cotizaciones creadas en 30 días">
      {top.length === 0 ? (
        <Vacio>Ninguna vidriería cotizó en los últimos 30 días.</Vacio>
      ) : (
        <ol className="space-y-4">
          {top.map((e, i) => (
            <li key={e.id}>
              <Link to={`/plataforma/vidrierias/${e.id}`} className="group block">
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate group-hover:underline">
                    <span className="mr-2 font-mono text-xs text-gris-400">{String(i + 1).padStart(2, '0')}</span>
                    {e.nombre}
                  </span>
                  <span className="shrink-0 tabular-nums text-gris-500">
                    {e.cotizaciones_30d} · {formatCOP(e.valor_vendido_30d)}
                  </span>
                </div>
                <div className="h-1 bg-gris-100">
                  <div className="h-1 bg-gris-800" style={{ width: `${(e.cotizaciones_30d / max) * 100}%` }} />
                </div>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Seccion>
  )
}

function ProximosCobros({ empresas }: { empresas: EmpresaResumen[] }) {
  const proximos = useMemo(
    () =>
      empresas
        .filter((e) => e.activa && e.proximo_cobro && e.plan !== 'gratis' && diasHasta(e.proximo_cobro) <= 30)
        .sort((a, b) => (a.proximo_cobro ?? '').localeCompare(b.proximo_cobro ?? ''))
        .slice(0, 6),
    [empresas]
  )
  return (
    <Seccion
      titulo="Próximos cobros"
      descripcion="Vencidos y los de los próximos 30 días"
      accion={
        <Link to="/plataforma/cobros" className="text-xs text-gris-500 hover:text-gris-900">
          Ver cobros →
        </Link>
      }
      sinRelleno
    >
      {proximos.length === 0 ? (
        <Vacio>Ningún cobro en los próximos 30 días.</Vacio>
      ) : (
        <ul className="divide-y divide-gris-100">
          {proximos.map((e) => {
            const cobro = estadoCobro(e)
            return (
              <li key={e.id}>
                <Link to={`/plataforma/vidrierias/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-gris-50">
                  <div className="min-w-0">
                    <p className="truncate">{e.nombre}</p>
                    <p className={cn('text-xs', cobro === 'vencido' ? 'text-apple-rojo-texto' : cobro === 'por_vencer' ? 'text-apple-naranja-texto' : 'text-gris-500')}>
                      {e.plan === 'prueba' ? 'Fin de la prueba' : textoCobro(e.proximo_cobro!)} · {fechaCorta(e.proximo_cobro!)}
                    </p>
                  </div>
                  <span className="tabular-nums">{e.plan === 'prueba' ? '—' : formatCOP(e.valor_plan)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Seccion>
  )
}

function ActividadEquipo() {
  const { data: filas } = useAuditoria(null, 6)
  return (
    <Seccion
      titulo="Lo último que hizo el equipo"
      accion={
        <Link to="/plataforma/auditoria" className="text-xs text-gris-500 hover:text-gris-900">
          Ver auditoría →
        </Link>
      }
      sinRelleno
    >
      {(filas ?? []).length === 0 ? (
        <Vacio>Todavía no hay acciones registradas.</Vacio>
      ) : (
        <ul className="divide-y divide-gris-100 text-sm">
          {(filas ?? []).map((f) => {
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5">
                <span className="w-32 shrink-0 text-xs tabular-nums text-gris-400">{fechaHoraCorta(f.created_at)}</span>
                <span className="text-gris-600">{f.actor_email}</span>
                <AccionRegistrada accion={f.accion} />
                {f.empresa_nombre && (
                  <Link to={`/plataforma/vidrierias/${f.empresa_id}`} className="truncate text-gris-900 hover:underline">
                    {f.empresa_nombre}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Seccion>
  )
}
