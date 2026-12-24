-- Cotizaciones predeterminadas.
--
-- Productos que se cotizan muchas veces al día ("Ventana corrediza 5 mm",
-- "Espejo 4 mm con bisel"). El admin los guarda una vez con su descripción,
-- especificaciones, notas y valor del m²; al cotizar, el vendedor elige uno,
-- escribe las medidas y el precio sale solo. Todo lo que trae se puede cambiar
-- en esa cotización sin tocar la predeterminada.
--
-- No se llama "plantilla": plantilla ya es la lista de materiales
-- (plantillas_producto, cotizacion_items.plantilla_id).

-- ── 1. Predeterminadas ──────────────────────────────────────────────────────

create table if not exists public.cotizaciones_predeterminadas (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default public.current_empresa_id() references public.empresas(id),
  nombre            text not null,
  descripcion       text not null,
  precio_m2         numeric(12,2) not null,
  area_minima_m2    numeric(8,4),
  ancho_sugerido_cm numeric(8,2),
  alto_sugerido_cm  numeric(8,2),
  notas             text,
  notas_cotizacion  text,
  activa            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint cotizaciones_predeterminadas_nombre_valido check (length(btrim(nombre)) between 1 and 80),
  constraint cotizaciones_predeterminadas_descripcion_valida check (length(btrim(descripcion)) >= 1),
  constraint cotizaciones_predeterminadas_precio_valido check (precio_m2 > 0),
  constraint cotizaciones_predeterminadas_area_minima_valida check (area_minima_m2 is null or area_minima_m2 > 0),
  constraint cotizaciones_predeterminadas_medidas_validas check (
    (ancho_sugerido_cm is null or ancho_sugerido_cm > 0) and (alto_sugerido_cm is null or alto_sugerido_cm > 0)),
  constraint cotizaciones_predeterminadas_empresa_id_id_key unique (empresa_id, id)
);

comment on table public.cotizaciones_predeterminadas is
  'Productos que se cotizan seguido: descripción, especificaciones, notas y valor del m². Se precargan al cotizar.';
comment on column public.cotizaciones_predeterminadas.descripcion is
  'Texto del ítem que verá el cliente en la cotización.';
comment on column public.cotizaciones_predeterminadas.precio_m2 is
  'Precio unitario = máx(área, área mínima) × precio_m2, redondeado al peso.';
comment on column public.cotizaciones_predeterminadas.area_minima_m2 is
  'Área que se cobra como mínimo aunque la pieza sea más pequeña. Vacío = se cobra el área real.';
comment on column public.cotizaciones_predeterminadas.notas is
  'Especificaciones para producción (pasan a cotizacion_items.notas).';
comment on column public.cotizaciones_predeterminadas.notas_cotizacion is
  'Notas para el cliente (pasan a cotizacion_items.notas_cotizacion).';
comment on column public.cotizaciones_predeterminadas.activa is
  'Archivada = false: deja de ofrecerse al cotizar. Los ítems que ya la usaron no cambian.';

-- El nombre no se repite entre las activas, sin importar mayúsculas ni espacios.
create unique index if not exists cotizaciones_predeterminadas_nombre_unico
  on public.cotizaciones_predeterminadas (empresa_id, lower(btrim(nombre))) where activa;

create or replace trigger trg_00_forzar_empresa_id
  before insert or update or delete on public.cotizaciones_predeterminadas
  for each row execute function public.forzar_empresa_id();

create or replace function public.cotizaciones_predeterminadas_tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger trg_tocar_updated_at
  before update on public.cotizaciones_predeterminadas
  for each row execute function public.cotizaciones_predeterminadas_tocar_updated_at();

alter table public.cotizaciones_predeterminadas enable row level security;

-- Todos la usan al cotizar; crearla, cambiarle el precio o archivarla es del admin.
create policy autenticados_select_cotizaciones_predeterminadas on public.cotizaciones_predeterminadas
  for select using (empresa_id = (select public.current_empresa_id()) and auth.uid() is not null);
create policy admin_insert_cotizaciones_predeterminadas on public.cotizaciones_predeterminadas
  for insert with check (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
create policy admin_update_cotizaciones_predeterminadas on public.cotizaciones_predeterminadas
  for update using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
-- Sin política de DELETE: se archiva.

-- ── 2. El ítem recuerda de qué predeterminada salió ─────────────────────────

alter table public.cotizacion_items
  add column if not exists predeterminada_id uuid;

comment on column public.cotizacion_items.predeterminada_id is
  'Predeterminada con la que se armó el ítem. Solo referencia: la descripción y el precio son copia y no se recalculan.';

-- Sin ON DELETE: las predeterminadas no se borran. Un SET NULL en un FK
-- compuesto también vaciaría empresa_id.
alter table public.cotizacion_items drop constraint if exists cotizacion_items_predeterminada_fkey;
alter table public.cotizacion_items add constraint cotizacion_items_predeterminada_fkey
  foreign key (empresa_id, predeterminada_id)
  references public.cotizaciones_predeterminadas (empresa_id, id);

create index if not exists cotizacion_items_predeterminada_idx
  on public.cotizacion_items (predeterminada_id) where predeterminada_id is not null;

-- ── 3. Las funciones que copian ítems conservan la predeterminada ───────────

-- consolidar_eleccion_envio: igual que en 20261114120000_notas_cotizacion_items.sql,
-- sumando predeterminada_id.
create or replace function public.consolidar_eleccion_envio(
  p_grupo_id uuid,
  p_opciones uuid[]
) returns public.cotizaciones
  language plpgsql
  security definer
  set search_path to 'public'
as $function$
declare
  v_usuario  uuid := auth.uid();
  v_empresa  uuid := public.current_empresa_id();
  v_elegidas public.cotizaciones[];
  v_primera  public.cotizaciones;
  v_previo   public.cotizaciones;
  v_mal      public.cotizaciones;
  v_cantidad integer;
  v_subtotal numeric;
  v_base     numeric;
  v_pedido   public.cotizaciones;
begin
  if v_usuario is null then
    raise exception 'Debes iniciar sesión para registrar la elección del cliente';
  end if;

  if p_grupo_id is null then
    raise exception 'Falta el envío';
  end if;

  v_cantidad := coalesce(cardinality(array(select distinct unnest(p_opciones))), 0);
  if v_cantidad = 0 then
    raise exception 'El cliente debe elegir al menos una opción';
  end if;
  if v_cantidad <> cardinality(p_opciones) then
    raise exception 'Hay opciones repetidas en la elección';
  end if;

  -- Mismo bloqueo que registrar_anticipo_cotizacion: el grupo completo, por id.
  perform 1 from public.cotizaciones
   where grupo_id = p_grupo_id and empresa_id = v_empresa
   order by id
   for update;
  if not found then
    raise exception 'Envío no encontrado';
  end if;

  select * into v_previo from public.cotizaciones
   where grupo_id = p_grupo_id and empresa_id = v_empresa and pedido_id is not null
   limit 1;
  if found then
    select * into v_previo from public.cotizaciones where id = v_previo.pedido_id;
    raise exception 'El cliente ya eligió en este envío: pedido %', v_previo.numero;
  end if;

  select * into v_previo from public.cotizaciones
   where grupo_id = p_grupo_id and empresa_id = v_empresa and estado = 'vendida'
   limit 1;
  if found then
    raise exception 'El envío ya tiene una opción vendida (%)', v_previo.numero;
  end if;

  select array_agg(c order by cat.orden, c.opcion_etiqueta) into v_elegidas
    from public.cotizaciones c
    left join public.envio_categorias cat on cat.id = c.categoria_id
   where c.id = any(p_opciones) and c.grupo_id = p_grupo_id and c.empresa_id = v_empresa;

  if coalesce(cardinality(v_elegidas), 0) <> v_cantidad then
    raise exception 'Alguna de las opciones elegidas no pertenece a este envío';
  end if;

  select * into v_mal from unnest(v_elegidas) e where e.categoria_id is null limit 1;
  if found then
    raise exception 'El envío no está dividido por categorías: cobra directamente la opción elegida';
  end if;

  select * into v_mal from unnest(v_elegidas) e where e.estado <> 'enviada' limit 1;
  if found then
    raise exception 'La opción % no está enviada (estado: %)', v_mal.numero, v_mal.estado;
  end if;

  if (select count(distinct e.categoria_id) from unnest(v_elegidas) e) <> v_cantidad then
    raise exception 'Solo se puede elegir una opción por categoría';
  end if;

  v_primera := v_elegidas[1];
  if exists (
    select 1 from unnest(v_elegidas) e
     where e.descuento_pct is distinct from v_primera.descuento_pct
        or e.iva_pct is distinct from v_primera.iva_pct
        or e.cliente_id is distinct from v_primera.cliente_id
  ) then
    raise exception 'Las opciones elegidas tienen distinto cliente, descuento o IVA: revisa el envío';
  end if;

  -- Misma fórmula que calcularTotales (src/lib/cotizaciones.ts).
  select coalesce(sum(i.precio_total), 0) into v_subtotal
    from public.cotizacion_items i
   where i.cotizacion_id = any(p_opciones);
  v_base := v_subtotal - v_subtotal * (coalesce(v_primera.descuento_pct, 0) / 100);

  insert into public.cotizaciones
    (numero, cliente_id, usuario_id, estado, fecha_emision, fecha_vencimiento,
     subtotal, descuento_pct, iva_pct, total, notas, fecha_aprobacion)
  values
    (regexp_replace(v_primera.numero, '-[0-9]*[A-Z]$', ''),
     v_primera.cliente_id, v_usuario, 'aprobada',
     (now() at time zone 'America/Bogota')::date, v_primera.fecha_vencimiento,
     v_subtotal, v_primera.descuento_pct, v_primera.iva_pct,
     v_base + v_base * (coalesce(v_primera.iva_pct, 0) / 100),
     v_primera.notas, now())
  returning * into v_pedido;

  -- Los ítems, en el orden de las categorías.
  insert into public.cotizacion_items
    (cotizacion_id, plantilla_id, descripcion, ancho_cm, alto_cm, area_m2, cantidad,
     precio_unitario, precio_total, notas, referencia_id, color_perfil, opciones,
     lado_medicion, lado_corredizo, medidas_irregulares, alto_izq_cm, alto_der_cm,
     ancho_sup_cm, ancho_inf_cm, notas_cotizacion, predeterminada_id)
  select v_pedido.id, i.plantilla_id, i.descripcion, i.ancho_cm, i.alto_cm, i.area_m2, i.cantidad,
         i.precio_unitario, i.precio_total, i.notas, i.referencia_id, i.color_perfil, i.opciones,
         i.lado_medicion, i.lado_corredizo, i.medidas_irregulares, i.alto_izq_cm, i.alto_der_cm,
         i.ancho_sup_cm, i.ancho_inf_cm, i.notas_cotizacion, i.predeterminada_id
    from unnest(array(select e.id from unnest(v_elegidas) e)) with ordinality o(cotizacion_id, pos)
    join public.cotizacion_items i on i.cotizacion_id = o.cotizacion_id
   order by o.pos, i.id;

  update public.cotizaciones
     set estado = 'aprobada',
         fecha_aprobacion = coalesce(fecha_aprobacion, now()),
         pedido_id = v_pedido.id
   where id = any(p_opciones);

  -- Lo demás que seguía abierto queda descartado, también las categorías que
  -- el cliente no tomó. Las rechazadas y las anuladas se dejan como están.
  update public.cotizaciones
     set estado = 'descartada',
         pedido_id = v_pedido.id
   where grupo_id = p_grupo_id and empresa_id = v_empresa
     and id <> all(p_opciones)
     and estado in ('borrador', 'enviada', 'vencida', 'aprobada');

  return v_pedido;
end;
$function$;

revoke execute on function public.consolidar_eleccion_envio(uuid, uuid[]) from public, anon;
grant execute on function public.consolidar_eleccion_envio(uuid, uuid[]) to authenticated;

-- actualizar_envio: igual que en 20261123120000_actualizar_envio.sql, sumando
-- predeterminada_id.
create or replace function public.actualizar_envio(
  p_cotizacion_id uuid,
  p_datos         jsonb
) returns public.cotizaciones
  language plpgsql
  security definer
  set search_path to 'public'
as $function$
declare
  v_usuario    uuid := auth.uid();
  v_empresa    uuid := public.current_empresa_id();
  v_cot        public.cotizaciones;
  v_mal        public.cotizaciones;
  v_grupo      uuid;
  v_cliente    uuid := nullif(p_datos->>'cliente_id', '')::uuid;
  v_vence      date := nullif(p_datos->>'fecha_vencimiento', '')::date;
  v_notas      text := nullif(btrim(coalesce(p_datos->>'notas', '')), '');
  v_cats_in    jsonb := coalesce(p_datos->'categorias', '[]'::jsonb);
  v_ops_in     jsonb := coalesce(p_datos->'opciones', '[]'::jsonb);
  v_n_cats     int;
  v_n_ops      int;
  v_tenia_cats boolean;
  v_cat_ids    uuid[] := '{}';
  v_cat        jsonb;
  v_cat_id     uuid;
  v_orden      int;
  v_op         jsonb;
  v_op_id      uuid;
  v_op_cat     uuid;
  v_idx        int;
  v_etiqueta   text;
  v_subtotal   numeric;
  v_total      numeric;
  v_abonado    numeric;
  v_desc       numeric;
  v_iva        numeric;
  v_vivas      uuid[] := '{}';
  v_resultado  public.cotizaciones;
begin
  -- ── Permisos y datos ──
  if v_usuario is null then
    raise exception 'Debes iniciar sesión para editar una cotización';
  end if;
  if v_cliente is null then
    raise exception 'Selecciona un cliente';
  end if;
  if v_vence is null then
    raise exception 'Indica la fecha de vencimiento de la cotización';
  end if;
  if jsonb_typeof(v_ops_in) <> 'array' or jsonb_typeof(v_cats_in) <> 'array' then
    raise exception 'Datos del envío inválidos';
  end if;
  v_n_ops := jsonb_array_length(v_ops_in);
  v_n_cats := jsonb_array_length(v_cats_in);
  if v_n_ops = 0 then
    raise exception 'El envío necesita al menos una opción';
  end if;

  select * into v_cot from public.cotizaciones
   where id = p_cotizacion_id and empresa_id = v_empresa;
  if not found then
    raise exception 'La cotización no existe';
  end if;
  v_grupo := v_cot.grupo_id;

  -- ── Bloquear el envío completo y comprobar que sigue abierto ──
  perform 1 from public.cotizaciones
   where empresa_id = v_empresa
     and (id = v_cot.id or (v_grupo is not null and grupo_id = v_grupo))
   order by id
   for update;

  select * into v_mal from public.cotizaciones
   where empresa_id = v_empresa
     and (id = v_cot.id or (v_grupo is not null and grupo_id = v_grupo))
     and estado not in ('borrador', 'enviada', 'anulada')
   limit 1;
  if found then
    raise exception 'El envío ya no se puede editar: la opción % está en estado "%"', v_mal.numero, v_mal.estado;
  end if;
  if v_cot.estado = 'anulada' then
    raise exception 'La cotización % está anulada y no se puede modificar', v_cot.numero;
  end if;

  -- ── Categorías ──
  v_tenia_cats := v_grupo is not null
    and exists (select 1 from public.envio_categorias where grupo_id = v_grupo and empresa_id = v_empresa);
  if v_tenia_cats <> (v_n_cats > 0) then
    raise exception 'No se puede dividir ni unir por categorías un envío ya creado: cambiaría los números que vio el cliente';
  end if;

  for v_idx in 0 .. v_n_cats - 1 loop
    v_cat := v_cats_in->v_idx;
    v_cat_id := nullif(v_cat->>'id', '')::uuid;
    if v_cat_id is not null then
      update public.envio_categorias
         set nombre = btrim(coalesce(v_cat->>'nombre', '')),
             tipo = case when nullif(v_cat->>'tipo_personalizado_id', '') is not null then 'otro'
                         else coalesce(nullif(v_cat->>'tipo', ''), 'otro') end::public.tipo_producto_enum,
             tipo_personalizado_id = nullif(v_cat->>'tipo_personalizado_id', '')::uuid
       where id = v_cat_id and grupo_id = v_grupo and empresa_id = v_empresa;
      if not found then
        raise exception 'Una de las categorías no pertenece a este envío';
      end if;
    else
      select coalesce(max(orden), -1) + 1 into v_orden
        from public.envio_categorias where grupo_id = v_grupo and empresa_id = v_empresa;
      insert into public.envio_categorias (grupo_id, nombre, tipo, tipo_personalizado_id, orden)
      values (
        v_grupo,
        btrim(coalesce(v_cat->>'nombre', '')),
        case when nullif(v_cat->>'tipo_personalizado_id', '') is not null then 'otro'
             else coalesce(nullif(v_cat->>'tipo', ''), 'otro') end::public.tipo_producto_enum,
        nullif(v_cat->>'tipo_personalizado_id', '')::uuid,
        v_orden
      )
      returning id into v_cat_id;
    end if;
    v_cat_ids := v_cat_ids || v_cat_id;
  end loop;

  -- ── Validaciones de las opciones que llegan ──
  for v_idx in 0 .. v_n_ops - 1 loop
    v_op := v_ops_in->v_idx;
    if jsonb_typeof(v_op->'items') is distinct from 'array' or jsonb_array_length(v_op->'items') = 0 then
      raise exception 'Cada opción necesita al menos un producto';
    end if;
    if v_n_cats > 0 then
      if nullif(v_op->>'categoria', '') is null
         or (v_op->>'categoria')::int not between 0 and v_n_cats - 1 then
        raise exception 'Cada opción debe pertenecer a una categoría';
      end if;
    elsif nullif(v_op->>'categoria', '') is not null then
      raise exception 'El envío no está dividido por categorías';
    end if;
  end loop;

  for v_idx in 0 .. v_n_cats - 1 loop
    if not exists (
      select 1 from jsonb_array_elements(v_ops_in) o where (o->>'categoria')::int = v_idx
    ) then
      raise exception 'La categoría "%" no tiene opciones', v_cats_in->v_idx->>'nombre';
    end if;
  end loop;

  -- Una recomendada por categoría (o por envío).
  if exists (
    select 1 from jsonb_array_elements(v_ops_in) o
     where coalesce((o->>'recomendada')::boolean, false)
     group by o->>'categoria' having count(*) > 1
  ) then
    raise exception 'Solo puede haber una opción recomendada por categoría';
  end if;

  -- Con categorías, el descuento y el IVA son del envío: el pedido los suma juntos.
  if v_n_cats > 0 and (
    select count(distinct (coalesce((o->>'descuento_pct')::numeric, 0), coalesce((o->>'iva_pct')::numeric, 0)))
      from jsonb_array_elements(v_ops_in) o
  ) > 1 then
    raise exception 'Con categorías, el descuento y el IVA son los mismos para todo el envío';
  end if;

  -- Una cotización suelta a la que se le agregan opciones pasa a ser la A.
  if v_grupo is null and v_n_ops > 1 then
    v_grupo := gen_random_uuid();
    update public.cotizaciones
       set grupo_id = v_grupo, opcion_etiqueta = 'A'
     where id = v_cot.id;
  end if;

  -- ── Guardar cada opción ──
  for v_idx in 0 .. v_n_ops - 1 loop
    v_op := v_ops_in->v_idx;
    v_op_id := nullif(v_op->>'id', '')::uuid;
    v_op_cat := case when v_n_cats > 0 then v_cat_ids[(v_op->>'categoria')::int + 1] end;
    v_desc := coalesce((v_op->>'descuento_pct')::numeric, 0);
    v_iva := coalesce((v_op->>'iva_pct')::numeric, 0);

    -- Misma fórmula que calcularTotales (src/lib/cotizaciones.ts) y consolidar_eleccion_envio.
    select coalesce(sum((i->>'precio_total')::numeric), 0) into v_subtotal
      from jsonb_array_elements(v_op->'items') i;
    v_total := (v_subtotal - v_subtotal * (v_desc / 100)) * (1 + v_iva / 100);

    if v_op_id is not null then
      if v_op_id = any (v_vivas) then
        raise exception 'Hay opciones repetidas en el envío';
      end if;
      select * into v_mal from public.cotizaciones
       where id = v_op_id and empresa_id = v_empresa
         and (id = v_cot.id or grupo_id = v_grupo);
      if not found then
        raise exception 'Una de las opciones no pertenece a este envío';
      end if;
      if v_mal.estado = 'anulada' then
        raise exception 'La opción % está anulada y no se puede modificar', v_mal.numero;
      end if;
      if v_mal.categoria_id is distinct from v_op_cat then
        raise exception 'La opción % no se puede pasar a otra categoría: cambiaría su número', v_mal.numero;
      end if;

      -- No se deja un total por debajo de lo ya cobrado (saldo negativo).
      select coalesce(total_abonado, 0) into v_abonado
        from public.cotizaciones_saldo where cotizacion_id = v_op_id;
      if coalesce(v_abonado, 0) > 0 and round(v_total, 2) + 1 < v_abonado then
        raise exception 'El nuevo total de % es menor que lo ya cobrado. Devuelve la diferencia antes de reducir la cotización.', v_mal.numero;
      end if;

      update public.cotizaciones
         set cliente_id = v_cliente,
             estado = 'borrador',
             fecha_vencimiento = v_vence,
             notas = v_notas,
             subtotal = v_subtotal,
             descuento_pct = v_desc,
             iva_pct = v_iva,
             total = v_total,
             opcion_nombre = case when grupo_id is not null then nullif(btrim(coalesce(v_op->>'nombre', '')), '') end,
             recomendada = grupo_id is not null and coalesce((v_op->>'recomendada')::boolean, false)
       where id = v_op_id;

      delete from public.cotizacion_items where cotizacion_id = v_op_id;
    else
      -- Primera letra libre dentro de su categoría (o del envío), como
      -- siguienteEtiqueta en src/lib/cotizaciones.ts. Cuentan también las
      -- anuladas: su número ya existe.
      select chr(ascii('A') + g) into v_etiqueta
        from generate_series(0, 25) g
       where not exists (
         select 1 from public.cotizaciones c
          where c.grupo_id = v_grupo and c.empresa_id = v_empresa
            and c.categoria_id is not distinct from v_op_cat
            and c.opcion_etiqueta = chr(ascii('A') + g))
       order by g
       limit 1;
      if v_etiqueta is null then
        raise exception 'Máximo 26 opciones por categoría';
      end if;

      insert into public.cotizaciones
        (cliente_id, usuario_id, estado, fecha_vencimiento, subtotal, descuento_pct, iva_pct,
         total, notas, grupo_id, opcion_etiqueta, opcion_nombre, categoria_id, recomendada)
      values
        (v_cliente, v_usuario, 'borrador', v_vence, v_subtotal, v_desc, v_iva,
         v_total, v_notas, v_grupo, v_etiqueta, nullif(btrim(coalesce(v_op->>'nombre', '')), ''),
         v_op_cat, coalesce((v_op->>'recomendada')::boolean, false))
      returning id into v_op_id;
    end if;

    insert into public.cotizacion_items
      (cotizacion_id, plantilla_id, descripcion, ancho_cm, alto_cm, area_m2, cantidad,
       precio_unitario, precio_total, notas, referencia_id, color_perfil, opciones,
       lado_medicion, lado_corredizo, medidas_irregulares, alto_izq_cm, alto_der_cm,
       ancho_sup_cm, ancho_inf_cm, notas_cotizacion, predeterminada_id)
    select v_op_id, r.plantilla_id, r.descripcion, r.ancho_cm, r.alto_cm, r.area_m2, coalesce(r.cantidad, 1),
           coalesce(r.precio_unitario, 0), coalesce(r.precio_total, 0), r.notas, r.referencia_id, r.color_perfil,
           coalesce(r.opciones, '[]'::jsonb), r.lado_medicion, r.lado_corredizo, coalesce(r.medidas_irregulares, false),
           r.alto_izq_cm, r.alto_der_cm, r.ancho_sup_cm, r.ancho_inf_cm, r.notas_cotizacion, r.predeterminada_id
      from jsonb_array_elements(v_op->'items') with ordinality e(item, n)
      cross join lateral jsonb_populate_record(null::public.cotizacion_items, e.item) r
     order by e.n;

    v_vivas := v_vivas || v_op_id;
  end loop;

  -- ── Las opciones que ya no vienen se anulan ──
  if v_grupo is not null then
    perform set_config('glazz.anulando_cotizacion', 'on', true);
    update public.cotizaciones
       set estado = 'anulada',
           anulado_at = now(),
           anulado_por = v_usuario,
           motivo_anulacion = 'Opción quitada al editar el envío',
           tipo_anulacion = 'error'
     where grupo_id = v_grupo and empresa_id = v_empresa
       and estado <> 'anulada'
       and not (id = any (v_vivas));
    perform set_config('glazz.anulando_cotizacion', 'off', true);
  elsif not (v_cot.id = any (v_vivas)) then
    raise exception 'Una cotización suelta no se puede quitar al editarla';
  end if;

  -- Se devuelve la cotización desde la que se editó, o la primera viva si esa se anuló.
  select * into v_resultado from public.cotizaciones where id = v_cot.id and estado <> 'anulada';
  if not found then
    select * into v_resultado from public.cotizaciones where id = v_vivas[1];
  end if;
  return v_resultado;
end;
$function$;

revoke execute on function public.actualizar_envio(uuid, jsonb) from public, anon;
grant execute on function public.actualizar_envio(uuid, jsonb) to authenticated;
