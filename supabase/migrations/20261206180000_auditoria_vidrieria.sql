-- Auditoría de cada vidriería: quién hizo qué y cuándo (sin IP ni aparato).
--
-- La ve solo el administrador de la vidriería, en Configuración → Auditoría. Nadie la
-- puede escribir, cambiar ni borrar por la API: la llenan disparadores en la base, así
-- que también queda lo que alguien haga saltándose la pantalla.
--
-- Guarda lo delicado: anulaciones, descuentos y precios, caja (apertura, cierre con
-- diferencia, egresos), préstamos y adelantos, créditos y anticipos autorizados,
-- ajustes de inventario, usuarios y roles, configuración y entradas al sistema.

create table if not exists public.empresa_auditoria (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  usuario_id uuid,
  usuario_nombre text,
  accion text not null,
  detalle text not null,
  -- A qué apunta, para abrirlo desde la pantalla: 'cotizacion:<id>', 'caja:<id>'…
  referencia text,
  created_at timestamptz not null default now()
);

create index if not exists empresa_auditoria_empresa_fecha on public.empresa_auditoria (empresa_id, created_at desc, id desc);
create index if not exists empresa_auditoria_empresa_usuario on public.empresa_auditoria (empresa_id, usuario_id, created_at desc);

alter table public.empresa_auditoria enable row level security;
revoke all on public.empresa_auditoria from public, anon, authenticated;
-- Se lee solo con auditoria_vidrieria_buscar (abajo), que exige ser admin de la vidriería.

-- ── Escribir ────────────────────────────────────────────────────────────────

create or replace function public.auditar_empresa(
  p_empresa_id uuid, p_accion text, p_detalle text, p_referencia text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_nombre text;
begin
  -- Al borrar una vidriería entera no se audita cada fila.
  if p_empresa_id is null or current_setting('vidriosystem.borrando_empresa', true) = 'on' then return; end if;
  if v_uid is not null then
    select trim(coalesce(nombre, '') || ' ' || coalesce(apellido, '')) into v_nombre
    from public.usuarios where id = v_uid;
  end if;
  insert into public.empresa_auditoria (empresa_id, usuario_id, usuario_nombre, accion, detalle, referencia)
  values (p_empresa_id, v_uid, coalesce(nullif(v_nombre, ''), case when v_uid is null then 'Sistema' end),
          p_accion, p_detalle, p_referencia);
end;
$$;

revoke all on function public.auditar_empresa(uuid, text, text, text) from public, anon, authenticated;

-- Pesos sin decimales para el detalle: 1.250.000
create or replace function public.auditoria_cop(v numeric)
returns text
language sql immutable
set search_path = public
as $$ select '$' || replace(to_char(round(coalesce(v, 0)), 'FM999G999G999G990'), ',', '.') $$;

-- ── Disparadores ────────────────────────────────────────────────────────────

-- Cotizaciones: anulación, descuento, crédito autorizado.
create or replace function public.auditoria_cotizaciones()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ref text := 'cotizacion:' || new.id;
  v_num text := coalesce(new.numero, 'sin número');
begin
  if tg_op = 'UPDATE' then
    if new.anulado_at is not null and old.anulado_at is null then
      perform public.auditar_empresa(new.empresa_id, 'cotizacion_anulada',
        format('Anuló la cotización %s (%s). Motivo: %s', v_num, public.auditoria_cop(new.total),
               coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')), v_ref);
    end if;
    if coalesce(new.descuento_pct, 0) <> coalesce(old.descuento_pct, 0) then
      perform public.auditar_empresa(new.empresa_id, 'descuento',
        format('Cambió el descuento de la cotización %s de %s%% a %s%%', v_num,
               coalesce(old.descuento_pct, 0)::float8, coalesce(new.descuento_pct, 0)::float8), v_ref);
    end if;
    if new.credito_autorizado_at is not null and old.credito_autorizado_at is distinct from new.credito_autorizado_at then
      perform public.auditar_empresa(new.empresa_id, 'credito_autorizado',
        format('Autorizó crédito en la cotización %s (%s)', v_num, public.auditoria_cop(new.total)), v_ref);
    end if;
  elsif tg_op = 'INSERT' and coalesce(new.descuento_pct, 0) > 0 then
    perform public.auditar_empresa(new.empresa_id, 'descuento',
      format('Creó la cotización %s con %s%% de descuento', v_num, new.descuento_pct::float8), v_ref);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.cotizaciones;
create trigger zz_auditoria after insert or update on public.cotizaciones
  for each row execute function public.auditoria_cotizaciones();

-- Pagos de cotizaciones: anulación y pagos autorizados por debajo del anticipo.
create or replace function public.auditoria_ventas()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_num text;
begin
  select numero into v_num from public.cotizaciones where id = new.cotizacion_id;
  if tg_op = 'INSERT' and new.autorizado_por is not null then
    perform public.auditar_empresa(new.empresa_id, 'pago_autorizado',
      format('Registró un pago autorizado de %s%s. Motivo: %s', public.auditoria_cop(new.monto),
             coalesce(' en la cotización ' || v_num, ''), coalesce(nullif(trim(new.motivo_autorizacion), ''), 'sin motivo')),
      'cotizacion:' || new.cotizacion_id);
  elsif tg_op = 'UPDATE' and new.anulado_at is not null and old.anulado_at is null then
    perform public.auditar_empresa(new.empresa_id, 'pago_anulado',
      format('Anuló el pago %s de %s%s. Motivo: %s', coalesce(new.numero_recibo, ''), public.auditoria_cop(new.monto),
             coalesce(' (cotización ' || v_num || ')', ''), coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')),
      case when new.cotizacion_id is not null then 'cotizacion:' || new.cotizacion_id end);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.ventas;
create trigger zz_auditoria after insert or update on public.ventas
  for each row execute function public.auditoria_ventas();

create or replace function public.auditoria_ventas_mostrador()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.anulado_at is not null and old.anulado_at is null then
    perform public.auditar_empresa(new.empresa_id, 'venta_anulada',
      format('Anuló la venta de mostrador %s (%s). Motivo: %s', coalesce(new.numero, ''), public.auditoria_cop(new.total),
             coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')), null);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.ventas_mostrador;
create trigger zz_auditoria after update on public.ventas_mostrador
  for each row execute function public.auditoria_ventas_mostrador();

-- Caja: apertura, cierre (con diferencia) y reapertura.
create or replace function public.auditoria_caja()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ref text := 'caja:' || new.id;
begin
  if tg_op = 'INSERT' then
    perform public.auditar_empresa(new.empresa_id, 'caja_abierta',
      format('Abrió la caja con %s', public.auditoria_cop(new.opening_amount)), v_ref);
  elsif new.closed_at is not null and old.closed_at is null then
    perform public.auditar_empresa(new.empresa_id,
      case when coalesce(new.difference, 0) <> 0 then 'caja_diferencia' else 'caja_cerrada' end,
      format('Cerró la caja. Esperado %s, contado %s%s%s', public.auditoria_cop(new.expected_amount),
             public.auditoria_cop(new.counted_amount),
             case when coalesce(new.difference, 0) > 0 then ', sobran ' || public.auditoria_cop(new.difference)
                  when coalesce(new.difference, 0) < 0 then ', faltan ' || public.auditoria_cop(-new.difference)
                  else ', sin diferencia' end,
             coalesce('. Nota: ' || nullif(trim(new.observacion_cierre), ''), '')), v_ref);
  elsif new.closed_at is null and old.closed_at is not null then
    perform public.auditar_empresa(new.empresa_id, 'caja_reabierta', 'Reabrió la caja', v_ref);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.cash_register_sessions;
create trigger zz_auditoria after insert or update on public.cash_register_sessions
  for each row execute function public.auditoria_caja();

-- Egresos de caja y su anulación (los de nómina y préstamos se ven en su propio registro).
create or replace function public.auditoria_caja_movimientos()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ref text := 'caja:' || new.session_id;
begin
  if tg_op = 'INSERT' and new.categoria not in ('nomina', 'prestamo', 'reverso_anulacion') then
    perform public.auditar_empresa(new.empresa_id, 'egreso',
      format('Sacó %s de caja (%s): %s', public.auditoria_cop(new.monto), new.categoria, coalesce(new.concepto, '')), v_ref);
  elsif tg_op = 'UPDATE' and new.anulado_at is not null and old.anulado_at is null then
    perform public.auditar_empresa(new.empresa_id, 'egreso_anulado',
      format('Anuló un egreso de %s (%s). Motivo: %s', public.auditoria_cop(new.monto), coalesce(new.concepto, ''),
             coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')), v_ref);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.caja_movimientos;
create trigger zz_auditoria after insert or update on public.caja_movimientos
  for each row execute function public.auditoria_caja_movimientos();

-- Trabajadores: préstamos, adelantos, bonos y descuentos; y su anulación.
create or replace function public.auditoria_empleado_movimientos()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_nombre text;
  v_ref text := 'trabajador:' || new.empleado_id;
begin
  if new.liquidacion_id is not null and tg_op = 'UPDATE' and new.anulado_at is not distinct from old.anulado_at then
    return null; -- solo se asignó a una liquidación
  end if;
  select nombre into v_nombre from public.empleados where id = new.empleado_id;
  if tg_op = 'INSERT' and new.tipo in ('prestamo', 'adelanto', 'bono', 'otro_descuento', 'otro_a_favor')
     and (new.cuota is null or new.cuota = 1) and new.origen_liquidacion_id is null then
    perform public.auditar_empresa(new.empresa_id, 'trabajador_' || new.tipo,
      format('%s a %s: %s%s', case new.tipo when 'prestamo' then 'Préstamo' when 'adelanto' then 'Adelanto'
                                when 'bono' then 'Bono' when 'otro_descuento' then 'Descuento' else 'Pago adicional' end,
             coalesce(v_nombre, 'un trabajador'), public.auditoria_cop(new.monto),
             coalesce(' (' || nullif(trim(new.concepto), '') || ')', '')), v_ref);
  elsif tg_op = 'UPDATE' and new.anulado_at is not null and old.anulado_at is null
        and (new.cuota is null or new.cuota = 1) then
    perform public.auditar_empresa(new.empresa_id, 'trabajador_anulado',
      format('Anuló un %s de %s (%s). Motivo: %s', new.tipo, coalesce(v_nombre, 'un trabajador'),
             public.auditoria_cop(new.monto), coalesce(nullif(trim(new.motivo_anulacion), ''), 'sin motivo')), v_ref);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.empleado_movimientos;
create trigger zz_auditoria after insert or update on public.empleado_movimientos
  for each row execute function public.auditoria_empleado_movimientos();

-- Anticipos por debajo del mínimo: quién los aprobó o rechazó.
create or replace function public.auditoria_solicitudes_anticipo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_num text;
begin
  if new.estado in ('aprobada', 'rechazada') and old.estado = 'pendiente' then
    select numero into v_num from public.cotizaciones where id = new.cotizacion_id;
    perform public.auditar_empresa(new.empresa_id, 'anticipo_' || new.estado,
      format('%s el anticipo por debajo del mínimo en la cotización %s%s',
             case new.estado when 'aprobada' then 'Aprobó' else 'Rechazó' end, coalesce(v_num, ''),
             coalesce('. Motivo: ' || nullif(trim(new.motivo_rechazo), ''), '')),
      'cotizacion:' || new.cotizacion_id);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.solicitudes_anticipo;
create trigger zz_auditoria after update on public.solicitudes_anticipo
  for each row execute function public.auditoria_solicitudes_anticipo();

-- Inventario: precios, borrados y ajustes manuales de existencias.
create or replace function public.auditoria_items_inventario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.auditar_empresa(old.empresa_id, 'item_borrado', format('Borró del inventario «%s»', old.nombre), null);
    return null;
  end if;
  if coalesce(new.precio_venta, 0) <> coalesce(old.precio_venta, 0) or coalesce(new.precio_costo, 0) <> coalesce(old.precio_costo, 0) then
    perform public.auditar_empresa(new.empresa_id, 'precio',
      format('Cambió el precio de «%s»: venta %s → %s, costo %s → %s', new.nombre,
             public.auditoria_cop(old.precio_venta), public.auditoria_cop(new.precio_venta),
             public.auditoria_cop(old.precio_costo), public.auditoria_cop(new.precio_costo)), 'item:' || new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.items_inventario;
create trigger zz_auditoria after update or delete on public.items_inventario
  for each row execute function public.auditoria_items_inventario();

create or replace function public.auditoria_movimientos_inventario()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_nombre text;
begin
  if new.tipo = 'ajuste' then
    select nombre into v_nombre from public.items_inventario where id = new.item_id;
    perform public.auditar_empresa(new.empresa_id, 'ajuste_inventario',
      format('Ajustó «%s» de %s a %s%s', coalesce(v_nombre, 'un ítem'), new.cantidad_anterior::float8,
             new.cantidad_posterior::float8, coalesce('. Motivo: ' || nullif(trim(new.motivo), ''), '')),
      'item:' || new.item_id);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.movimientos_inventario;
create trigger zz_auditoria after insert on public.movimientos_inventario
  for each row execute function public.auditoria_movimientos_inventario();

-- Clientes borrados.
create or replace function public.auditoria_clientes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.auditar_empresa(old.empresa_id, 'cliente_borrado',
    format('Borró el cliente %s', trim(coalesce(old.nombre, '') || ' ' || coalesce(old.apellido, ''))), null);
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.clientes;
create trigger zz_auditoria after delete on public.clientes
  for each row execute function public.auditoria_clientes();

-- Usuarios: altas, rol, activar/desactivar y borrado.
create or replace function public.auditoria_usuarios()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_quien text := trim(coalesce(new.nombre, '') || ' ' || coalesce(new.apellido, ''));
  v_ref text := 'usuario:' || new.id;
begin
  if tg_op = 'INSERT' then
    perform public.auditar_empresa(new.empresa_id, 'usuario_creado',
      format('Creó el usuario %s (%s)', v_quien, new.rol), v_ref);
    return null;
  end if;
  if new.eliminado_at is not null and old.eliminado_at is null then
    perform public.auditar_empresa(new.empresa_id, 'usuario_borrado', format('Borró el usuario %s', v_quien), v_ref);
    return null;
  end if;
  if new.rol is distinct from old.rol then
    perform public.auditar_empresa(new.empresa_id, 'usuario_rol',
      format('Cambió el rol de %s: %s → %s', v_quien, old.rol, new.rol), v_ref);
  end if;
  if new.activo is distinct from old.activo then
    perform public.auditar_empresa(new.empresa_id, case when new.activo then 'usuario_activado' else 'usuario_desactivado' end,
      format('%s a %s', case when new.activo then 'Activó' else 'Desactivó' end, v_quien), v_ref);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.usuarios;
create trigger zz_auditoria after insert or update on public.usuarios
  for each row execute function public.auditoria_usuarios();

-- Un usuario borrado del todo (sin historial) también deja rastro.
create or replace function public.auditoria_usuarios_borrado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.auditar_empresa(old.empresa_id, 'usuario_borrado',
    format('Borró el usuario %s', trim(coalesce(old.nombre, '') || ' ' || coalesce(old.apellido, ''))), null);
  return null;
end;
$$;

drop trigger if exists zz_auditoria_borrado on public.usuarios;
create trigger zz_auditoria_borrado after delete on public.usuarios
  for each row
  when (current_setting('vidriosystem.borrando_empresa', true) is distinct from 'on')
  execute function public.auditoria_usuarios_borrado();

-- Configuración de la vidriería.
create or replace function public.auditoria_configuracion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then
    perform public.auditar_empresa(new.empresa_id, 'configuracion', 'Cambió los datos de la vidriería', null);
  end if;
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.configuracion_empresa;
create trigger zz_auditoria after update on public.configuracion_empresa
  for each row execute function public.auditoria_configuracion();

-- ── Entradas al sistema ─────────────────────────────────────────────────────
-- La app la llama al iniciar sesión. Una por usuario cada 10 minutos (recargar no cuenta).

create or replace function public.auditoria_registrar_entrada()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_empresa uuid;
begin
  select empresa_id into v_empresa from public.usuarios where id = auth.uid() and eliminado_at is null;
  if v_empresa is null then return; end if;
  if exists (
    select 1 from public.empresa_auditoria
    where empresa_id = v_empresa and usuario_id = auth.uid() and accion = 'entrada'
      and created_at > now() - interval '10 minutes'
  ) then
    return;
  end if;
  perform public.auditar_empresa(v_empresa, 'entrada', 'Entró al sistema', null);
end;
$$;

revoke all on function public.auditoria_registrar_entrada() from public, anon;
grant execute on function public.auditoria_registrar_entrada() to authenticated;

-- ── Leer (solo el admin de la vidriería) ────────────────────────────────────

create or replace function public.auditoria_vidrieria_buscar(
  p_usuario_id uuid default null,
  p_accion text default null,
  p_desde date default null,
  p_hasta date default null,
  p_texto text default null,
  p_limite integer default 50,
  p_antes_id bigint default null
)
returns table (
  id bigint, created_at timestamptz, usuario_id uuid, usuario_nombre text,
  accion text, detalle text, referencia text, total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_empresa uuid := public.current_empresa_id();
begin
  if v_empresa is null or public.get_user_rol() <> 'admin'::public.rol_usuario then
    raise exception 'Solo el administrador ve la auditoría' using errcode = '42501';
  end if;
  return query
  with filtrada as (
    select a.* from public.empresa_auditoria a
    where a.empresa_id = v_empresa
      and (p_usuario_id is null or a.usuario_id = p_usuario_id)
      and (p_accion is null or a.accion = p_accion or a.accion like p_accion || '\_%')
      and (p_desde is null or a.created_at >= (p_desde::timestamp at time zone 'America/Bogota'))
      and (p_hasta is null or a.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Bogota'))
      and (p_texto is null or a.detalle ilike '%' || p_texto || '%' or a.usuario_nombre ilike '%' || p_texto || '%')
  )
  select f.id, f.created_at, f.usuario_id, f.usuario_nombre, f.accion, f.detalle, f.referencia,
         (select count(*) from filtrada)
  from filtrada f
  where p_antes_id is null or f.id < p_antes_id
  order by f.id desc
  limit least(greatest(coalesce(p_limite, 50), 1), 200);
end;
$$;

revoke all on function public.auditoria_vidrieria_buscar(uuid, text, date, date, text, integer, bigint) from public, anon;
grant execute on function public.auditoria_vidrieria_buscar(uuid, text, date, date, text, integer, bigint) to authenticated;
