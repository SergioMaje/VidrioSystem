import { useState, useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, Check, Pencil, RotateCcw, Search, ShoppingCart, X } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { InputDinero } from '@/components/shared/InputDinero'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { EmptyState } from '@/components/shared/EmptyState'
import { usePredeterminadas } from '@/hooks/usePredeterminadas'
import { useAuth } from '@/hooks/useAuth'
import { areaM2DeMedidas, calcularPrecioPredeterminada } from '@/lib/predeterminadas'
import { cn, formatCantidad, formatCOP } from '@/lib/utils'
import { guardarParte, leerParte } from '@/lib/borradorCotizacion'
import type { EdicionItem } from './ConfiguradorProducto'
import type { ItemCotizacion } from './PanelCotizacion'
import { adivinarSeccion } from '@/lib/secciones'
import type { CotizacionPredeterminada, Seccion } from '@/types/database'
import { SelectorSeccion } from './SelectorSeccion'
import { esAdministrador } from '@/lib/roles'
import { TextareaFormato } from '@/components/ui/textarea-formato'

interface PredeterminadaFormProps {
  onAgregarItem: (item: ItemCotizacion) => void
  edicion?: EdicionItem | null
  onActualizarItem?: (idx: number, item: ItemCotizacion) => void
  onCancelarEdicion?: () => void
  /** Dónde respaldar el ítem a medio escribir (localStorage). Sin clave no se respalda. */
  claveRespaldo?: string | null
}

type CamposPredeterminada = {
  predId: string
  descripcion: string
  anchoCm: string
  altoCm: string
  cantidad: string
  /** Solo cuenta si precioManual; si no, el precio sale de las medidas. */
  precioUnitario: string
  precioManual: boolean
  notas: string
  notasCotizacion: string
  /** La de la predeterminada o la elegida; null = la que dan las palabras. */
  seccion: Seccion | null
}

const VACIO: CamposPredeterminada = {
  predId: '',
  descripcion: '',
  anchoCm: '',
  altoCm: '',
  cantidad: '',
  precioUnitario: '',
  precioManual: false,
  notas: '',
  notasCotizacion: '',
  seccion: null,
}

const CLASE_TEXTAREA =
  'w-full resize-y rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

/**
 * Ítem armado desde una cotización predeterminada: se elige, se escriben las
 * medidas y el precio sale de máx(área, área mínima) × valor del m². Todo lo
 * precargado se puede cambiar solo para esta cotización.
 *
 * Como el ítem libre, no tiene referencia: no genera despiece ni materiales.
 */
export function PredeterminadaForm({
  onAgregarItem,
  edicion,
  onActualizarItem,
  onCancelarEdicion,
  claveRespaldo,
}: PredeterminadaFormProps) {
  const { usuario } = useAuth()
  const esAdmin = esAdministrador(usuario?.rol)
  const { data: predeterminadas, isLoading } = usePredeterminadas()
  const [campos, setCampos] = useState<CamposPredeterminada>(
    () => ({ ...VACIO, ...(leerParte<CamposPredeterminada>(claveRespaldo ?? null)?.valor ?? {}) }))
  const [busqueda, setBusqueda] = useState('')

  const cambiar = <K extends keyof CamposPredeterminada>(campo: K, valor: CamposPredeterminada[K]) =>
    setCampos((c) => ({ ...c, [campo]: valor }))

  const pred = useMemo(
    () => predeterminadas?.find((p) => p.id === campos.predId) ?? null,
    [predeterminadas, campos.predId]
  )
  const activas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return (predeterminadas ?? []).filter(
      (p) => p.activa && (!q || p.nombre.toLowerCase().includes(q) || p.descripcion.toLowerCase().includes(q)))
  }, [predeterminadas, busqueda])

  // Al entrar en edición se precarga el ítem; al salir, el formulario queda
  // limpio. Si el precio guardado no es el que dan sus medidas, se escribió a
  // mano y se respeta (se decide cuando llegan las predeterminadas).
  const habiaEdicion = useRef(false)
  const decidirManual = useRef<ItemCotizacion | null>(null)
  useEffect(() => {
    if (!edicion) {
      if (habiaEdicion.current) setCampos(VACIO)
      habiaEdicion.current = false
      decidirManual.current = null
      return
    }
    habiaEdicion.current = true
    const { item } = edicion
    setCampos({
      predId: item.predeterminada_id ?? '',
      descripcion: item.descripcion,
      anchoCm: item.ancho_cm != null ? String(item.ancho_cm) : '',
      altoCm: item.alto_cm != null ? String(item.alto_cm) : '',
      cantidad: String(item.cantidad),
      precioUnitario: item.precio_unitario ? String(Math.round(item.precio_unitario)) : '',
      precioManual: true,
      notas: item.notas ?? '',
      notasCotizacion: item.notas_cotizacion ?? '',
      seccion: item.seccion,
    })
    decidirManual.current = item
  }, [edicion])

  useEffect(() => {
    const item = decidirManual.current
    if (!item || !predeterminadas) return
    decidirManual.current = null
    const p = predeterminadas.find((x) => x.id === item.predeterminada_id)
    const calculado = p ? calcularPrecioPredeterminada(p, item.ancho_cm ?? 0, item.alto_cm ?? 0) : null
    if (calculado && calculado.precio === Math.round(item.precio_unitario)) cambiar('precioManual', false)
  }, [predeterminadas, edicion])

  // Se respalda el ítem nuevo a medio escribir; el que se edita vive en la cotización.
  useEffect(() => {
    if (edicion || !claveRespaldo) return
    guardarParte(claveRespaldo, campos.predId ? campos : null)
  }, [edicion, claveRespaldo, campos])

  const elegir = (p: CotizacionPredeterminada) => {
    setCampos((c) => ({
      ...c,
      predId: p.id,
      descripcion: p.descripcion,
      notas: p.notas ?? '',
      notasCotizacion: p.notas_cotizacion ?? '',
      seccion: p.seccion,
      // Las medidas que ya se escribieron se conservan; si no hay, las sugeridas.
      anchoCm: c.anchoCm || (p.ancho_sugerido_cm != null ? String(p.ancho_sugerido_cm) : ''),
      altoCm: c.altoCm || (p.alto_sugerido_cm != null ? String(p.alto_sugerido_cm) : ''),
      // Sin valor del m² no hay nada que calcular: el precio va a mano.
      precioManual: p.precio_m2 == null,
      precioUnitario: '',
    }))
    setBusqueda('')
  }

  const ancho = parseFloat(campos.anchoCm) || 0
  const alto = parseFloat(campos.altoCm) || 0
  const unidades = Math.max(1, Math.floor(parseFloat(campos.cantidad) || 1))
  const calculo = pred ? calcularPrecioPredeterminada(pred, ancho, alto) : null
  const precio = campos.precioManual
    ? Math.max(0, parseFloat(campos.precioUnitario) || 0)
    : calculo?.precio ?? 0
  const total = unidades * precio

  const porM2 = pred?.precio_m2 != null
  // Sin medidas no hay precio que calcular, salvo que se escriba a mano. Si la
  // predeterminada no tiene valor del m², el precio hay que escribirlo (puede ser 0).
  const puedeGuardar =
    !!campos.predId &&
    campos.descripcion.trim().length > 0 &&
    (porM2 ? calculo !== null || campos.precioManual : campos.precioUnitario !== '')

  const construirItem = (): ItemCotizacion => ({
    plantilla_id: null,
    referencia_id: null,
    predeterminada_id: campos.predId || null,
    // La de la predeterminada o la elegida; vacía, la base la adivina.
    seccion: campos.seccion,
    descripcion: campos.descripcion.trim(),
    ancho_cm: ancho > 0 ? ancho : null,
    alto_cm: alto > 0 ? alto : null,
    area_m2: areaM2DeMedidas(ancho, alto),
    medidas_irregulares: false,
    ancho_sup_cm: null,
    ancho_inf_cm: null,
    alto_izq_cm: null,
    alto_der_cm: null,
    cantidad: unidades,
    precio_unitario: precio,
    precio_total: total,
    color_perfil: null,
    lado_medicion: null,
    lado_corredizo: null,
    opciones: [],
    notas: campos.notas.trim() || null,
    notas_cotizacion: campos.notasCotizacion.trim() || null,
  })

  const guardarItem = () => {
    if (!puedeGuardar) return
    const item = construirItem()
    if (edicion && onActualizarItem) {
      onActualizarItem(edicion.idx, item)
    } else {
      onAgregarItem(item)
      setCampos(VACIO)
    }
  }

  if (isLoading) return <LoadingSpinner className="py-12" />

  // ── Sin elegir: buscador ──
  if (!campos.predId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cotización predeterminada</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(predeterminadas ?? []).every((p) => !p.activa) ? (
            <EmptyState
              icon={Bookmark}
              title="Aún no hay predeterminadas"
              description={esAdmin
                ? 'Créalas en Cotizaciones › Predeterminadas, o guarda un ítem libre de esta cotización como predeterminada.'
                : 'Un administrador puede crearlas en Cotizaciones › Predeterminadas.'}
              action={esAdmin ? (
                <Button asChild variant="outline" size="sm">
                  <Link to="/cotizaciones?tab=predeterminadas">Ir a Predeterminadas</Link>
                </Button>
              ) : undefined}
            />
          ) : (
            <>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar predeterminada..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && activas.length > 0) {
                      e.preventDefault()
                      elegir(activas[0])
                    }
                  }}
                  className="pl-9"
                  aria-label="Buscar predeterminada"
                />
              </div>
              {activas.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Ninguna coincide</p>
              ) : (
                <ul className="max-h-96 divide-y overflow-y-auto rounded-md border">
                  {activas.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => elegir(p)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      >
                        <Bookmark className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{p.nombre}</span>
                          <span className="block truncate text-xs text-muted-foreground">{p.descripcion}</span>
                        </span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {p.precio_m2 != null ? `${formatCOP(p.precio_m2)}/m²` : <span className="font-sans">Precio a mano</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>
    )
  }

  // ── Elegida: medidas, precio y textos ──
  return (
    <div className="space-y-4" data-campos-flechas>
      {edicion && (
        <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-sm text-primary">
          <span className="flex items-center gap-1.5 font-medium">
            <Pencil className="h-3.5 w-3.5" />
            Editando ítem {edicion.idx + 1}
          </span>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{pred?.nombre ?? 'Predeterminada'}</span>
            </CardTitle>
            {pred && (
              <p className="mt-1 text-xs text-muted-foreground">
                {pred.precio_m2 != null ? `${formatCOP(pred.precio_m2)}/m²` : 'Sin valor del m²: el precio se escribe a mano'}
                {pred.area_minima_m2 != null && ` · mínimo ${formatCantidad(pred.area_minima_m2)} m²`}
                {!pred.activa && ' · archivada'}
              </p>
            )}
          </div>
          {!edicion && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setCampos(VACIO)}>
              <X className="mr-1 h-3.5 w-3.5" />
              Cambiar
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="descripcion-pred">
              Descripción <span className="text-destructive">*</span>
            </Label>
            <Input
              id="descripcion-pred"
              value={campos.descripcion}
              onChange={(e) => cambiar('descripcion', e.target.value)}
            />
          </div>

          <SelectorSeccion
            id="seccion-pred"
            elegida={campos.seccion}
            sugerida={adivinarSeccion(campos.descripcion)}
            onCambiar={(s) => cambiar('seccion', s)}
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="ancho-pred">
                Ancho (cm) {porM2 && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id="ancho-pred"
                type="number"
                min={0}
                value={campos.anchoCm}
                onChange={(e) => cambiar('anchoCm', e.target.value)}
                autoFocus={!edicion}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="alto-pred">
                Alto (cm) {porM2 && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id="alto-pred"
                type="number"
                min={0}
                value={campos.altoCm}
                onChange={(e) => cambiar('altoCm', e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="cantidad-pred">Cantidad (opcional)</Label>
              <Input
                id="cantidad-pred"
                type="number"
                min={1}
                placeholder="1"
                value={campos.cantidad}
                onChange={(e) => cambiar('cantidad', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="precio-pred">
                Precio unitario {!porM2 && <span className="text-destructive">*</span>}
              </Label>
              <InputDinero
                id="precio-pred"
                value={campos.precioManual ? campos.precioUnitario : calculo ? String(calculo.precio) : ''}
                onChange={(v) => setCampos((c) => ({ ...c, precioUnitario: v, precioManual: true }))}
                inputClassName={cn(campos.precioManual && porM2 && 'border-amber-400')}
              />
            </div>
          </div>
          <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            {!porM2 ? (
              <span>Esta predeterminada no tiene valor del m²: escribe el precio.</span>
            ) : campos.precioManual ? (
              <>
                <span className="text-amber-700">Precio escrito a mano: no cambia con las medidas.</span>
                {pred && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    onClick={() => setCampos((c) => ({ ...c, precioManual: false, precioUnitario: '' }))}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Volver al calculado
                  </button>
                )}
              </>
            ) : calculo ? (
              <span>
                <span className="font-mono text-foreground">{formatCantidad(calculo.areaCobrada)} m²</span>
                {' × '}
                <span className="font-mono text-foreground">{formatCOP(calculo.precioM2)}</span>
                {calculo.aplicaMinimo && ` (área real ${formatCantidad(calculo.area)} m², se cobra el mínimo)`}
              </span>
            ) : (
              <span>Escribe ancho y alto para calcular el precio.</span>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="notas-pred">Especificaciones</Label>
            <TextareaFormato
              id="notas-pred"
              className={CLASE_TEXTAREA}
              rows={3}
              value={campos.notas}
              onChange={(e) => cambiar('notas', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Para producción: salen en la orden, no en la cotización.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notas-cotizacion-pred">Notas</Label>
            <TextareaFormato
              id="notas-cotizacion-pred"
              className={CLASE_TEXTAREA}
              rows={2}
              value={campos.notasCotizacion}
              onChange={(e) => cambiar('notasCotizacion', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Para el cliente: salen en la cotización, debajo de este ítem.</p>
          </div>

          <Separator />

          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Total {unidades > 1 && `(${unidades} und)`}
            </span>
            <span className="font-mono text-lg font-bold text-primary">{formatCOP(total)}</span>
          </div>

          {edicion ? (
            <div className="flex w-full gap-2">
              <Button variant="outline" className="flex-1" onClick={onCancelarEdicion}>
                Cancelar
              </Button>
              <Button className="flex-1" onClick={guardarItem} disabled={!puedeGuardar}>
                <Check className="mr-2 h-4 w-4" />
                Guardar cambios
              </Button>
            </div>
          ) : (
            <Button className="w-full" onClick={guardarItem} disabled={!puedeGuardar}>
              <ShoppingCart className="mr-2 h-4 w-4" />
              Agregar a cotización
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
