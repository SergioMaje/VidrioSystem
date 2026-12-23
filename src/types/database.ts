export interface Usuario {
  id: string
  nombre: string
  apellido: string
  email: string
  rol: 'dueno' | 'admin' | 'vendedor' | 'bodega'
  activo: boolean
  empresa_id: string
  /** Entró con una contraseña temporal: la app le pide cambiarla antes de seguir. */
  debe_cambiar_password: boolean
  /** Borrado por el admin pero con registros a su nombre: se guarda por el historial. */
  eliminado_at?: string | null
  created_at: string
  updated_at: string
}

export interface Categoria {
  id: string
  nombre: string
  descripcion: string | null
  icono: string | null
  activa: boolean
  created_at: string
}

export interface UnidadMedida {
  id: string
  nombre: string
  simbolo: string
  tipo: 'area' | 'longitud' | 'unidad' | 'peso' | 'volumen'
  created_at: string
}

export interface Proveedor {
  id: string
  nombre: string
  contacto: string | null
  telefono: string | null
  email: string | null
  direccion: string | null
  nit: string | null
  activo: boolean
  created_at: string
  updated_at: string
}

export interface ProveedorCuentaPago {
  id: string
  proveedor_id: string
  alias: string | null
  banco: string
  tipo_cuenta: string
  numero_cuenta: string
  titular: string
  created_at: string
  updated_at: string
}

/** Cuenta propia de la vidrieria, la que se le muestra al cliente para que transfiera. */
export interface CuentaPagoEmpresa {
  id: string
  alias: string | null
  banco: string
  tipo_cuenta: string
  numero_cuenta: string
  titular: string
  activo: boolean
  orden: number
  created_at: string
  updated_at: string
}

/**
 * Identidad de la vidrieria para el membrete de los documentos. Es una fila unica: la
 * tabla tiene un indice que impide que exista una segunda.
 */
export interface ConfiguracionEmpresa {
  id: string
  empresa_id: string
  nombre: string
  eslogan: string | null
  nit: string | null
  direccion: string | null
  ciudad: string | null
  telefono: string | null
  email: string | null
  /** Ruta dentro del bucket `empresa`, no la URL publica. */
  logo_path: string | null
  /**
   * Agradecimiento al final del recibo de pago; {empresa} se reemplaza por el
   * nombre. Null: el texto por defecto (MENSAJE_RECIBO_DEFECTO en src/lib/recibos.ts).
   */
  mensaje_recibo: string | null
  /**
   * Condiciones al pie de la cotización, una por línea. Null: las por defecto
   * (CONDICIONES_DEFECTO en src/lib/condiciones.ts).
   */
  condiciones_cotizacion: string | null
  /** La vidriería cobra IVA. False: las cotizaciones nuevas salen con 0% y sin el campo. */
  usa_iva: boolean
  /** % con el que arranca una cotización nueva cuando usa_iva es true. */
  iva_pct: number
  /** Minutos antes de la salida general en que se recuerda anotar la asistencia (15, 30, 45 o 60). */
  minutos_recordatorio_asistencia: number
  /** En días no laborales, si el rato entre la primera y la segunda jornada también se paga como extra. */
  almuerzo_pagado_no_laboral: boolean
  created_at: string
  updated_at: string
}

/** Rol de un item de inventario dentro de las opciones adicionales del configurador. */
export type RolConfigurador = 'vidrio' | 'chapa' | 'pelicula'

export type VidrioTipo = 'crudo' | 'templado' | 'laminado'

/** De dónde sale el material: bodega, retal recuperado, o se compra sobre pedido. */
export type ClaseInventario = 'stock_normal' | 'desperdicio' | 'sobre_pedido'

export interface ItemInventario {
  id: string
  codigo: string
  nombre: string
  descripcion: string | null
  categoria_id: string
  unidad_medida_id: string
  proveedor_id: string | null
  stock_actual: number
  stock_minimo: number
  precio_costo: number
  precio_venta: number
  activo: boolean
  /** Si es null, se infiere de la categoria y del nombre (ver src/lib/opciones.ts). */
  rol_configurador: RolConfigurador | null
  vidrio_tipo: VidrioTipo | null
  vidrio_calibre_mm: number | null
  vidrio_acabado: string | null
  clase_inventario: ClaseInventario
  /** Lámina/item raíz del que salió este recorte. Nunca apunta a otro recorte. */
  item_origen_id: string | null
  /** Medidas del recorte. Null en cualquier item que no sea 'desperdicio'. */
  ancho_cm: number | null
  alto_cm: number | null
  created_at: string
  updated_at: string
  categoria?: Categoria
  unidad_medida?: UnidadMedida
  proveedor?: Proveedor
  item_origen?: ItemInventario
}

export interface MovimientoInventario {
  id: string
  item_id: string
  /** `reintegro_anulacion`: devuelve al stock lo que descontó una venta anulada. */
  tipo: 'entrada' | 'salida' | 'ajuste' | 'produccion' | 'reintegro_anulacion'
  cantidad: number
  cantidad_anterior: number
  cantidad_posterior: number
  motivo: string | null
  referencia: string | null
  usuario_id: string
  created_at: string
  item?: ItemInventario
}

export interface TipoProducto {
  id: string
  nombre: 'ventana' | 'puerta' | 'division' | 'espejo' | 'otro'
  descripcion: string | null
  activo: boolean
}

/** Carpeta de una cotización: el mismo tipo del catálogo (ver `src/lib/secciones.ts`). */
export type Seccion = TipoProducto['nombre']

export interface PlantillaProducto {
  id: string
  tipo_producto_id: string
  nombre: string
  descripcion: string | null
  requiere_medidas: boolean
  activa: boolean
  created_at: string
  updated_at: string
  tipo_producto?: TipoProducto
  componentes?: PlantillaComponente[]
}

export interface PlantillaComponente {
  id: string
  plantilla_id: string
  item_id: string
  formula: 'area' | 'perimetro' | 'ancho' | 'alto' | 'fijo'
  cantidad_fija: number | null
  desperdicio_pct: number
  obligatorio: boolean
  item?: ItemInventario
}

export interface Cliente {
  id: string
  nombre: string
  apellido: string
  empresa: string | null
  tipo: 'natural' | 'juridico'
  documento: string | null
  telefono: string | null
  email: string | null
  direccion: string | null
  ciudad: string | null
  activo: boolean
  /** Plazo de sus cuentas de cobro, contado desde la entrega. Solo lo cambia un admin. */
  dias_credito: number
  /** Tope de lo que puede deber a crédito. Null = sin tope. */
  cupo_credito: number | null
  /** Color de su esfera (ver `COLORES_CLIENTE`). Null = gris por defecto. */
  color: string | null
  created_at: string
  updated_at: string
}

/**
 * 'anticipo': se cobra para producir y se liquida para entregar (lo normal).
 * 'credito': aprobada por un admin (`aprobar_cotizacion_credito`); se paga
 * contra cuenta de cobro.
 */
export type CondicionPago = 'anticipo' | 'credito'

/**
 * Por qué se anuló una cotización. Decide si el reverso de los cobros en
 * efectivo de cajas ya cerradas saca plata del cajón hoy.
 *   * desistimiento: el cliente desistió y se le devuelve el dinero.
 *   * error: cobro o cotización duplicada; ese dinero nunca entró.
 */
export type TipoAnulacionCotizacion = 'desistimiento' | 'error'

/** Parte de un envío de cotización: agrupa opciones alternativas (p. ej. tres puertas). */
export interface EnvioCategoria {
  id: string
  grupo_id: string
  nombre: string
  /** Define el ícono y el color en el documento. */
  tipo: TipoProducto['nombre']
  /** Desde 0; el código de la opción usa orden + 1 (1A, 2B…). */
  orden: number
  /** Tipo propio de la vidriería; si está, `tipo` es 'otro' y el ícono y el color salen de él. */
  tipo_personalizado_id: string | null
  /** El tipo propio, cuando la consulta lo trae con el join. */
  tipo_personalizado?: Pick<TipoCategoriaEnvio, 'nombre' | 'color'> | null
  created_at: string
}

/** Tipo de categoría de envío creado por la vidriería ("Baño", "Fachada"). */
export interface TipoCategoriaEnvio {
  id: string
  nombre: string
  /** Hex minúscula, #rrggbb. */
  color: string
  /** Archivado = false: no se ofrece en envíos nuevos, pero los viejos lo siguen mostrando. */
  activo: boolean
  created_at: string
}

/**
 * Producto que se cotiza seguido, con su descripción, notas y valor del m².
 * Al cotizar se precarga y el precio sale de las medidas.
 */
export interface CotizacionPredeterminada {
  id: string
  nombre: string
  /** Texto del ítem que verá el cliente. */
  descripcion: string
  /** Null = no se cobra por m²: el vendedor escribe el precio al cotizar. */
  precio_m2: number | null
  /** Área que se cobra como mínimo; null = el área real. */
  area_minima_m2: number | null
  ancho_sugerido_cm: number | null
  alto_sugerido_cm: number | null
  /** Especificaciones para producción. */
  notas: string | null
  /** Notas para el cliente. */
  notas_cotizacion: string | null
  /** Carpeta de los ítems hechos con ella; null = se adivina por la descripción del ítem. */
  seccion: Seccion | null
  /** Archivada = false: no se ofrece al cotizar. */
  activa: boolean
  created_at: string
  updated_at: string
}

export interface Cotizacion {
  id: string
  numero: string
  /** El 18 de COT-00018-B: consecutivo por vidriería, compartido por las opciones del envío. Null en las cotizaciones con número anterior (COT-<milisegundos>). */
  consecutivo: number | null
  cliente_id: string
  usuario_id: string
  /** 'descartada': el cliente eligió otra opción del mismo envío. */
  estado: 'borrador' | 'enviada' | 'aprobada' | 'rechazada' | 'vencida' | 'vendida' | 'anulada' | 'descartada'
  /**
   * Envío al que pertenece esta opción (varias opciones para que el cliente
   * elija una). Los tres campos son null en una cotización suelta.
   */
  grupo_id: string | null
  /** Letra de la opción en el envío: A, B, C… */
  opcion_etiqueta: string | null
  /** Nombre corto para el cliente, p. ej. "Templado 5 mm". Opcional. */
  opcion_nombre: string | null
  /** Categoría del envío (p. ej. "Puerta principal"). Null si el envío no está dividido. */
  categoria_id: string | null
  /** La vidriería recomienda esta opción dentro de su categoría. */
  recomendada: boolean
  /**
   * Pedido armado cuando el cliente eligió una opción por categoría
   * (`consolidar_eleccion_envio`). Lo llevan las opciones, no el pedido.
   */
  pedido_id: string | null
  fecha_emision: string
  fecha_vencimiento: string | null
  /** Cuándo el cliente aprobó (pagó el anticipo y pasó a 'vendida'). Null hasta entonces. */
  fecha_aprobacion: string | null
  /** Estado antes de convertirse en 'vendida'; a él vuelve si se anula su único cobro. */
  estado_previo_venta: Cotizacion['estado'] | null
  /** Datos de la anulación (`anular_cotizacion`). Todos null salvo en 'anulada'. */
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
  tipo_anulacion: TipoAnulacionCotizacion | null
  condicion_pago: CondicionPago
  /** Orden de compra del cliente (empresas); va en la cuenta de cobro. */
  orden_compra: string | null
  credito_autorizado_por: string | null
  credito_autorizado_at: string | null
  subtotal: number
  descuento_pct: number
  iva_pct: number
  total: number
  notas: string | null
  /**
   * % de anticipo que pide esta cotización (50–100); es del envío, igual en
   * todas sus opciones. Null: sin condiciones de pago. Solo se muestra: el
   * mínimo que se exige al cobrar es ANTICIPO_MIN_PCT.
   */
  anticipo_solicitado_pct: number | null
  /**
   * El cliente ve la cantidad y el precio unitario de cada producto. False:
   * cada producto sale solo con su total. Es del envío, como el anticipo.
   */
  mostrar_cantidad: boolean
  created_at: string
  updated_at: string
  cliente?: Cliente
}

/**
 * Opcion adicional elegida al cotizar (vidrio, chapa/cerradura, pelicula). Guarda un
 * snapshot del item de inventario para que la ficha impresa y el recalculo de
 * produccion no cambien si despues se edita el inventario.
 */
export interface OpcionCotizacion {
  rol: RolConfigurador
  item_id: string
  nombre: string
  unidad_simbolo: string | null
  formula: PlantillaComponente['formula']
  cantidad_fija: number | null
  desperdicio_pct: number
  precio_costo: number
  vidrio_tipo: VidrioTipo | null
  vidrio_calibre_mm: number | null
  vidrio_acabado: string | null
}

/** Desde qué lado de la construcción se tomó la medida. */
export type LadoMedicion = 'interior' | 'exterior'

/** Qué hoja corre, expresada desde el lado en que se midió. */
export type LadoCorredizo = 'izquierda' | 'derecha'

export interface CotizacionItem {
  id: string
  cotizacion_id: string
  plantilla_id: string | null
  referencia_id: string | null
  descripcion: string
  /** Ancho nominal (bounding box): max(ancho_sup_cm, ancho_inf_cm). */
  ancho_cm: number | null
  /** Alto nominal (bounding box): max(alto_izq_cm, alto_der_cm). */
  alto_cm: number | null
  area_m2: number | null
  /** El vano esta fuera de escuadra y manda el detalle por lado. */
  medidas_irregulares: boolean
  alto_izq_cm: number | null
  alto_der_cm: number | null
  ancho_sup_cm: number | null
  ancho_inf_cm: number | null
  cantidad: number
  precio_unitario: number
  precio_total: number
  color_perfil: string | null
  lado_medicion: LadoMedicion | null
  lado_corredizo: LadoCorredizo | null
  opciones: OpcionCotizacion[]
  /** Especificaciones para producción: salen en la orden, no en la cotización. */
  notas: string | null
  /** Notas del producto para el cliente: salen en la cotización. */
  notas_cotizacion: string | null
  /** Predeterminada con la que se armó el ítem; solo referencia, el precio no se recalcula. */
  predeterminada_id: string | null
  /**
   * Carpeta del ítem. Null al guardar = la base la llena sola (plantilla,
   * categoría del envío o palabras de la descripción); null guardado = sin clasificar.
   */
  seccion: Seccion | null
  /** Orden dentro de la cotización; lo pone la base al insertar. */
  posicion: number
  plantilla?: PlantillaProducto
  referencia?: ReferenciaProducto
}

export interface OrdenTrabajo {
  id: string
  numero: string
  cotizacion_id: string | null
  cliente_id: string
  estado: 'pendiente' | 'en_produccion' | 'lista' | 'entregada' | 'cancelada'
  fecha_inicio: string | null
  fecha_entrega_estimada: string | null
  fecha_entrega_real: string | null
  notas: string | null
  created_at: string
  updated_at: string
  cliente?: Cliente
}

export type OrigenMaterial = 'desperdicio' | 'stock_normal' | 'sobre_pedido'
export type EstadoMaterialOrden = 'pendiente' | 'asignado' | 'consumido'

/**
 * Una línea de material de la orden. `item_requerido_id` es lo que pidió el BOM y
 * `item_id` lo que se usó de verdad; difieren cuando un recorte cubrió la necesidad.
 * `costo_unitario_real` en null es lo que bloquea el paso a 'lista' cuando el
 * origen es 'sobre_pedido'.
 */
export interface OrdenMaterial {
  id: string
  orden_id: string
  item_id: string
  item_requerido_id: string | null
  origen: OrigenMaterial
  cantidad_requerida: number
  cantidad_asignada: number
  costo_unitario_real: number | null
  proveedor_id: string | null
  estado: EstadoMaterialOrden
  movimiento_id: string | null
  notas: string | null
  created_at: string
  updated_at: string
  item?: ItemInventario
  item_requerido?: ItemInventario
  proveedor?: Proveedor
}

/** Fila de la función `sugerir_materiales`, ya ordenada por prioridad por la base. */
export interface SugerenciaMaterial {
  item_id: string
  codigo: string
  nombre: string
  origen: OrigenMaterial
  clase: ClaseInventario
  stock_actual: number
  ancho_cm: number | null
  alto_cm: number | null
  cubre: boolean
  prioridad: number
}

export type FormulaCorte =
  | 'ancho'
  | 'alto'
  | 'ancho_menos_margen'
  | 'alto_menos_margen'
  | 'mitad_ancho'
  | 'mitad_alto'
  | 'fijo'
  // Medidas por lado, para vanos fuera de escuadra. margen_cm se resta siempre
  // (default 0), por eso no tienen variante "_menos_margen".
  | 'alto_izquierdo'
  | 'alto_derecho'
  | 'ancho_superior'
  | 'ancho_inferior'

export interface ReferenciaCorte {
  id: string
  referencia_id: string
  nombre_pieza: string
  formula: FormulaCorte
  /** Descuento base. Un valor negativo suma en vez de restar. */
  margen_cm: number
  /** Descuentos por lado. NULL = usa margen_cm. Solo aplican en vanos fuera de escuadra. */
  margen_izq_cm: number | null
  margen_der_cm: number | null
  margen_sup_cm: number | null
  margen_inf_cm: number | null
  cantidad_fija_cm: number | null
  cantidad_piezas: number
  orden: number
  created_at: string
}

export interface ReferenciaProducto {
  id: string
  nombre: string
  descripcion: string | null
  tipo_producto_id: string
  plantilla_id: string
  activa: boolean
  es_corrediza: boolean
  created_at: string
  updated_at: string
  tipo_producto?: TipoProducto
  plantilla?: PlantillaProducto
  cortes?: ReferenciaCorte[]
}

export interface CashRegisterSession {
  id: string
  opened_at: string
  closed_at: string | null
  opened_by: string
  closed_by: string | null
  opening_amount: number
  expected_amount: number | null
  counted_amount: number | null
  difference: number | null
  /** Explicación del cajero; obligatoria si el descuadre supera TOLERANCIA_CAJA. */
  observacion_cierre: string | null
  status: 'open' | 'closed'
  created_at: string
  opened_by_usuario?: Usuario
  closed_by_usuario?: Usuario
}

export type TipoPago = 'anticipo' | 'abono' | 'saldo_final' | 'contado'

/**
 * `financiera`: crédito de Addi, Sistecrédito u otra. El cliente queda pagado,
 * pero el dinero llega después y con comisión descontada (ver `FinancieraDesembolso`).
 */
export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'financiera'

/** Entidad que le da crédito al cliente y le desembolsa la venta a la vidriería. */
export interface Financiera {
  id: string
  nombre: string
  /** Estimado para proyectar; el real sale de cada desembolso. */
  comision_pct: number
  /** Plazo pactado; una venta pendiente más vieja que esto está vencida. */
  dias_desembolso: number
  activa: boolean
  created_at: string
  updated_at: string
}

/**
 * Dinero que llegó al banco de parte de una financiera. Puede cubrir varias
 * ventas; las cifras de esas ventas quedan congeladas aquí al registrarlo.
 */
export interface FinancieraDesembolso {
  id: string
  financiera_id: string
  fecha: string
  monto_recibido: number
  total_ventas: number
  comision_estimada: number
  /** total_ventas − monto_recibido, calculada en Postgres. */
  comision_real: number
  num_ventas: number
  cuenta_pago_empresa_id: string | null
  referencia: string | null
  notas: string | null
  usuario_id: string
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

/** Vista `financieras_por_cobrar`: una venta a crédito que aún no se desembolsa. */
export interface VentaPorDesembolsar {
  venta_id: string
  financiera_id: string
  financiera: string
  monto: number
  comision_estimada: number
  referencia_financiera: string | null
  created_at: string
  cotizacion_id: string | null
  venta_mostrador_id: string | null
  documento: string | null
  cliente: string | null
  dias_desembolso: number
  dias: number
  vencida: boolean
}

/**
 * Un pago. La tabla se sigue llamando `ventas`, pero es un libro de cobros:
 * desde los abonos hay varias filas por cotización (anticipo del 50% y abonos
 * hasta liquidar), y desde la venta de mostrador un pago puede venir de una
 * cotización o de una `ventas_mostrador` — exactamente uno de los dos, garantía
 * del check `ventas_origen_unico`.
 */
export interface Venta {
  id: string
  cotizacion_id: string | null
  venta_mostrador_id: string | null
  session_id: string
  metodo_pago: MetodoPago
  monto: number
  tipo: TipoPago
  /** Admin que autorizó un anticipo menor al 50%. */
  autorizado_por: string | null
  motivo_autorizacion: string | null
  /** Solo en `metodo_pago = 'financiera'` (check `ventas_financiera_coherente`). */
  financiera_id: string | null
  referencia_financiera: string | null
  /** Congelada al vender con el % vigente de la financiera. */
  comision_estimada: number | null
  /** Null mientras la financiera no haya desembolsado. */
  desembolso_id: string | null
  usuario_id: string
  created_at: string
  /**
   * Un cobro nunca se borra: se anula (RPC `anular_venta`). Anulado = `anulado_at`
   * no null. No suma en ventas ni en saldos; en caja lo compensa un movimiento
   * `reverso_anulacion`.
   */
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
  /** Generada por el navegador una vez por diálogo de cobro: evita cobrar dos veces. */
  idempotency_key: string | null
  /**
   * Número del recibo de pago (RC-0001…), consecutivo por vidriería. Lo asigna
   * la base al insertar. Null en los cobros anteriores a los recibos.
   */
  numero_recibo: string | null
  cotizacion?: Cotizacion
}

/** Venta directa de mostrador: productos que salen del inventario tal cual. */
export interface VentaMostrador {
  id: string
  numero: string
  /** Nullable: puede ser una venta a público general. */
  cliente_id: string | null
  session_id: string
  usuario_id: string
  total: number
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
  cliente?: Cliente | null
  items?: VentaMostradorItem[]
}

export interface VentaMostradorItem {
  id: string
  venta_id: string
  item_id: string
  /** Snapshot del nombre al momento de vender. */
  descripcion: string
  cantidad: number
  precio_unitario: number
  precio_total: number
}

export type CategoriaGasto =
  | 'domicilio'
  | 'transporte'
  | 'papeleria'
  | 'servicios'
  | 'refrigerio'
  | 'proveedor'
  | 'nomina'
  /** Adelanto a un empleado que se le descuenta de la nómina a fin de mes. */
  | 'prestamo'
  | 'retiro'
  | 'otro'
  /** Solo lo genera `anular_venta`: compensa el ingreso de un cobro anulado. */
  | 'reverso_anulacion'

/**
 * Salida de dinero del turno. Anular no borra la fila (`anulado_at`): un
 * movimiento de efectivo borrado es evidencia perdida. Un movimiento vivo —el
 * que cuenta para el arqueo— es el que tiene `anulado_at` en null.
 */
export interface MovimientoCaja {
  id: string
  session_id: string
  categoria: CategoriaGasto
  concepto: string
  monto: number
  metodo_pago: MetodoPago
  usuario_id: string
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
  /** Cobro que compensa, en los reversos de anulación. */
  venta_id: string | null
  /**
   * Falso solo en un reverso registrado en otra caja cuando no salió efectivo
   * del cajón (el dinero nunca entró): no resta del arqueo.
   */
  afecta_efectivo: boolean
}

export type MovimientoCajaConUsuario = MovimientoCaja & {
  usuario: Pick<Usuario, 'nombre' | 'apellido'> | null
  anulado_por_usuario: Pick<Usuario, 'nombre' | 'apellido'> | null
  /** Solo en los reversos de anulación: el cobro que compensan. */
  venta: { cotizacion_id: string | null } | null
}

/** Vista `cotizaciones_saldo`: el saldo se deriva, nunca se almacena. */
export interface CotizacionSaldo {
  cotizacion_id: string
  total: number
  total_abonado: number
  saldo: number
  pct_abonado: number
}

export type EstadoSolicitudAnticipo = 'pendiente' | 'aprobada' | 'rechazada' | 'usada' | 'cancelada'

/**
 * Pedido de un vendedor para cobrar un anticipo menor al 50%. Se escribe solo
 * por RPC (`solicitar_autorizacion_anticipo`, `resolver_solicitud_anticipo`);
 * el trigger del cobro consume la aprobada.
 */
export interface SolicitudAnticipo {
  id: string
  empresa_id: string
  cotizacion_id: string
  /** El aprobado es un piso: se puede cobrar desde aquí hacia arriba. */
  monto_minimo: number
  /** Total al pedir; si la cotización cambia de total, la autorización no aplica. */
  total_cotizacion: number
  motivo: string
  estado: EstadoSolicitudAnticipo
  solicitado_por: string
  resuelto_por: string | null
  resuelto_at: string | null
  motivo_rechazo: string | null
  venta_id: string | null
  created_at: string
}

export type SolicitudAnticipoDetalle = SolicitudAnticipo & {
  solicitante: { nombre: string; apellido: string | null } | null
  resolutor: { nombre: string; apellido: string | null } | null
  cotizacion: { numero: string } | null
}

/** Cuenta de cobro de una venta a crédito (CC-0001…). Se escribe solo por RPC. */
export interface CuentaCobro {
  id: string
  numero: string
  cotizacion_id: string
  cliente_id: string
  orden_id: string | null
  fecha_emision: string
  /** Null hasta que se entrega la orden: el plazo cuenta desde la entrega. */
  fecha_vencimiento: string | null
  /** Días de plazo del cliente, congelados al emitir. */
  dias_plazo: number
  /** Lo cobrado en el documento, congelado al emitir. */
  monto: number
  orden_compra: string | null
  usuario_id: string
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

/** Estado de una venta a crédito, derivado del saldo (vista `cartera`). */
export type EstadoCartera = 'sin_emitir' | 'pendiente' | 'parcial' | 'vencida' | 'pagada'

/** Fila de la vista `cartera`: una venta a crédito viva. */
export interface FilaCartera {
  cotizacion_id: string
  cotizacion_numero: string
  orden_compra: string | null
  fecha_aprobacion: string | null
  cliente_id: string
  cliente_nombre: string
  cliente_apellido: string
  cliente_empresa: string | null
  cliente_documento: string | null
  total: number
  total_abonado: number
  saldo: number
  cuenta_cobro_id: string | null
  cuenta_cobro_numero: string | null
  fecha_emision: string | null
  fecha_vencimiento: string | null
  monto_cuenta: number | null
  orden_id: string | null
  orden_numero: string | null
  orden_estado: OrdenTrabajo['estado'] | null
  dias_mora: number
  estado: EstadoCartera
  /** Plazo congelado en la cuenta de cobro; null sin cuenta vigente. */
  dias_plazo: number | null
}

// ── Trabajadores ────────────────────────────────────────────────────────────

export interface Empleado {
  id: string
  empresa_id: string
  nombre: string
  documento: string | null
  cargo: string | null
  telefono: string | null
  salario_quincenal: number | null
  tarifa_hora_extra: number | null
  activo: boolean
  created_at: string
  /** yyyy-mm-dd */
  fecha_nacimiento: string | null
  tipo_sangre: TipoSangre | null
  eps: string | null
  direccion: string | null
  contacto1_nombre: string | null
  contacto1_parentesco: string | null
  contacto1_telefono: string | null
  contacto2_nombre: string | null
  contacto2_parentesco: string | null
  contacto2_telefono: string | null
  observaciones: string | null
  /** false = usa el horario de la empresa; true = el suyo en horarios_trabajo. */
  horario_propio: boolean
}

export type TipoSangre = 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-'

export type TipoMovimientoEmpleado =
  | 'salario'
  | 'hora_extra'
  | 'bono'
  | 'otro_a_favor'
  | 'prestamo'
  | 'adelanto'
  | 'otro_descuento'
  | 'saldo_pendiente'

export interface EmpleadoMovimiento {
  id: string
  empresa_id: string
  empleado_id: string
  /** Primer día de la quincena (YYYY-MM-01 o YYYY-MM-16). */
  quincena: string
  tipo: TipoMovimientoEmpleado
  concepto: string
  horas: number | null
  tarifa: number | null
  monto: number
  liquidacion_id: string | null
  origen_liquidacion_id: string | null
  /** Gasto de caja del préstamo; todas sus cuotas apuntan al mismo. */
  caja_movimiento_id: string | null
  cuota: number | null
  cuotas: number | null
  usuario_id: string
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

export type EstadoAsistencia = 'asistio' | 'falto' | 'permiso' | 'incapacidad' | 'vacaciones'

/** Turno de un día de la semana. empleado_id null = horario de la empresa. */
export interface HorarioTrabajo {
  id: string
  empresa_id: string
  empleado_id: string | null
  /** 1 = lunes … 7 = domingo. */
  dia_semana: number
  /** HH:MM:SS */
  entrada: string
  salida: string
  /** Segunda jornada (opcional), después de la salida de la primera. */
  entrada_2: string | null
  salida_2: string | null
}

export interface DiaFestivo {
  id: string
  empresa_id: string
  fecha: string
  created_at: string
}

export interface Asistencia {
  id: string
  empresa_id: string
  empleado_id: string
  fecha: string
  estado: EstadoAsistencia
  /** HH:MM:SS */
  llegada: string | null
  salida: string | null
  /** Segunda jornada del día. */
  llegada_2: string | null
  salida_2: string | null
  /** Turno copiado al anotar; ambos null = día no laboral. */
  turno_entrada: string | null
  turno_salida: string | null
  /** Segunda jornada del turno, si la tiene. */
  turno_entrada_2: string | null
  turno_salida_2: string | null
  /** En día no laboral, si el rato entre jornadas contó como extra (copia de la configuración). */
  almuerzo_pagado: boolean
  minutos_tarde: number
  horas_extra: number
  observaciones: string | null
  /** Movimiento de horas extra en la libreta (puede estar anulado). */
  movimiento_id: string | null
  usuario_id: string
  created_at: string
  updated_at: string
}

export type FormaPagoLiquidacion = 'efectivo' | 'transferencia' | 'por_fuera'

export interface EmpleadoLiquidacion {
  id: string
  empresa_id: string
  empleado_id: string
  quincena: string
  total_a_favor: number
  total_en_contra: number
  /** Positivo: se le paga. Negativo: pasó como saldo a la quincena siguiente. */
  neto: number
  forma_pago: FormaPagoLiquidacion
  /** Gasto de nómina en caja (efectivo o transferencia). */
  caja_movimiento_id: string | null
  usuario_id: string
  created_at: string
  anulado_at: string | null
  anulado_por: string | null
  motivo_anulacion: string | null
}

/** Una vidriería vista desde el panel de la plataforma (plataforma_resumen_empresas). */
export interface EmpresaResumen {
  id: string
  nombre: string
  activa: boolean
  created_at: string
  usuarios_activos: number
  usuarios_total: number
  clientes: number
  cotizaciones_total: number
  cotizaciones_30d: number
  vendidas_30d: number
  valor_vendido_30d: number
  ultimo_ingreso: string | null
  ultima_actividad: string | null
  plan: PlanEmpresa
  valor_plan: number
  proximo_cobro: string | null
  suspension_motivo: MotivoSuspension | null
  suspension_mensaje: string | null
  suspendida_at: string | null
}

export type PlanEmpresa = 'prueba' | 'mensual' | 'anual' | 'gratis'
export type MotivoSuspension = 'falta_pago' | 'solicitud_cliente' | 'uso_indebido' | 'otro'

export interface ActividadMensual {
  mes: string
  cotizaciones: number
  vendidas: number
  valor_vendido: number
}

export interface EventoEmpresa {
  id: string
  tipo: 'suspendida' | 'reactivada' | 'nota' | 'plan' | 'pago' | 'borrado_programado' | 'borrado_cancelado' | 'facturacion'
  titulo: string
  detalle: string | null
  autor_email: string | null
  created_at: string
}

export interface PagoEmpresa {
  id: string
  fecha: string
  valor: number
  metodo: string
  referencia: string | null
  cubre_hasta: string
  registrado_por_email: string | null
}

export interface ActividadPeriodo {
  periodo: string
  cotizaciones: number
  vendidas: number
  valor_vendido: number
}

export type GrupoActividad = 'dia' | 'semana' | 'mes'

export interface ActividadDiaria {
  dia: string
  cotizaciones: number
  vendidas: number
  valor_vendido: number
}

export interface UsuarioPlataforma {
  id: string
  nombre: string
  apellido: string
  email: string
  rol: Usuario['rol']
  activo: boolean
  debe_cambiar_password: boolean
  ultimo_ingreso: string | null
}

export interface AuditoriaFila {
  id: number
  actor_email: string | null
  accion: string
  empresa_id: string | null
  empresa_nombre: string | null
  detalle: string | null
  ip: string | null
  created_at: string
}

/** Todo lo que lleva el comprobante de un pago de una vidriería a VidrioSystem. */
export interface ComprobantePago {
  id: string
  numero: number
  fecha: string
  valor: number
  metodo: string
  referencia: string | null
  cubre_desde: string | null
  cubre_hasta: string
  registrado_at: string
  registrado_por_email: string | null
  empresa_id: string
  empresa_nombre: string
  plan: PlanEmpresa
  valor_plan: number
  nit: string | null
  direccion: string | null
  ciudad: string | null
  telefono: string | null
  email: string | null
}

export interface PagoGlobal extends PagoEmpresa {
  empresa_id: string
  empresa_nombre: string
}

export interface UsuarioGlobal extends UsuarioPlataforma {
  created_at: string
  empresa_id: string
  empresa_nombre: string
  empresa_activa: boolean
}

export interface UsoModulo {
  modulo: 'cotizaciones' | 'ordenes' | 'caja' | 'inventario' | 'clientes'
  registros: number
  ultimo: string | null
}
