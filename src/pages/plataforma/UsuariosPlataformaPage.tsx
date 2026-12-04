import { useMemo, useState } from 'react'
import { useMostrarMas } from '@/hooks/useMostrarMas'
import { MostrarMas } from '@/components/shared/MostrarMas'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useUsuariosTodos } from '@/hooks/usePlataforma'
import { nombreRol } from '@/lib/roles'
import { cn, nombreCompleto } from '@/lib/utils'
import type { UsuarioGlobal } from '@/types/database'
import { Cifras, Encabezado, Etiqueta, Vacio, Segmentos, Cargando, ThOrden, type Orden } from './componentes'
import { boton, td, th } from './estilos'
import { exportarExcel } from './exportar'
import { diasDesde, haceCuanto, fechaHoraCorta } from './fechas'

type Campo = 'nombre' | 'vidrieria' | 'rol' | 'ingreso'
type Filtro = 'todos' | 'activos' | 'sin_ingreso' | 'inactivos_30' | 'desactivados'

const FILTROS: { valor: Filtro; nombre: string; aplica: (u: UsuarioGlobal) => boolean }[] = [
  { valor: 'todos', nombre: 'Todos', aplica: () => true },
  { valor: 'activos', nombre: 'Activos', aplica: (u) => u.activo },
  { valor: 'sin_ingreso', nombre: 'Nunca han entrado', aplica: (u) => u.activo && (u.debe_cambiar_password || !u.ultimo_ingreso) },
  {
    valor: 'inactivos_30',
    nombre: 'Sin entrar en 30 días',
    aplica: (u) => u.activo && !!u.ultimo_ingreso && (diasDesde(u.ultimo_ingreso) ?? 0) >= 30,
  },
  { valor: 'desactivados', nombre: 'Desactivados', aplica: (u) => !u.activo },
]

/** Todos los usuarios de todas las vidrierías. */
export function UsuariosPlataformaPage() {
  const { data: usuarios, isLoading } = useUsuariosTodos()
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [texto, setTexto] = useState('')
  const [orden, setOrden] = useState<Orden<Campo>>({ campo: 'nombre', dir: 'asc' })

  const conteos = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.valor, (usuarios ?? []).filter(f.aplica).length])) as Record<Filtro, number>,
    [usuarios]
  )
  const semana = (usuarios ?? []).filter((u) => u.activo && (diasDesde(u.ultimo_ingreso) ?? Infinity) <= 7).length

  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase()
    const aplica = FILTROS.find((f) => f.valor === filtro)!.aplica
    const por: Record<Campo, (a: UsuarioGlobal, b: UsuarioGlobal) => number> = {
      nombre: (a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), 'es'),
      vidrieria: (a, b) => a.empresa_nombre.localeCompare(b.empresa_nombre, 'es'),
      rol: (a, b) => nombreRol(a.rol).localeCompare(nombreRol(b.rol), 'es'),
      ingreso: (a, b) => (a.ultimo_ingreso ?? '').localeCompare(b.ultimo_ingreso ?? ''),
    }
    const signo = orden.dir === 'asc' ? 1 : -1
    return (usuarios ?? [])
      .filter((u) => aplica(u) && (!q || `${nombreCompleto(u)} ${u.email} ${u.empresa_nombre}`.toLowerCase().includes(q)))
      .sort((a, b) => signo * por[orden.campo](a, b) || nombreCompleto(a).localeCompare(nombreCompleto(b), 'es'))
  }, [usuarios, filtro, texto, orden])

  const exportar = () =>
    exportarExcel(
      'usuarios-vidriosystem',
      'Usuarios',
      [
        { titulo: 'Nombre', ancho: 28 },
        { titulo: 'Correo', ancho: 32 },
        { titulo: 'Vidriería', ancho: 30 },
        { titulo: 'Rol', ancho: 14 },
        { titulo: 'Estado', ancho: 16 },
        { titulo: 'Último ingreso', ancho: 20 },
      ],
      visibles.map((u) => [
        nombreCompleto(u),
        u.email,
        u.empresa_nombre,
        nombreRol(u.rol),
        !u.activo ? 'Desactivado' : u.debe_cambiar_password ? 'Sin primer ingreso' : 'Activo',
        u.ultimo_ingreso ? fechaHoraCorta(u.ultimo_ingreso) : 'Nunca',
      ])
    )

  const pagina = useMostrarMas(visibles, `${filtro}|${texto}|${orden.campo}|${orden.dir}`)

  return (
    <div className="space-y-6">
      <Encabezado titulo="Usuarios" descripcion="Las personas que usan VidrioSystem en todas las vidrierías">
        <button type="button" className={boton('contorno')} onClick={exportar} disabled={visibles.length === 0}>
          Exportar a Excel
        </button>
      </Encabezado>

      <Cifras
        cargando={isLoading}
        items={[
          {
            etiqueta: 'Usuarios activos',
            valor: conteos.activos,
            nota: `de ${usuarios?.length ?? 0}${conteos.desactivados ? ` · ${conteos.desactivados} desactivado${conteos.desactivados === 1 ? '' : 's'}` : ''}`,
          },
          {
            etiqueta: 'Entraron esta semana',
            valor: semana,
            progreso: {
              valor: semana,
              total: conteos.activos,
              texto: `${semana} de ${conteos.activos} activo${conteos.activos === 1 ? '' : 's'}`,
              color: 'azul',
            },
          },
          {
            etiqueta: 'Sin entrar en 30 días',
            valor: conteos.inactivos_30,
            cambio:
              conteos.inactivos_30 > 0
                ? { texto: 'Pueden estar por dejar de usarlo', tono: 'aviso' }
                : { texto: 'Todos entran', tono: 'bien', icono: 'check' },
          },
          {
            etiqueta: 'Nunca han entrado',
            valor: conteos.sin_ingreso,
            cambio:
              conteos.sin_ingreso > 0
                ? { texto: 'Escríbeles para ayudarlos a empezar', tono: 'aviso' }
                : { texto: 'Todos ya empezaron', tono: 'bien', icono: 'check' },
          },
        ]}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Segmentos
            etiqueta="Filtrar"
            valor={filtro}
            onCambio={setFiltro}
            opciones={FILTROS.map((f) => ({
              valor: f.valor,
              atenuado: (conteos[f.valor] ?? 0) === 0,
              etiqueta: (
                <>
                  {f.nombre}
                  <span className="ml-1.5 tabular-nums text-gris-400">{conteos[f.valor] ?? 0}</span>
                </>
              ),
            }))}
          />
        </div>
        <div className="relative lg:w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gris-400" />
          <input
            placeholder="Buscar" aria-label="Buscar por nombre, correo o vidriería"
            maxLength={80}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="h-9 w-full rounded-lg pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-superficie/80 bg-superficie/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : visibles.length === 0 ? (
          <Vacio>Ningún usuario coincide.</Vacio>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gris-200">
                <tr>
                  <ThOrden campo="nombre" orden={orden} onOrden={setOrden}>
                    Usuario
                  </ThOrden>
                  <ThOrden campo="vidrieria" orden={orden} onOrden={setOrden} className="hidden md:table-cell">
                    Vidriería
                  </ThOrden>
                  <ThOrden campo="rol" orden={orden} onOrden={setOrden} className="hidden lg:table-cell">
                    Rol
                  </ThOrden>
                  <th className={cn(th, 'w-px whitespace-nowrap')}>Estado</th>
                  <ThOrden campo="ingreso" orden={orden} onOrden={setOrden} primero="desc" className="hidden sm:table-cell">
                    Último ingreso
                  </ThOrden>
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {pagina.visibles.map((u) => (
                  <tr key={u.id}>
                    <td className={cn(td, 'max-w-0 md:max-w-none')}>
                      <p className="truncate font-medium">{nombreCompleto(u)}</p>
                      <p className="truncate text-xs text-gris-500">{u.email}</p>
                      {/* En el celular: vidriería, rol y último ingreso debajo. */}
                      <p className="truncate text-xs text-gris-500 md:hidden">
                        <Link to={`/plataforma/vidrierias/${u.empresa_id}`} className="text-apple-azul hover:underline">{u.empresa_nombre}</Link>
                        {' · '}{nombreRol(u.rol)}
                        <span className="sm:hidden"> · {haceCuanto(u.ultimo_ingreso)}</span>
                      </p>
                    </td>
                    <td className={cn(td, 'hidden md:table-cell')}>
                      <Link to={`/plataforma/vidrierias/${u.empresa_id}`} className="font-medium text-apple-azul hover:underline">
                        {u.empresa_nombre}
                      </Link>
                      {!u.empresa_activa && <span className="ml-2 text-xs text-apple-rojo-texto">suspendida</span>}
                    </td>
                    <td className={cn(td, 'hidden lg:table-cell')}>{nombreRol(u.rol)}</td>
                    <td className={cn(td, 'w-px whitespace-nowrap')}>
                      {!u.activo ? (
                        <Etiqueta>Desactivado</Etiqueta>
                      ) : u.debe_cambiar_password ? (
                        <Etiqueta tono="amber">Sin primer ingreso</Etiqueta>
                      ) : (
                        <Etiqueta tono="emerald">Activo</Etiqueta>
                      )}
                    </td>
                    <td className={cn(td, 'hidden text-gris-500 sm:table-cell')} title={u.ultimo_ingreso ? fechaHoraCorta(u.ultimo_ingreso) : undefined}>
                      {haceCuanto(u.ultimo_ingreso)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <MostrarMas {...pagina} onVerMas={pagina.verMas} />
          </>
        )}
      </div>
    </div>
  )
}
