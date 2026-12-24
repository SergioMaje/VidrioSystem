import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ConfiguradorProducto, type EdicionItem } from '@/pages/productos/ConfiguradorProducto'
import { ItemLibreForm } from '@/pages/productos/ItemLibreForm'
import { PredeterminadaForm } from '@/pages/productos/PredeterminadaForm'
import { PanelCotizacion, type ItemCotizacion } from '@/pages/productos/PanelCotizacion'
import { OpcionesEnvioCard, type CategoriaForm, type ResumenOpcion } from './OpcionesEnvioCard'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  useCrearCotizacion, useCotizacion, useActualizarEnvio, useAgregarOpcion,
  useOpcionesDelGrupo, useCategoriasDelEnvio,
} from '@/hooks/useCotizaciones'
import { useReferencias } from '@/hooks/useReferencias'
import { useConfiguracionEmpresa } from '@/hooks/useConfiguracionEmpresa'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/hooks/useToast'
import { useCambiosSinGuardar } from '@/providers/cambiosSinGuardar'
import { PageLoader } from '@/components/shared/LoadingSpinner'
import {
  calcularTotales, codigoOpcion, IVA_PCT_DEFECTO, ivaPorDefecto, MAX_OPCIONES, numeroBaseEnvio, siguienteEtiqueta,
} from '@/lib/cotizaciones'
import { hoyBogota, mensajeError, sumarDias } from '@/lib/utils'
import { ANTICIPO_SOLICITADO_MIN, leerAnticipoSolicitado } from '@/lib/pagos'
import {
  borrarBorrador, borrarTodo, claveBorrador, claveParte, guardarBorrador, haceCuanto, leerBorrador, leerParte, ultimoGuardado,
} from '@/lib/borradorCotizacion'
import { ArrowLeft, History, X } from 'lucide-react'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Button } from '@/components/ui/button'
import type { Cotizacion, CotizacionItem, EnvioCategoria } from '@/types/database'

type ModoItem = 'referencia' | 'libre' | 'predeterminada'

/** Lo que cambia entre las opciones de un envío. Cliente, vencimiento y notas son comunes. */
type OpcionForm = {
  /** Al editar un envío: la opción ya guardada. Sin id, es nueva. */
  id?: string
  /** Al editar un envío: su letra guardada, que no cambia. */
  etiqueta?: string
  nombre: string
  items: ItemCotizacion[]
  descuentoPct: number
  ivaPct: number
  /** Índice en `categorias`; null si el envío no está dividido. */
  categoria: number | null
  recomendada: boolean
}

const vencimientoPorDefecto = () => sumarDias(hoyBogota(), 7)
const opcionVacia = (categoria: number | null = null, base?: Pick<OpcionForm, 'descuentoPct' | 'ivaPct'>): OpcionForm => ({
  nombre: '',
  items: [],
  descuentoPct: base?.descuentoPct ?? 0,
  ivaPct: base?.ivaPct ?? IVA_PCT_DEFECTO,
  categoria,
  recomendada: false,
})
const categoriaVacia = (): CategoriaForm => ({ nombre: '', tipo: 'otro' })

/**
 * Letra de cada opción: dentro de su categoría, o en todo el envío. Las
 * guardadas conservan la suya; las nuevas toman la primera libre, contando las
 * que ya existen en la base aunque estén anuladas (como `actualizar_envio`).
 */
function letrasDeOpciones(
  opciones: Pick<OpcionForm, 'categoria' | 'etiqueta'>[],
  categorias: CategoriaForm[],
  usadasEnBase: Record<string, string[]>,
) {
  const tomadas = new Map<number | null, string[]>()
  const deCategoria = (c: number | null) => {
    let lista = tomadas.get(c)
    if (!lista) {
      const clave = c === null ? '' : categorias[c]?.id
      lista = [
        ...(clave !== undefined ? usadasEnBase[clave] ?? [] : []),
        ...opciones.filter((o) => o.categoria === c && o.etiqueta).map((o) => o.etiqueta!),
      ]
      tomadas.set(c, lista)
    }
    return lista
  }
  return opciones.map((o) => {
    if (o.etiqueta) return o.etiqueta
    const lista = deCategoria(o.categoria)
    let letra = '?'
    try {
      letra = siguienteEtiqueta(lista)
    } catch {
      // Sin letras libres: la base lo rechaza al guardar con un mensaje claro.
    }
    lista.push(letra)
    return letra
  })
}

type ConItems = Cotizacion & { items: CotizacionItem[] }

/** Lo que se respalda en localStorage mientras se arma la cotización. */
type DatosFormulario = {
  clienteId: string
  fechaVencimiento: string
  notas: string
  /** % de anticipo tal como se escribió; vacío = sin condiciones de pago. */
  anticipoPct: string
  /** El cliente ve cantidad y precio unitario de cada producto. */
  mostrarCantidad: boolean
  categorias: CategoriaForm[]
  opciones: OpcionForm[]
  activa: number
}

/** Un envío ya guardado, como lo trabaja el formulario. */
type EnvioCargado = {
  clienteId: string
  fechaVencimiento: string
  notas: string
  anticipoPct: string
  mostrarCantidad: boolean
  categorias: CategoriaForm[]
  opciones: OpcionForm[]
  /** La opción desde la que se abrió la edición. */
  activa: number
  /** Letras que ya existen en la base por categoría (su id, o '' sin categorías), anuladas incluidas. */
  letrasUsadas: Record<string, string[]>
  /** Orden que le toca a la próxima categoría nueva. */
  ordenSiguiente: number
  /** Alguna opción ya se le mandó al cliente: al guardar, el envío vuelve a borrador. */
  enviado: boolean
  /** Las opciones vivas al cargar; las que se quiten quedan anuladas. */
  ids: string[]
}

function aOpcionForm(c: ConItems, categoria: number | null): OpcionForm {
  return {
    id: c.id,
    etiqueta: c.opcion_etiqueta ?? undefined,
    nombre: c.opcion_nombre ?? '',
    descuentoPct: c.descuento_pct,
    ivaPct: c.iva_pct,
    categoria,
    recomendada: c.recomendada,
    // La posición la pone la base al volver a insertarlos, en el orden de la lista.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    items: c.items.map(({ id, cotizacion_id, posicion, ...rest }) => rest),
  }
}

/**
 * Arma el formulario con todo el envío de `base`: sus opciones vivas (no
 * anuladas) y las categorías que aún tienen alguna. Una cotización suelta es
 * un envío de una sola opción.
 */
function envioAFormulario(base: ConItems, grupo: ConItems[] | undefined, cats: EnvioCategoria[] | undefined): EnvioCargado {
  const todas = grupo ?? [base]
  const vivas = todas.filter((o) => o.estado !== 'anulada')
  const ordenadas = [...(cats ?? [])].sort((a, b) => a.orden - b.orden)
  const catsVivas = ordenadas.filter((cat) => vivas.some((o) => o.categoria_id === cat.id))
  const idxCat = (o: ConItems) => (o.categoria_id ? catsVivas.findIndex((cat) => cat.id === o.categoria_id) : -1)
  const opcionesVivas = [...vivas].sort((a, b) =>
    idxCat(a) - idxCat(b) || (a.opcion_etiqueta ?? '').localeCompare(b.opcion_etiqueta ?? ''))

  const letrasUsadas: Record<string, string[]> = {}
  for (const o of todas) {
    if (!o.opcion_etiqueta) continue
    const clave = o.categoria_id ?? ''
    letrasUsadas[clave] = [...(letrasUsadas[clave] ?? []), o.opcion_etiqueta]
  }

  return {
    clienteId: base.cliente_id,
    fechaVencimiento: base.fecha_vencimiento || vencimientoPorDefecto(),
    notas: base.notas || '',
    anticipoPct: base.anticipo_solicitado_pct?.toString() ?? '',
    mostrarCantidad: base.mostrar_cantidad,
    categorias: catsVivas.map((cat) => ({
      id: cat.id,
      orden: cat.orden,
      nombre: cat.nombre,
      tipo: cat.tipo,
      tipoPersonalizadoId: cat.tipo_personalizado_id,
    })),
    opciones: opcionesVivas.map((o) => aOpcionForm(o, o.categoria_id ? idxCat(o) : null)),
    activa: Math.max(0, opcionesVivas.findIndex((o) => o.id === base.id)),
    letrasUsadas,
    ordenSiguiente: ordenadas.length > 0 ? Math.max(...ordenadas.map((c) => c.orden)) + 1 : 0,
    enviado: vivas.some((o) => o.estado === 'enviada'),
    ids: opcionesVivas.map((o) => o.id),
  }
}

export function CotizacionFormPage() {
  const { id } = useParams<{ id?: string }>()
  // ?agregarA=<id>: suma una opción nueva al envío de esa cotización.
  const [searchParams] = useSearchParams()
  const agregarA = searchParams.get('agregarA')
  const navigate = useNavigate()
  const { usuario } = useAuth()
  const { toast } = useToast()
  const modoEdicion = !!id
  const modoAgregar = !modoEdicion && !!agregarA

  const { data: cotizacionExistente, isLoading: cargandoCotizacion } = useCotizacion(id || '')
  const { data: envioOrigen, isLoading: cargandoOrigen } = useCotizacion(modoAgregar ? agregarA! : '')
  const { data: referencias, isLoading: cargandoReferencias } = useReferencias()
  // IVA con el que arranca una opción nueva: el de la vidriería, o 0 si no cobra IVA.
  const { data: config, isLoading: cargandoConfig } = useConfiguracionEmpresa()
  const ivaDefecto = ivaPorDefecto(config)
  const crearCotizacion = useCrearCotizacion()
  const actualizarEnvio = useActualizarEnvio()
  const agregarOpcion = useAgregarOpcion()
  // Al editar una opción de un envío se trabaja el envío completo: todas sus
  // opciones y categorías.
  const grupoEdicion = modoEdicion ? cotizacionExistente?.grupo_id ?? null : null
  const { data: opcionesGrupo } = useOpcionesDelGrupo(grupoEdicion)
  const { data: categoriasEnvio } = useCategoriasDelEnvio(grupoEdicion)
  // El envío tal como se cargó. Se arma una sola vez: si las consultas se
  // refrescan mientras se edita, no se pisan los cambios.
  const [cargado, setCargado] = useState<EnvioCargado | null>(null)

  const [clienteId, setClienteId] = useState('')
  const [fechaInicial] = useState(vencimientoPorDefecto)
  const [fechaVencimiento, setFechaVencimiento] = useState(fechaInicial)
  const [notas, setNotas] = useState('')
  const [anticipoPct, setAnticipoPct] = useState('')
  // Una cotización nueva arranca sin mostrarle la cantidad al cliente.
  const [mostrarCantidad, setMostrarCantidad] = useState(false)
  const [categorias, setCategorias] = useState<CategoriaForm[]>([])
  const [opciones, setOpciones] = useState<OpcionForm[]>(() => [opcionVacia()])
  const [activa, setActiva] = useState(0)
  const [edicionItem, setEdicionItem] = useState<EdicionItem | null>(null)
  const [modo, setModo] = useState<ModoItem>('referencia')

  const opcion = opciones[activa] ?? opciones[0]
  const items = opcion.items
  const porCategoria = categorias.length > 0
  // La opción que se trabaja sola pertenece a un envío por categorías: su
  // descuento e IVA son los del envío.
  const opcionSueltaConCategoria = modoAgregar && !!envioOrigen?.categoria_id

  /** Aplica un cambio solo a la opción que se está editando. */
  const actualizarActiva = (fn: (o: OpcionForm) => OpcionForm) =>
    setOpciones((prev) => prev.map((o, i) => (i === activa ? fn(o) : o)))

  // Sin referencias cargadas el configurador no puede producir ningún ítem, así que
  // se abre directo en el modo libre. El día que se cree la primera referencia el
  // default vuelve solo a 'referencia' y el modo manual pasa a ser la excepción.
  useEffect(() => {
    if (cargandoReferencias || !referencias) return
    if (referencias.length === 0) setModo('libre')
  }, [cargandoReferencias, referencias])

  useEffect(() => {
    if (!modoEdicion || cargado || !cotizacionExistente) return
    if (grupoEdicion && (!opcionesGrupo || !categoriasEnvio)) return
    const envio = envioAFormulario(cotizacionExistente, grupoEdicion ? opcionesGrupo : undefined, categoriasEnvio)
    setCargado(envio)
    setClienteId(envio.clienteId)
    setFechaVencimiento(envio.fechaVencimiento)
    setNotas(envio.notas)
    setAnticipoPct(envio.anticipoPct)
    setMostrarCantidad(envio.mostrarCantidad)
    setCategorias(envio.categorias)
    setOpciones(envio.opciones)
    setActiva(envio.activa)
  }, [modoEdicion, cargado, cotizacionExistente, grupoEdicion, opcionesGrupo, categoriasEnvio])

  // Al agregar una opción, cliente, vencimiento, notas y anticipo vienen del
  // envío y no se editan. Con categorías, también el descuento y el IVA.
  useEffect(() => {
    if (modoAgregar && envioOrigen) {
      setClienteId(envioOrigen.cliente_id)
      setFechaVencimiento(envioOrigen.fecha_vencimiento || vencimientoPorDefecto())
      setNotas(envioOrigen.notas || '')
      setAnticipoPct(envioOrigen.anticipo_solicitado_pct?.toString() ?? '')
      setMostrarCantidad(envioOrigen.mostrar_cantidad)
      if (envioOrigen.categoria_id) {
        setOpciones([opcionVacia(null, { descuentoPct: envioOrigen.descuento_pct, ivaPct: envioOrigen.iva_pct })])
      }
    }
  }, [modoAgregar, envioOrigen])

  // La configuración llega después del primer render: el IVA inicial de una
  // cotización nueva se ajusta una sola vez. Editar no lo toca (la cotización
  // tiene el suyo) y una opción nueva de un envío por categorías tampoco
  // (lleva el del envío).
  const ivaAplicado = useRef(false)
  useEffect(() => {
    if (ivaAplicado.current || cargandoConfig || modoEdicion) return
    if (modoAgregar && (!envioOrigen || envioOrigen.categoria_id)) return
    ivaAplicado.current = true
    setOpciones((prev) => prev.map((o) => ({ ...o, ivaPct: ivaDefecto })))
  }, [cargandoConfig, modoEdicion, modoAgregar, envioOrigen, ivaDefecto])

  // Cambios sin guardar: el estado actual comparado con el que había al cargar
  // (la cotización existente, o el formulario vacío). Lo usan los atajos de
  // teclado para preguntar antes de salir.
  const inicial = useMemo(() => {
    if (modoAgregar) {
      if (!envioOrigen) return null
      return JSON.stringify({
        clienteId: envioOrigen.cliente_id,
        fechaVencimiento: envioOrigen.fecha_vencimiento || fechaInicial,
        notas: envioOrigen.notas || '',
        anticipoPct: envioOrigen.anticipo_solicitado_pct?.toString() ?? '',
        mostrarCantidad: envioOrigen.mostrar_cantidad,
        categorias: [],
        opciones: [envioOrigen.categoria_id
          ? opcionVacia(null, { descuentoPct: envioOrigen.descuento_pct, ivaPct: envioOrigen.iva_pct })
          : opcionVacia(null, { descuentoPct: 0, ivaPct: ivaDefecto })],
      })
    }
    if (!modoEdicion) {
      return JSON.stringify({
        clienteId: '', fechaVencimiento: fechaInicial, notas: '', anticipoPct: '', mostrarCantidad: false, categorias: [],
        opciones: [opcionVacia(null, { descuentoPct: 0, ivaPct: ivaDefecto })],
      })
    }
    if (!cargado) return null
    return JSON.stringify({
      clienteId: cargado.clienteId,
      fechaVencimiento: cargado.fechaVencimiento,
      notas: cargado.notas,
      anticipoPct: cargado.anticipoPct,
      mostrarCantidad: cargado.mostrarCantidad,
      categorias: cargado.categorias,
      opciones: cargado.opciones,
    })
  }, [modoAgregar, envioOrigen, modoEdicion, cargado, fechaInicial, ivaDefecto])
  const actual = JSON.stringify({ clienteId, fechaVencimiento, notas, anticipoPct, mostrarCantidad, categorias, opciones })
  useCambiosSinGuardar(inicial !== null && actual !== inicial)

  // ── Borrador local: lo que se lleva sobrevive a salir, recargar o cerrar ──
  const clave = usuario
    ? claveBorrador(usuario.empresa_id, usuario.id,
      modoEdicion && id ? { modo: 'editar', id } : modoAgregar && agregarA ? { modo: 'agregar', id: agregarA } : { modo: 'nueva' })
    : null
  // Se intenta recuperar una sola vez, apenas se conoce el formulario inicial;
  // hasta entonces no se escribe nada para no pisar el borrador guardado.
  const [revisado, setRevisado] = useState(false)
  const [recuperadoEn, setRecuperadoEn] = useState<string | null>(null)
  // Tras guardar en la base el borrador ya no sirve: no se vuelve a escribir.
  const finalizado = useRef(false)

  const aplicarDatos = (d: Omit<DatosFormulario, 'activa'>, nuevaActiva: number) => {
    setClienteId(d.clienteId)
    setFechaVencimiento(d.fechaVencimiento)
    setNotas(d.notas)
    // Los borradores guardados antes de este campo no lo traen.
    setAnticipoPct(d.anticipoPct ?? '')
    setMostrarCantidad(d.mostrarCantidad ?? false)
    setCategorias(d.categorias)
    setOpciones(d.opciones)
    setActiva(Math.min(Math.max(0, nuevaActiva), d.opciones.length - 1))
    setEdicionItem(null)
  }

  // Va después de los efectos de carga (edición, agregar, IVA) para que lo
  // recuperado sea lo último que se aplica.
  useEffect(() => {
    if (revisado || inicial === null || !clave) return
    setRevisado(true)
    // El ítem a medio armar lo recupera cada formulario por su cuenta; aquí
    // solo se abre la pestaña donde quedó.
    const enConfigurador = leerParte(claveParte(clave, 'configurador')) !== null
    const enLibre = leerParte(claveParte(clave, 'item-libre')) !== null
    const enPredeterminada = leerParte(claveParte(clave, 'predeterminada')) !== null
    if (enConfigurador) setModo('referencia')
    else if (enPredeterminada) setModo('predeterminada')
    else if (enLibre) setModo('libre')

    let borrador = leerBorrador<DatosFormulario>(clave)
    if (borrador && (!Array.isArray(borrador.datos.opciones) || borrador.datos.opciones.length === 0)) borrador = null
    // Al editar o agregar, el borrador vale solo si la cotización en la base
    // sigue como estaba cuando se empezó.
    if (borrador && (modoEdicion || modoAgregar) && borrador.inicial !== inicial) {
      borrarBorrador(clave)
      borrador = null
      toast({ title: 'La cotización cambió desde que la dejaste: se cargó la versión actual' })
    }
    if (borrador) {
      ivaAplicado.current = true
      aplicarDatos(borrador.datos, borrador.datos.activa)
    }
    if (borrador || enConfigurador || enLibre || enPredeterminada) setRecuperadoEn(ultimoGuardado(clave))
    // aplicarDatos y toast no cambian lo que se decide aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisado, inicial, clave, modoEdicion, modoAgregar])

  useEffect(() => {
    if (!revisado || inicial === null || !clave || finalizado.current) return
    if (actual === inicial) borrarBorrador(clave)
    else guardarBorrador<DatosFormulario>(clave, inicial, { ...JSON.parse(actual), activa })
  }, [revisado, inicial, clave, actual, activa])

  // Al descartar, los formularios del ítem se vuelven a montar vacíos.
  const [versionFormularios, setVersionFormularios] = useState(0)
  const descartarBorrador = () => {
    if (clave) borrarTodo(clave)
    if (inicial !== null) aplicarDatos(JSON.parse(inicial), cargado?.activa ?? 0)
    setVersionFormularios((v) => v + 1)
    setRecuperadoEn(null)
  }

  const finalizarBorrador = () => {
    finalizado.current = true
    if (clave) borrarTodo(clave)
  }

  // ── Salir sin guardar: vuelve a donde se vino (la cotización o la lista) ──
  const destinoVolver = modoEdicion && id ? `/cotizaciones/${id}` : modoAgregar && agregarA ? `/cotizaciones/${agregarA}` : '/cotizaciones'
  const numeroVolver = modoEdicion ? cotizacionExistente?.numero : modoAgregar ? envioOrigen?.numero : undefined
  const [confirmarSalir, setConfirmarSalir] = useState(false)
  const salirDescartando = () => {
    finalizarBorrador()
    setConfirmarSalir(false)
    navigate(destinoVolver)
  }
  const salir = () => {
    // Un ítem a medio armar en cualquiera de las pestañas también cuenta como cambio.
    const itemAMedias = !!clave && ['configurador', 'item-libre', 'predeterminada'].some((parte) => leerParte(claveParte(clave, parte)) !== null)
    if ((inicial !== null && actual !== inicial) || itemAMedias) setConfirmarSalir(true)
    else salirDescartando()
  }

  const letras = letrasDeOpciones(opciones, categorias, cargado?.letrasUsadas ?? {})
  // Posición de la categoría que forma el número (COT-…-2A): la guardada, o
  // las siguientes para las nuevas. Al crear coincide con el índice.
  const ordenDe = (c: number) => {
    const guardado = categorias[c]?.orden
    if (guardado !== undefined) return guardado
    const nuevasAntes = categorias.slice(0, c).filter((cat) => cat.orden === undefined).length
    return (cargado?.ordenSiguiente ?? 0) + nuevasAntes
  }
  const codigoDe = (idx: number) => {
    const cat = opciones[idx].categoria
    return cat === null ? letras[idx] : codigoOpcion(ordenDe(cat), letras[idx])
  }

  const handleAgregarItem = (item: ItemCotizacion) => {
    actualizarActiva((o) => ({ ...o, items: [...o.items, item] }))
    toast({
      title: opciones.length > 1 || porCategoria
        ? `Producto agregado a la opción ${codigoDe(activa)}`
        : 'Producto agregado a la cotización',
    })
  }

  const handleUpdateItem = (idx: number, field: 'cantidad' | 'precio_unitario', value: number) => {
    actualizarActiva((o) => ({
      ...o,
      items: o.items.map((item, i) => {
        if (i !== idx) return item
        const updated = { ...item, [field]: value }
        updated.precio_total = updated.cantidad * updated.precio_unitario
        return updated
      }),
    }))
  }

  const handleRemoveItem = (idx: number) => {
    actualizarActiva((o) => ({ ...o, items: o.items.filter((_, i) => i !== idx) }))
    setEdicionItem(null)
  }

  const handleEditarItem = (idx: number) => {
    // Cada ítem se edita en el formulario que lo puede reconstruir: el configurador
    // necesita la referencia; el de predeterminada recalcula el precio con las
    // medidas; el libre solo tiene texto y precio.
    const item = items[idx]
    setModo(item.referencia_id ? 'referencia' : item.predeterminada_id ? 'predeterminada' : 'libre')
    setEdicionItem({ idx, item: items[idx] })
  }

  const handleActualizarItem = (idx: number, nuevo: ItemCotizacion) => {
    actualizarActiva((o) => ({
      ...o,
      items: o.items.map((it, i) => {
        if (i !== idx) return it
        // El configurador siempre devuelve cantidad 1 (la cantidad se ajusta en el panel),
        // así que ahí se conserva la del ítem. El libre y el de predeterminada sí la traen editada.
        const cantidad = nuevo.referencia_id ? it.cantidad : nuevo.cantidad
        return { ...nuevo, cantidad, precio_total: cantidad * nuevo.precio_unitario }
      }),
    }))
    setEdicionItem(null)
    toast({ title: 'Ítem actualizado' })
  }

  // Cambiar de pestaña a mano abandona la edición en curso: el otro formulario no
  // sabría reconstruir ese ítem.
  const cambiarModo = (valor: string) => {
    setModo(valor as ModoItem)
    setEdicionItem(null)
  }

  // ── Opciones del envío ──
  const seleccionarOpcion = (idx: number) => {
    setActiva(idx)
    setEdicionItem(null)
  }

  const cuantasEn = (categoria: number | null) => opciones.filter((o) => o.categoria === categoria).length

  const agregarOpcionVacia = (categoria: number | null = opcion.categoria) => {
    if (cuantasEn(categoria) >= MAX_OPCIONES) return
    setOpciones((prev) => [...prev, opcionVacia(categoria, opcion)])
    seleccionarOpcion(opciones.length)
  }

  // Lo normal es cambiar solo el vidrio o el color: se parte de una copia.
  const duplicarOpcion = () => {
    if (cuantasEn(opcion.categoria) >= MAX_OPCIONES) return
    // La copia es una opción nueva: sin id ni letra guardada.
    setOpciones((prev) => [...prev, {
      ...structuredClone(prev[activa]), id: undefined, etiqueta: undefined, nombre: '', recomendada: false,
    }])
    seleccionarOpcion(opciones.length)
  }

  const eliminarOpcion = () => {
    if (opciones.length <= 1) return
    // La que queda activa es la anterior de la misma categoría, si la hay.
    const anteriores = opciones.slice(0, activa).map((o, i) => (o.categoria === opcion.categoria ? i : -1))
    const anterior = Math.max(...anteriores, -1)
    setOpciones((prev) => prev.filter((_, i) => i !== activa))
    seleccionarOpcion(Math.max(0, anterior === -1 ? activa - 1 : anterior))
  }

  const cambiarRecomendada = (valor: boolean) =>
    // Una recomendada por categoría (o por envío, si no está dividido).
    setOpciones((prev) => prev.map((o, i) => ({
      ...o,
      recomendada: i === activa ? valor : o.categoria === opcion.categoria ? (valor ? false : o.recomendada) : o.recomendada,
    })))

  // Las opciones que ya hay quedan en la primera categoría. Descuento e IVA
  // pasan a ser del envío: se toman los de la opción activa.
  const dividirPorCategorias = () => {
    setCategorias([categoriaVacia()])
    setOpciones((prev) => prev.map((o) => ({ ...o, categoria: 0, descuentoPct: opcion.descuentoPct, ivaPct: opcion.ivaPct })))
  }

  const quitarDivision = () => {
    setCategorias([])
    setOpciones((prev) => prev.map((o) => ({ ...o, categoria: null })))
  }

  const agregarCategoria = () => {
    setCategorias((prev) => [...prev, categoriaVacia()])
    setOpciones((prev) => [...prev, opcionVacia(categorias.length, opcion)])
    seleccionarOpcion(opciones.length)
  }

  const eliminarCategoria = (c: number) => {
    if (categorias.length <= 1) return
    const quedan = opciones
      .filter((o) => o.categoria !== c)
      .map((o) => ({ ...o, categoria: o.categoria !== null && o.categoria > c ? o.categoria - 1 : o.categoria }))
    setCategorias((prev) => prev.filter((_, i) => i !== c))
    setOpciones(quedan)
    seleccionarOpcion(0)
  }

  const cambiarCategoria = (c: number, cambio: Partial<CategoriaForm>) =>
    setCategorias((prev) => prev.map((cat, i) => (i === c ? { ...cat, ...cambio } : cat)))

  // Con categorías, descuento e IVA son del envío: cambian en todas las opciones.
  const cambiarDescuentoIva = (campo: 'descuentoPct' | 'ivaPct', valor: number) =>
    porCategoria
      ? setOpciones((prev) => prev.map((o) => ({ ...o, [campo]: valor })))
      : actualizarActiva((o) => ({ ...o, [campo]: valor }))

  const resumenOpciones: ResumenOpcion[] = opciones.map((o, i) => ({
    codigo: codigoDe(i),
    nombre: o.nombre,
    total: calcularTotales(o.items, o.descuentoPct, o.ivaPct).total,
    cantidadItems: o.items.length,
    categoria: o.categoria,
    recomendada: o.recomendada,
    guardada: !!o.id,
  }))

  const handleGuardar = async (estado: 'borrador' | 'enviada') => {
    if (!clienteId || !usuario) {
      toast({ title: 'Selecciona un cliente', variant: 'destructive' })
      return
    }
    const sinNombre = categorias.findIndex((c) => !c.nombre.trim())
    if (sinNombre !== -1) {
      toast({ title: `Ponle nombre a la categoría ${ordenDe(sinNombre) + 1} (p. ej. "Puerta principal")`, variant: 'destructive' })
      return
    }
    const vacia = opciones.findIndex((o) => o.items.length === 0)
    if (vacia !== -1) {
      toast({
        title: opciones.length > 1
          ? `La opción ${codigoDe(vacia)} no tiene productos: agrégale alguno o elimínala`
          : 'Agrega al menos un producto',
        variant: 'destructive',
      })
      seleccionarOpcion(vacia)
      return
    }
    // Ítems en $0 sí, opciones en $0 no: el anticipo mínimo sería $0.
    const enCero = opciones.findIndex((o) => calcularTotales(o.items, o.descuentoPct, o.ivaPct).total <= 0)
    if (enCero !== -1) {
      toast({
        title: opciones.length > 1
          ? `La opción ${codigoDe(enCero)} suma $0: ponle precio a algún ítem`
          : 'La cotización suma $0: ponle precio a algún ítem',
        variant: 'destructive',
      })
      seleccionarOpcion(enCero)
      return
    }
    if (!fechaVencimiento) {
      toast({ title: 'Indica la fecha de vencimiento de la cotización', variant: 'destructive' })
      return
    }
    const anticipo = leerAnticipoSolicitado(anticipoPct)
    if (anticipo === undefined) {
      toast({ title: `El anticipo debe ser un número entero entre ${ANTICIPO_SOLICITADO_MIN}% y 100%, o quedar vacío`, variant: 'destructive' })
      return
    }
    try {
      if (modoEdicion && id && cargado) {
        // Se guarda el envío completo de una vez. Lo que vio el cliente ya no
        // vale: todo vuelve a borrador y hay que reenviarlo antes de cobrar.
        const guardada = await actualizarEnvio.mutateAsync({
          cotizacionId: id,
          cliente_id: clienteId,
          fecha_vencimiento: fechaVencimiento,
          notas: notas.trim() || null,
          anticipo_solicitado_pct: anticipo,
          mostrar_cantidad: mostrarCantidad,
          categorias: categorias.map((c) => ({
            id: c.id ?? null,
            nombre: c.nombre.trim(),
            tipo: c.tipo,
            tipo_personalizado_id: c.tipoPersonalizadoId ?? null,
          })),
          opciones: opciones.map((o) => ({
            id: o.id ?? null,
            categoria: o.categoria,
            nombre: o.nombre,
            descuento_pct: o.descuentoPct,
            iva_pct: o.ivaPct,
            recomendada: o.recomendada,
            items: o.items,
          })),
        })
        const esEnvio = opciones.length > 1 || porCategoria || !!cotizacionExistente?.grupo_id
        const quitadas = cargado.ids.filter((guardadaId) => !opciones.some((o) => o.id === guardadaId)).length
        const titulo = esEnvio
          ? cargado.enviado ? 'Envío actualizado — vuelve a borrador, márcalo como enviado de nuevo' : 'Envío actualizado'
          : cargado.enviado ? 'Cotización actualizada — vuelve a borrador, márcala como enviada de nuevo' : 'Cotización actualizada'
        toast({
          title: titulo,
          description: quitadas > 0
            ? `${quitadas === 1 ? 'Una opción quedó anulada' : `${quitadas} opciones quedaron anuladas`} (conservan su número).`
            : undefined,
          variant: 'success',
        })
        finalizarBorrador()
        navigate(`/cotizaciones/${guardada.id}`)
      } else if (modoAgregar && agregarA) {
        const nueva = await agregarOpcion.mutateAsync({
          origenId: agregarA,
          usuario_id: usuario.id,
          estado,
          opcion: {
            nombre: opcion.nombre,
            descuento_pct: opcion.descuentoPct,
            iva_pct: opcion.ivaPct,
            recomendada: opcion.recomendada,
            items: opcion.items,
          },
        })
        toast({ title: `Opción ${nueva.numero} agregada al envío`, variant: 'success' })
        finalizarBorrador()
        navigate(`/cotizaciones/${nueva.id}`)
      } else {
        const creada = await crearCotizacion.mutateAsync({
          cliente_id: clienteId,
          usuario_id: usuario.id,
          estado,
          fecha_vencimiento: fechaVencimiento,
          notas: notas || undefined,
          anticipo_solicitado_pct: anticipo,
          mostrar_cantidad: mostrarCantidad,
          categorias: porCategoria ? categorias : undefined,
          opciones: opciones.map((o) => ({
            nombre: o.nombre,
            descuento_pct: o.descuentoPct,
            iva_pct: o.ivaPct,
            categoria: o.categoria ?? undefined,
            recomendada: o.recomendada,
            items: o.items,
          })),
        })
        const sufijo = porCategoria
          ? ` con ${categorias.length} ${categorias.length === 1 ? 'categoría' : 'categorías'} y ${opciones.length} opciones`
          : opciones.length > 1 ? ` con ${opciones.length} opciones` : ''
        // El número lo asigna la base: se muestra para que el vendedor lo pueda dictar o buscar.
        const numero = numeroBaseEnvio(creada.numero)
        toast({
          title: (estado === 'borrador' ? `Borrador ${numero} guardado` : `Cotización ${numero} enviada`) + sufijo,
          variant: 'success',
        })
        finalizarBorrador()
        navigate('/cotizaciones')
      }
    } catch (error) {
      toast({ title: mensajeError(error, 'Error al guardar cotización'), variant: 'destructive' })
    }
  }

  if (
    (modoEdicion && (cargandoCotizacion || (!!cotizacionExistente && !cargado))) ||
    (modoAgregar && cargandoOrigen) ||
    (!modoEdicion && cargandoConfig)
  ) {
    return <PageLoader />
  }

  if (modoAgregar && envioOrigen && envioOrigen.estado !== 'borrador' && envioOrigen.estado !== 'enviada') {
    return (
      <p className="py-20 text-center text-muted-foreground">
        Solo se agregan opciones a un envío en borrador o enviado.
      </p>
    )
  }

  // Encabezado de la opción. Al agregar una opción a un envío se trabaja solo
  // la nueva; al crear o editar, el envío completo.
  const trabajaUna = modoAgregar
  const esOpcionDeEnvio = modoAgregar || opciones.length > 1 || porCategoria || !!opcion.etiqueta
  const etiquetaOpcion = modoAgregar ? 'nueva' : esOpcionDeEnvio ? codigoDe(activa) : null
  // Cliente, vencimiento y notas son de todo el envío: no se cambian desde una
  // opción que se agrega sola.
  const datosEnvioBloqueados = modoAgregar

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="-mb-2 flex min-w-0 items-center gap-2 xl:col-span-2">
        <Button
          data-volver
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 shrink-0"
          onClick={salir}
          title={numeroVolver ? `Volver a ${numeroBaseEnvio(numeroVolver)} sin guardar` : 'Volver a cotizaciones sin guardar'}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver
        </Button>
        <span className="truncate text-[13px] text-gris-500">
          {modoAgregar
            ? `Nueva opción para ${numeroVolver ? numeroBaseEnvio(numeroVolver) : 'el envío'}`
            : modoEdicion
              ? `Editando ${numeroVolver ?? 'la cotización'}`
              : 'Nueva cotización'}
        </span>
      </div>
      <ConfirmDialog
        open={confirmarSalir}
        onOpenChange={setConfirmarSalir}
        title="¿Salir sin guardar?"
        description={
          modoAgregar
            ? 'La opción nueva no se agregará y se borra lo que llevas. La cotización queda como estaba.'
            : modoEdicion
              ? 'Se descartan los cambios que hiciste. La cotización queda como estaba.'
              : 'Se borra la cotización que llevas armada.'
        }
        confirmLabel="Salir sin guardar"
        onConfirm={salirDescartando}
      />
      {recuperadoEn && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 xl:col-span-2"
        >
          <History className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            Recuperamos la cotización que tenías sin guardar ({haceCuanto(recuperadoEn)}).
          </span>
          <Button type="button" variant="outline" size="sm" onClick={descartarBorrador}>
            Descartar y empezar de nuevo
          </Button>
          <button
            type="button"
            onClick={() => setRecuperadoEn(null)}
            className="rounded p-1 hover:bg-amber-100"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <Tabs value={modo} onValueChange={cambiarModo}>
        <TabsList>
          <TabsTrigger value="referencia">Con referencia</TabsTrigger>
          <TabsTrigger value="predeterminada">Predeterminada</TabsTrigger>
          <TabsTrigger value="libre">Ítem libre</TabsTrigger>
        </TabsList>
        <TabsContent value="referencia" className="mt-4">
          <ConfiguradorProducto
            key={`configurador-${versionFormularios}`}
            claveRespaldo={claveParte(clave, 'configurador')}
            onAgregarItem={handleAgregarItem}
            edicion={edicionItem}
            onActualizarItem={handleActualizarItem}
            onCancelarEdicion={() => setEdicionItem(null)}
          />
        </TabsContent>
        <TabsContent value="predeterminada" className="mt-4">
          <PredeterminadaForm
            key={`predeterminada-${versionFormularios}`}
            claveRespaldo={claveParte(clave, 'predeterminada')}
            onAgregarItem={handleAgregarItem}
            edicion={edicionItem}
            onActualizarItem={handleActualizarItem}
            onCancelarEdicion={() => setEdicionItem(null)}
          />
        </TabsContent>
        <TabsContent value="libre" className="mt-4">
          <ItemLibreForm
            key={`libre-${versionFormularios}`}
            claveRespaldo={claveParte(clave, 'item-libre')}
            onAgregarItem={handleAgregarItem}
            edicion={edicionItem}
            onActualizarItem={handleActualizarItem}
            onCancelarEdicion={() => setEdicionItem(null)}
          />
        </TabsContent>
      </Tabs>
      <PanelCotizacion
        clienteId={clienteId}
        onClienteChange={setClienteId}
        fechaVencimiento={fechaVencimiento}
        onFechaVencimientoChange={setFechaVencimiento}
        notas={notas}
        onNotasChange={setNotas}
        anticipoPct={anticipoPct}
        onAnticipoPctChange={setAnticipoPct}
        mostrarCantidad={mostrarCantidad}
        onMostrarCantidadChange={setMostrarCantidad}
        items={items}
        onUpdateItem={handleUpdateItem}
        onRemoveItem={handleRemoveItem}
        descuentoPct={opcion.descuentoPct}
        onDescuentoChange={(v) => cambiarDescuentoIva('descuentoPct', v)}
        ivaPct={opcion.ivaPct}
        onIvaChange={(v) => cambiarDescuentoIva('ivaPct', v)}
        // Sin IVA en la vidriería no se ofrece, salvo que la cotización ya lo tenga (para poder quitarlo).
        mostrarIva={(config?.usa_iva ?? true) || opcion.ivaPct > 0}
        onGuardar={handleGuardar}
        isPending={crearCotizacion.isPending || actualizarEnvio.isPending || agregarOpcion.isPending}
        modoEdicion={modoEdicion}
        editandoIdx={edicionItem?.idx ?? null}
        onEditarItem={handleEditarItem}
        tarjetaOpciones={trabajaUna ? undefined : (
          <OpcionesEnvioCard
            categorias={categorias}
            opciones={resumenOpciones}
            activa={activa}
            onSeleccionar={seleccionarOpcion}
            onAgregarVacia={(c) => agregarOpcionVacia(c ?? opcion.categoria)}
            onDuplicar={duplicarOpcion}
            onEliminar={eliminarOpcion}
            onDividir={dividirPorCategorias}
            onQuitarDivision={quitarDivision}
            onAgregarCategoria={agregarCategoria}
            onEliminarCategoria={eliminarCategoria}
            onCambiarCategoria={cambiarCategoria}
            numeroCategoria={(c) => ordenDe(c) + 1}
            edicion={modoEdicion}
          />
        )}
        etiquetaOpcion={etiquetaOpcion}
        pideNombre={esOpcionDeEnvio}
        cantidadOpciones={trabajaUna ? 1 : opciones.length}
        recomendada={opcion.recomendada}
        onRecomendadaChange={esOpcionDeEnvio ? cambiarRecomendada : undefined}
        descuentoDelEnvio={opcionSueltaConCategoria ? 'bloqueado' : porCategoria ? 'editable' : null}
        nombreOpcion={opcion.nombre}
        onNombreOpcionChange={(v) => actualizarActiva((o) => ({ ...o, nombre: v }))}
        datosEnvioBloqueados={datosEnvioBloqueados}
      />
    </div>
  )
}
