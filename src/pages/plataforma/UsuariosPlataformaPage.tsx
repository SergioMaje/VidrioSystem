import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useUsuariosTodos } from '@/hooks/usePlataforma'
import { nombreRol } from '@/lib/roles'
import { cn, nombreCompleto } from '@/lib/utils'
import type { UsuarioGlobal } from '@/types/database'
import { Cifras, Encabezado, Etiqueta, Vacio, Segmentos, Cargando } from './componentes'
import { boton, td, th } from './estilos'
import { exportarExcel } from './exportar'
import { diasDesde, haceCuanto, fechaHoraCorta } from './fechas'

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

  const conteos = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.valor, (usuarios ?? []).filter(f.aplica).length])) as Record<Filtro, number>,
    [usuarios]
  )
  const semana = (usuarios ?? []).filter((u) => u.activo && (diasDesde(u.ultimo_ingreso) ?? Infinity) <= 7).length

  const visibles = useMemo(() => {
    const q = texto.trim().toLowerCase()
    const aplica = FILTROS.find((f) => f.valor === filtro)!.aplica
    return (usuarios ?? []).filter(
      (u) => aplica(u) && (!q || `${nombreCompleto(u)} ${u.email} ${u.empresa_nombre}`.toLowerCase().includes(q))
    )
  }, [usuarios, filtro, texto])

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
            etiqueta: 'Usuarios',
            valor: usuarios?.length ?? 0,
            nota: `En ${new Set((usuarios ?? []).map((u) => u.empresa_id)).size} vidrierías`,
          },
          { etiqueta: 'Activos', valor: conteos.activos, nota: conteos.desactivados ? `${conteos.desactivados} desactivados` : 'Ninguno desactivado' },
          { etiqueta: 'Entraron esta semana', valor: semana, nota: `De ${conteos.activos} activos` },
          { etiqueta: 'Nunca han entrado', valor: conteos.sin_ingreso, nota: 'Puede valer la pena escribirles' },
        ]}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <Segmentos
            etiqueta="Filtrar"
            valor={filtro}
            onCambio={setFiltro}
            opciones={FILTROS.map((f) => ({
              valor: f.valor,
              etiqueta: (
                <>
                  {f.nombre}
                  <span className="ml-1.5 tabular-nums text-gris-400">{conteos[f.valor] ?? 0}</span>
                </>
              ),
            }))}
          />
        </div>
        <div className="relative lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gris-400" />
          <input
            placeholder="Nombre, correo o vidriería"
            maxLength={80}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="h-9 w-full rounded-lg pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/70 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_30px_-12px_rgba(0,0,0,0.12)] backdrop-blur-xl">
        {isLoading ? (
          <Cargando />
        ) : visibles.length === 0 ? (
          <Vacio>Ningún usuario coincide.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gris-200">
                <tr>
                  <th className={th}>Usuario</th>
                  <th className={th}>Vidriería</th>
                  <th className={th}>Rol</th>
                  <th className={th}>Estado</th>
                  <th className={th}>Último ingreso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gris-100">
                {visibles.map((u) => (
                  <tr key={u.id}>
                    <td className={td}>
                      <p className="font-medium">{nombreCompleto(u)}</p>
                      <p className="text-xs text-gris-500">{u.email}</p>
                    </td>
                    <td className={td}>
                      <Link to={`/plataforma/vidrierias/${u.empresa_id}`} className="font-medium text-apple-azul hover:underline">
                        {u.empresa_nombre}
                      </Link>
                      {!u.empresa_activa && <span className="ml-2 text-xs text-apple-rojo-texto">suspendida</span>}
                    </td>
                    <td className={td}>{nombreRol(u.rol)}</td>
                    <td className={td}>
                      {!u.activo ? (
                        <Etiqueta>Desactivado</Etiqueta>
                      ) : u.debe_cambiar_password ? (
                        <Etiqueta tono="amber">Sin primer ingreso</Etiqueta>
                      ) : (
                        <Etiqueta tono="emerald">Activo</Etiqueta>
                      )}
                    </td>
                    <td className={cn(td, 'text-gris-500')} title={u.ultimo_ingreso ? fechaHoraCorta(u.ultimo_ingreso) : undefined}>
                      {haceCuanto(u.ultimo_ingreso)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
