import { useState, type ReactNode } from 'react'
import { CampoFecha } from '@/components/shared/CampoFecha'
import { Loader2, Trash2, Pencil, ShoppingCart, FileText, UserPlus, Star, BookmarkPlus, Wallet } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { InputDinero } from '@/components/shared/InputDinero'
import { ClienteFormDialog } from '@/pages/clientes/ClienteFormDialog'
import { PredeterminadaDialog } from '@/pages/cotizaciones/PredeterminadaDialog'
import type { PredeterminadaInput } from '@/hooks/usePredeterminadas'
import { useAuth } from '@/hooks/useAuth'
import { esItemConvertible, valoresDesdeItem } from '@/lib/predeterminadas'
import { seccionVisible } from '@/lib/secciones'
import { EtiquetasSecciones } from '@/pages/cotizaciones/CarpetasSecciones'
import { useClientes } from '@/hooks/useClientes'
import { resumenOpciones } from '@/lib/opciones'
import { formatCantidad, formatCOP, cn, nombreCompleto } from '@/lib/utils'
import { calcularTotales } from '@/lib/cotizaciones'
import { ANTICIPO_SOLICITADO_MIN, leerAnticipoSolicitado, textoAnticipoSolicitado } from '@/lib/pagos'
import { detalleMedidasPorLado, medidasDeItem, nombreColorPerfil } from '@/lib/produccion'
import { LADO_MEDICION_LABELS, textoLadoCorredizo } from '@/lib/lados'
import type { CotizacionItem } from '@/types/database'
import { esAdministrador } from '@/lib/roles'
import { TextareaFormato } from '@/components/ui/textarea-formato'
import { TextoConFormato } from '@/components/shared/TextoConFormato'

/** Un ítem antes de guardarse: sin id, cotización ni posición (las pone la base). */
export type ItemCotizacion = Omit<CotizacionItem, 'id' | 'cotizacion_id' | 'posicion'>

interface PanelCotizacionProps {
  clienteId: string
  onClienteChange: (id: string) => void
  fechaVencimiento: string
  onFechaVencimientoChange: (v: string) => void
  notas: string
  onNotasChange: (v: string) => void
  /** % de anticipo que pide el envío, tal como se escribe; vacío = sin condiciones de pago. */
  anticipoPct: string
  onAnticipoPctChange: (v: string) => void
  /** El cliente ve cantidad y precio unitario de cada producto; es del envío. */
  mostrarCantidad: boolean
  onMostrarCantidadChange: (v: boolean) => void
  items: ItemCotizacion[]
  onUpdateItem: (idx: number, field: 'cantidad' | 'precio_unitario', value: number) => void
  onRemoveItem: (idx: number) => void
  descuentoPct: number
  onDescuentoChange: (v: number) => void
  ivaPct: number
  onIvaChange: (v: number) => void
  /** False si la vidriería no cobra IVA: no aparece el campo. */
  mostrarIva?: boolean
  onGuardar: (estado: 'borrador' | 'enviada') => void
  isPending: boolean
  modoEdicion?: boolean
  editandoIdx?: number | null
  onEditarItem?: (idx: number) => void
  /** Tarjeta para armar las opciones del envío (ver OpcionesEnvioCard). */
  tarjetaOpciones?: ReactNode
  /** Código de la opción en pantalla ("B", "2B"); null en una cotización suelta. */
  etiquetaOpcion?: string | null
  /** Nombre de la categoría de la opción en pantalla, al editar una de un envío por categorías. */
  categoriaOpcion?: string
  /** Pide el nombre de la opción: hay varias, o es una opción de un envío existente. */
  pideNombre?: boolean
  /** Opciones que se guardan; cambia el texto del botón Enviar. */
  cantidadOpciones?: number
  recomendada?: boolean
  onRecomendadaChange?: (v: boolean) => void
  /**
   * Con categorías, descuento e IVA son del envío. 'editable': se cambian para
   * todas las opciones; 'bloqueado': se trabaja una sola opción y no se tocan.
   */
  descuentoDelEnvio?: 'editable' | 'bloqueado' | null
  nombreOpcion?: string
  onNombreOpcionChange?: (v: string) => void
  /** Al agregar una opción, cliente, vencimiento, notas, anticipo y cantidad son del envío y no se tocan. */
  datosEnvioBloqueados?: boolean
}

export function PanelCotizacion({
  clienteId,
  onClienteChange,
  fechaVencimiento,
  onFechaVencimientoChange,
  notas,
  onNotasChange,
  anticipoPct,
  onAnticipoPctChange,
  mostrarCantidad,
  onMostrarCantidadChange,
  items,
  onUpdateItem,
  onRemoveItem,
  descuentoPct,
  onDescuentoChange,
  ivaPct,
  onIvaChange,
  mostrarIva = true,
  onGuardar,
  isPending,
  modoEdicion = false,
  editandoIdx = null,
  onEditarItem,
  tarjetaOpciones,
  etiquetaOpcion = null,
  categoriaOpcion,
  pideNombre = false,
  cantidadOpciones = 1,
  recomendada = false,
  onRecomendadaChange,
  descuentoDelEnvio = null,
  nombreOpcion = '',
  onNombreOpcionChange,
  datosEnvioBloqueados = false,
}: PanelCotizacionProps) {
  const { data: clientes } = useClientes()
  // El cliente se crea aquí mismo, sin salir: navegar perdería los ítems ya cargados.
  const [nuevoClienteOpen, setNuevoClienteOpen] = useState(false)
  const sinClientes = !!clientes && clientes.length === 0
  // Atajo del admin: un ítem libre con medidas se guarda como predeterminada.
  const { usuario } = useAuth()
  const esAdmin = esAdministrador(usuario?.rol)
  const [nuevaPredeterminada, setNuevaPredeterminada] = useState<Partial<PredeterminadaInput> | null>(null)

  const { subtotal, total } = calcularTotales(items, descuentoPct, ivaPct)

  // Puede haber ítems en $0 (algo incluido), pero no una cotización en $0: el
  // anticipo mínimo sería $0 y se podría producir sin cobrar.
  const enCero = items.length > 0 && total <= 0
  const anticipo = leerAnticipoSolicitado(anticipoPct)
  const puedeGuardar = !!clienteId && items.length > 0 && !enCero && !!fechaVencimiento && anticipo !== undefined
  const variasOpciones = cantidadOpciones > 1
  const etiquetaVisible = etiquetaOpcion

  return (
    <div className="flex flex-col gap-4 h-full" data-campos-flechas>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShoppingCart className="h-4 w-4" />
            Cotización
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            {sinClientes ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2">
                <span className="text-sm text-muted-foreground">Aún no hay clientes.</span>
                <Button type="button" size="sm" onClick={() => setNuevoClienteOpen(true)}>
                  <UserPlus className="mr-2 h-4 w-4" />
                  Crear cliente
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Select value={clienteId} onValueChange={onClienteChange} disabled={datosEnvioBloqueados}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Selecciona un cliente…" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientes?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {nombreCompleto(c)}{c.empresa ? ` — ${c.empresa}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  title="Nuevo cliente"
                  aria-label="Nuevo cliente"
                  disabled={datosEnvioBloqueados}
                  onClick={() => setNuevoClienteOpen(true)}
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cotizacion-vencimiento">Fecha de vencimiento <span className="text-destructive">*</span></Label>
            <CampoFecha
              id="cotizacion-vencimiento"
              etiqueta="Fecha de vencimiento"
              valor={fechaVencimiento}
              onCambio={onFechaVencimientoChange}
              disabled={datosEnvioBloqueados}
            />
            <p className="text-xs text-muted-foreground">
              {datosEnvioBloqueados
                ? 'Cliente, vencimiento, notas y anticipo son los del envío.'
                : 'Hasta cuándo es válido el precio cotizado.'}
            </p>
          </div>
        </CardContent>
      </Card>

      {tarjetaOpciones}

      <Card className="flex-1">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {etiquetaVisible
              ? etiquetaVisible === 'nueva' ? 'Ítems de la nueva opción' : `Ítems de la opción ${etiquetaVisible}`
              : 'Ítems'}
            {items.length > 0 && <span className="ml-2 text-sm font-normal text-muted-foreground">({items.length})</span>}
          </CardTitle>
          {categoriaOpcion && (
            <p className="text-xs text-muted-foreground">Categoría: {categoriaOpcion}</p>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {pideNombre && onNombreOpcionChange && (
            <div className="space-y-1">
              <Label className="text-xs">Nombre de la opción (lo ve el cliente)</Label>
              <Input
                value={nombreOpcion}
                onChange={(e) => onNombreOpcionChange(e.target.value)}
                placeholder="Ej.: Templado 5 mm, Aluminio negro…"
                maxLength={60}
                className="h-8 text-sm"
              />
              {onRecomendadaChange && (
                <button
                  type="button"
                  onClick={() => onRecomendadaChange(!recomendada)}
                  aria-pressed={recomendada}
                  className={cn(
                    'mt-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-xs transition-colors',
                    recomendada ? 'font-medium text-amber-700' : 'text-muted-foreground hover:text-foreground'
                  )}
                  title="En el documento, esta opción lleva la cinta ★ Recomendada"
                >
                  <Star className={cn('h-3.5 w-3.5', recomendada && 'fill-amber-400 text-amber-500')} />
                  {recomendada ? 'Recomendada al cliente' : 'Marcar como recomendada'}
                </button>
              )}
            </div>
          )}
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <FileText className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                Configura un producto y haz clic en<br />"Agregar a cotización"
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'rounded-md border p-3 space-y-2',
                    editandoIdx === idx && 'border-primary ring-1 ring-primary'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="text-sm font-medium leading-snug">{item.descripcion}</p>
                      <EtiquetasSecciones secciones={[seccionVisible(item)].filter((s) => s != null)} />
                      {item.predeterminada_id ? (
                        <span className="inline-block rounded border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                          Predeterminada — sin plantilla
                        </span>
                      ) : !item.referencia_id && (
                        <span className="inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          Manual — sin plantilla
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      {esAdmin && esItemConvertible(item) && !!item.descripcion.trim() && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-primary"
                          title="Guardar como predeterminada"
                          aria-label="Guardar como predeterminada"
                          onClick={() => setNuevaPredeterminada(valoresDesdeItem(item))}
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {onEditarItem && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-primary"
                          onClick={() => onEditarItem(idx)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive"
                        onClick={() => onRemoveItem(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {(item.ancho_cm || item.alto_cm) && (
                      <div className="flex justify-between">
                        <span>Medidas</span>
                        <span className="font-mono text-foreground">
                          {item.ancho_cm ?? '—'} × {item.alto_cm ?? '—'} cm
                          {item.area_m2 != null && ` (${formatCantidad(item.area_m2)} m²)`}
                        </span>
                      </div>
                    )}
                    {detalleMedidasPorLado(medidasDeItem(item)) && (
                      <p className="text-amber-700">{detalleMedidasPorLado(medidasDeItem(item))}</p>
                    )}
                    {item.color_perfil && (
                      <div className="flex items-center justify-between">
                        <span>Color</span>
                        <span className="flex items-center gap-1.5 text-foreground">
                          <span
                            className="h-2.5 w-2.5 rounded-full border"
                            style={{ backgroundColor: item.color_perfil }}
                          />
                          {nombreColorPerfil(item.color_perfil) ?? item.color_perfil}
                        </span>
                      </div>
                    )}
                    {item.lado_corredizo && (
                      <div className="flex justify-between">
                        <span>Medido desde</span>
                        <span className="text-foreground">{LADO_MEDICION_LABELS[item.lado_medicion ?? 'exterior']}</span>
                      </div>
                    )}
                    {item.lado_corredizo && (
                      <p className="text-foreground">
                        {textoLadoCorredizo(item.lado_corredizo, item.lado_medicion)}
                      </p>
                    )}
                  </div>
                  {item.opciones?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {resumenOpciones(item.opciones).map((etiqueta) => (
                        <span
                          key={etiqueta}
                          className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        >
                          {etiqueta}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.notas && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      <span className="font-medium">Especificaciones:</span> <TextoConFormato texto={item.notas} />
                    </p>
                  )}
                  {item.notas_cotizacion && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      <span className="font-medium">Notas:</span> <TextoConFormato texto={item.notas_cotizacion} />
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Cantidad</Label>
                      <InputCantidad
                        cantidad={item.cantidad}
                        onChange={(n) => onUpdateItem(idx, 'cantidad', n)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Precio unit.</Label>
                      <InputDinero
                        value={item.precio_unitario ? String(item.precio_unitario) : ''}
                        onChange={(d) => onUpdateItem(idx, 'precio_unitario', Number(d) || 0)}
                        inputClassName="h-7 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end text-xs font-mono font-semibold text-primary">
                    {formatCOP(item.precio_total)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-mono">{formatCOP(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-sm gap-4">
            <span className="text-muted-foreground shrink-0">Descuento (%)</span>
            <Input
              type="number"
              min={0}
              max={100}
              value={descuentoPct}
              onChange={(e) => onDescuentoChange(parseFloat(e.target.value) || 0)}
              disabled={descuentoDelEnvio === 'bloqueado'}
              className="h-7 w-20 text-right font-mono text-sm"
            />
          </div>
          {mostrarIva && (
            <div className="flex items-center justify-between text-sm gap-4">
              <span className="text-muted-foreground shrink-0">IVA (%)</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={ivaPct}
                onChange={(e) => onIvaChange(parseFloat(e.target.value) || 0)}
                disabled={descuentoDelEnvio === 'bloqueado'}
                className="h-7 w-20 text-right font-mono text-sm"
              />
            </div>
          )}
          {descuentoDelEnvio && (
            <p className="text-xs text-muted-foreground">
              {`${mostrarIva ? 'Descuento e IVA' : 'El descuento'} ${
                descuentoDelEnvio === 'editable'
                  ? `${mostrarIva ? 'aplican' : 'aplica'} a todo el envío.`
                  : `${mostrarIva ? 'son los' : 'es el'} del envío.`
              }`}
            </p>
          )}
          <Separator />
          <div className="flex items-center justify-between font-bold">
            <span>Total{etiquetaVisible && etiquetaVisible !== 'nueva' ? ` opción ${etiquetaVisible}` : ''}</span>
            <span className="font-mono text-primary">{formatCOP(total)}</span>
          </div>
          {enCero && (
            <p className="text-xs text-destructive">
              La cotización no puede quedar en $0: ponle precio a algún ítem.
            </p>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-4 text-sm">
              <Label htmlFor="anticipo-cotizacion" className="shrink-0 font-normal text-muted-foreground">
                Anticipo para producción (%)
              </Label>
              <Input
                id="anticipo-cotizacion"
                type="text"
                inputMode="numeric"
                placeholder="Sin pedir"
                value={anticipoPct}
                onChange={(e) => onAnticipoPctChange(e.target.value)}
                disabled={datosEnvioBloqueados}
                aria-invalid={anticipo === undefined}
                className="h-7 w-24 text-right font-mono text-sm"
              />
            </div>
            {anticipo === undefined ? (
              <p className="text-xs text-destructive">
                {`Escribe un número entero entre ${ANTICIPO_SOLICITADO_MIN} y 100, o déjalo vacío.`}
              </p>
            ) : anticipo === null ? (
              <p className="text-xs text-muted-foreground">Vacío: la cotización no dice cuánto anticipo pide.</p>
            ) : (
              // Mismo recuadro azul que en el detalle de la cotización.
              <p className="flex items-start gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm font-medium text-primary">
                <Wallet className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {`${textoAnticipoSolicitado(anticipo, total)}.${datosEnvioBloqueados ? ' Es el del envío.' : variasOpciones ? ' Aplica a todo el envío.' : ''}`}
                </span>
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={mostrarCantidad}
                onChange={(e) => onMostrarCantidadChange(e.target.checked)}
                disabled={datosEnvioBloqueados}
              />
              Mostrar cantidad y precio unitario al cliente
            </label>
            <p className="text-xs text-muted-foreground">
              {mostrarCantidad
                ? 'La cotización, el recibo y la cuenta de cobro muestran cantidad y precio unitario.'
                : 'Sin marcar, cada producto sale solo con su total.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Notas</Label>
            <TextareaFormato
              className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              rows={2}
              placeholder={variasOpciones ? 'Notas para el cliente (aplican a todas las opciones)...' : 'Notas para el cliente…'}
              value={notas}
              onChange={(e) => onNotasChange(e.target.value)}
              disabled={datosEnvioBloqueados}
            />
          </div>

          <div className="flex gap-2 pt-1">
            {modoEdicion ? (
              <Button
                className="flex-1 text-sm"
                disabled={!puedeGuardar || isPending}
                onClick={() => onGuardar('enviada')}
              >
                {isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Guardar cambios
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  className="flex-1 text-sm"
                  disabled={!puedeGuardar || isPending}
                  onClick={() => onGuardar('borrador')}
                >
                  {isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Borrador
                </Button>
                <Button
                  className="flex-1 text-sm"
                  disabled={!puedeGuardar || isPending}
                  onClick={() => onGuardar('enviada')}
                >
                  {variasOpciones ? `Enviar ${cantidadOpciones} opciones` : 'Enviar'}
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <ClienteFormDialog
        open={nuevoClienteOpen}
        onOpenChange={setNuevoClienteOpen}
        onCreado={(cliente) => onClienteChange(cliente.id)}
      />
      <PredeterminadaDialog
        open={nuevaPredeterminada !== null}
        onOpenChange={(abierto) => !abierto && setNuevaPredeterminada(null)}
        valoresIniciales={nuevaPredeterminada}
      />
    </div>
  )
}

/**
 * Cantidad de un ítem. Se puede dejar vacía: un ítem sin cantidad es un
 * producto individual (1). El campo queda vacío mientras se escribe en vez de
 * saltar a 1 al borrar.
 */
function InputCantidad({ cantidad, onChange }: { cantidad: number; onChange: (n: number) => void }) {
  const [texto, setTexto] = useState(String(cantidad))
  // Si la cantidad cambia desde afuera (p. ej. al editar el ítem), se refleja aquí.
  const [anterior, setAnterior] = useState(cantidad)
  if (cantidad !== anterior) {
    setAnterior(cantidad)
    if ((Number(texto) || 1) !== cantidad) setTexto(String(cantidad))
  }
  return (
    <Input
      type="number"
      min={1}
      placeholder="1"
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value)
        const n = Math.floor(parseFloat(e.target.value))
        onChange(n > 0 ? n : 1)
      }}
      className="h-7 text-sm"
    />
  )
}
