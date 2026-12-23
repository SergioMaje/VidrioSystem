-- Facturación electrónica con DB Factus (ver docs/PLAN-DBFACTUS.md).
--
-- Tres piezas:
--   * fe_config: una fila por vidriería con el ambiente, la numeración y la llave de
--     DB Factus. La llave va en Supabase Vault; aquí solo queda el id del secreto y
--     una pista (dbf_test_…d67e) para reconocerla. La configura el superadmin.
--   * fe_documentos: el libro de todo lo que se manda a DB Factus. Nunca se borra.
--   * Funciones: el superadmin configura (con modo sudo); la Edge Function
--     `facturacion` (service_role) lee la llave, reserva el número y guarda el resultado.
--
-- Numeración: DB Factus pide que llevemos el consecutivo. Un rechazo de la DIAN deja el
-- número libre, así que solo se avanza cuando el documento queda aprobado o la API dice
-- `numero_ya_usado`. `enviando_desde` es además el candado: DB Factus procesa un
-- documento a la vez por empresa (429 ocupado), y así no lo provocamos nosotros.

-- ── 1. Configuración por vidriería ──────────────────────────────────────────────

create table if not exists public.fe_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  activa boolean not null default false,
  ambiente text not null default 'sandbox' check (ambiente in ('sandbox', 'produccion')),
  llave_secret_id uuid,
  llave_pista text,
  llave_cargada_at timestamptz,
  -- Factura de venta: prefijo y resolución de la vidriería (en sandbox DB Factus usa los suyos).
  prefijo_factura text not null default 'SETP' check (prefijo_factura ~ '^[A-Za-z0-9]{1,4}$'),
  resolucion_factura text,
  siguiente_factura bigint not null default 1 check (siguiente_factura > 0),
  prefijo_nc text not null default 'NC' check (prefijo_nc ~ '^[A-Za-z0-9]{1,4}$'),
  siguiente_nc bigint not null default 1 check (siguiente_nc > 0),
  -- Municipio de los clientes sin municipio propio (id de DB Factus; 605 = Neiva).
  municipio_id integer not null default 605,
  enviando_desde timestamptz,
  ultima_prueba_at timestamptz,
  ultima_prueba jsonb,
  updated_at timestamptz not null default now()
);
alter table public.fe_config enable row level security;
revoke all on public.fe_config from anon, authenticated;

comment on table public.fe_config is
  'Facturación electrónica (DB Factus) por vidriería. La llave vive en Vault; aquí solo su id.';

-- ── 2. Documentos enviados ──────────────────────────────────────────────────────

create table if not exists public.fe_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('factura', 'nota_credito', 'nota_debito', 'documento_soporte', 'nota_ajuste')),
  estado text not null check (estado in ('enviando', 'aprobado', 'rechazado', 'incierto')),
  ambiente text not null check (ambiente in ('sandbox', 'produccion')),
  numero text,               -- prefijo + consecutivo que asignó DB Factus (en sandbox, el suyo)
  numero_solicitado text,    -- el que mandamos
  cotizacion_id uuid references public.cotizaciones(id) on delete set null,
  referencia_id uuid references public.fe_documentos(id),  -- factura que corrige una nota
  motivo text,
  total numeric(14,2),
  cufe text,
  qr text,
  consulta_dian text,
  fecha_dian text,
  mensaje text,
  errores text[] not null default '{}',
  error_codigo text,
  payload jsonb,
  respuesta jsonb,
  -- Factura anulada con una nota crédito aprobada: deja de contar como la factura viva de
  -- la cotización, y se puede emitir otra (la corregida).
  anulada boolean not null default false,
  creado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_fe_documentos_empresa on public.fe_documentos(empresa_id, created_at desc);
create index if not exists idx_fe_documentos_cotizacion on public.fe_documentos(cotizacion_id);
-- Una cotización tiene a lo sumo una factura viva (enviándose, en duda o aprobada).
create unique index if not exists uq_fe_factura_por_cotizacion on public.fe_documentos(cotizacion_id)
  where tipo = 'factura' and estado in ('enviando', 'incierto', 'aprobado') and not anulada;
-- Una factura tiene a lo sumo una nota crédito de anulación viva.
create unique index if not exists uq_fe_anulacion_por_factura on public.fe_documentos(referencia_id)
  where tipo = 'nota_credito' and estado in ('enviando', 'incierto', 'aprobado');

alter table public.fe_documentos enable row level security;
revoke all on public.fe_documentos from anon, authenticated;
grant select on public.fe_documentos to authenticated;
-- Los usuarios ven los de su vidriería; nadie escribe desde el navegador (solo la Edge Function).
drop policy if exists fe_documentos_select on public.fe_documentos;
create policy fe_documentos_select on public.fe_documentos
  for select to authenticated using (empresa_id = public.current_empresa_id());

comment on table public.fe_documentos is
  'Libro de documentos electrónicos enviados a DB Factus. Lo escribe solo la Edge Function `facturacion`.';

-- ── 3. Eventos de la ficha de la vidriería ─────────────────────────────────────

alter table public.empresa_eventos drop constraint if exists empresa_eventos_tipo_check;
alter table public.empresa_eventos add constraint empresa_eventos_tipo_check
  check (tipo in ('suspendida', 'reactivada', 'nota', 'plan', 'pago', 'borrado_programado',
                  'borrado_cancelado', 'facturacion'));

-- ── 4. Superadmin ───────────────────────────────────────────────────────────────

-- Configuración de una vidriería, sin la llave. Si no tiene fila, devuelve los valores
-- por defecto para que el formulario arranque lleno.
create or replace function public.plataforma_fe_config(p_empresa_id uuid)
returns table (
  activa boolean, ambiente text, llave_pista text, llave_cargada_at timestamptz,
  prefijo_factura text, resolucion_factura text, siguiente_factura bigint,
  prefijo_nc text, siguiente_nc bigint, municipio_id integer,
  ultima_prueba_at timestamptz, ultima_prueba jsonb,
  aprobados bigint, rechazados bigint, inciertos bigint
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma';
  end if;
  return query
  select coalesce(c.activa, false), coalesce(c.ambiente, 'sandbox'), c.llave_pista, c.llave_cargada_at,
         coalesce(c.prefijo_factura, 'SETP'), c.resolucion_factura, coalesce(c.siguiente_factura, 1),
         coalesce(c.prefijo_nc, 'NC'), coalesce(c.siguiente_nc, 1), coalesce(c.municipio_id, 605),
         c.ultima_prueba_at, c.ultima_prueba,
         (select count(*) from public.fe_documentos d where d.empresa_id = p_empresa_id and d.estado = 'aprobado'),
         (select count(*) from public.fe_documentos d where d.empresa_id = p_empresa_id and d.estado = 'rechazado'),
         (select count(*) from public.fe_documentos d where d.empresa_id = p_empresa_id and d.estado = 'incierto')
  from (select 1) uno
  left join public.fe_config c on c.empresa_id = p_empresa_id;
end;
$$;

create or replace function public.plataforma_fe_guardar(
  p_empresa_id uuid, p_activa boolean, p_ambiente text,
  p_prefijo_factura text, p_resolucion_factura text, p_siguiente_factura bigint,
  p_prefijo_nc text, p_siguiente_nc bigint, p_municipio_id integer
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_llave uuid;
  v_ambiente text;
begin
  perform public.plataforma_requiere_sudo();
  if not exists (select 1 from public.empresas where id = p_empresa_id) then
    raise exception 'La vidrieria no existe';
  end if;
  -- El ambiente lo define la llave (dbf_test_ o dbf_), nunca el formulario: así una llave
  -- real no puede quedar marcada «de pruebas» ni al revés. p_ambiente solo se compara.
  select llave_secret_id, ambiente into v_llave, v_ambiente from public.fe_config where empresa_id = p_empresa_id;
  if p_activa and v_llave is null then
    raise exception 'Carga primero la llave de DB Factus';
  end if;
  v_ambiente := coalesce(v_ambiente, 'sandbox');
  if p_ambiente is distinct from v_ambiente then
    raise exception 'El ambiente lo define la llave cargada (%)', v_ambiente;
  end if;
  if v_ambiente = 'produccion' and nullif(trim(p_resolucion_factura), '') is null then
    raise exception 'En producción la factura necesita el número de resolución';
  end if;

  insert into public.fe_config as c (empresa_id, activa, ambiente, prefijo_factura, resolucion_factura,
                                     siguiente_factura, prefijo_nc, siguiente_nc, municipio_id)
  values (p_empresa_id, p_activa, p_ambiente, upper(trim(p_prefijo_factura)), nullif(trim(p_resolucion_factura), ''),
          p_siguiente_factura, upper(trim(p_prefijo_nc)), p_siguiente_nc, p_municipio_id)
  on conflict (empresa_id) do update set
    activa = excluded.activa, ambiente = excluded.ambiente, prefijo_factura = excluded.prefijo_factura,
    resolucion_factura = excluded.resolucion_factura, siguiente_factura = excluded.siguiente_factura,
    prefijo_nc = excluded.prefijo_nc, siguiente_nc = excluded.siguiente_nc,
    municipio_id = excluded.municipio_id, updated_at = now();

  perform public.plataforma_registrar_evento(p_empresa_id, 'facturacion',
    case when p_activa then 'Facturación electrónica activa' else 'Facturación electrónica apagada' end,
    format('Ambiente %s · factura %s desde %s · nota crédito %s desde %s',
           p_ambiente, upper(p_prefijo_factura), p_siguiente_factura, upper(p_prefijo_nc), p_siguiente_nc));
end;
$$;

-- Guarda o reemplaza la llave en Vault. Valida el formato y que coincida con el ambiente.
create or replace function public.plataforma_fe_guardar_llave(p_empresa_id uuid, p_llave text)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_llave text := trim(p_llave);
  v_ambiente text;
  v_secret uuid;
  v_pista text;
begin
  perform public.plataforma_requiere_sudo();
  if not exists (select 1 from public.empresas where id = p_empresa_id) then
    raise exception 'La vidrieria no existe';
  end if;
  if v_llave !~ '^dbf_(test_)?[A-Za-z0-9]{48}$' then
    raise exception 'La llave no tiene el formato de DB Factus (dbf_… o dbf_test_… y 48 caracteres)';
  end if;
  v_ambiente := case when v_llave like 'dbf_test_%' then 'sandbox' else 'produccion' end;
  v_pista := case when v_ambiente = 'sandbox' then 'dbf_test_…' else 'dbf_…' end || right(v_llave, 4);

  insert into public.fe_config (empresa_id, ambiente) values (p_empresa_id, v_ambiente)
  on conflict (empresa_id) do nothing;
  select llave_secret_id into v_secret from public.fe_config where empresa_id = p_empresa_id for update;

  if v_secret is null then
    v_secret := vault.create_secret(v_llave, 'dbfactus_' || p_empresa_id, 'Llave DB Factus de la vidriería');
  else
    perform vault.update_secret(v_secret, v_llave);
  end if;

  update public.fe_config
  set llave_secret_id = v_secret, llave_pista = v_pista, llave_cargada_at = now(),
      ambiente = v_ambiente, ultima_prueba_at = null, ultima_prueba = null, updated_at = now()
  where empresa_id = p_empresa_id;

  perform public.plataforma_registrar_evento(p_empresa_id, 'facturacion', 'Llave de DB Factus cargada',
    format('Ambiente %s · %s', v_ambiente, v_pista));
  return v_pista;
end;
$$;

-- Documentos de una vidriería para la ficha del superadmin.
create or replace function public.plataforma_fe_documentos(p_empresa_id uuid)
returns setof public.fe_documentos
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.es_admin_plataforma() then
    raise exception 'Solo los administradores de la plataforma';
  end if;
  return query select * from public.fe_documentos where empresa_id = p_empresa_id
    order by created_at desc limit 200;
end;
$$;

revoke execute on function public.plataforma_fe_config(uuid) from public, anon;
revoke execute on function public.plataforma_fe_guardar(uuid, boolean, text, text, text, bigint, text, bigint, integer) from public, anon;
revoke execute on function public.plataforma_fe_guardar_llave(uuid, text) from public, anon;
revoke execute on function public.plataforma_fe_documentos(uuid) from public, anon;
grant execute on function public.plataforma_fe_config(uuid) to authenticated;
grant execute on function public.plataforma_fe_guardar(uuid, boolean, text, text, text, bigint, text, bigint, integer) to authenticated;
grant execute on function public.plataforma_fe_guardar_llave(uuid, text) to authenticated;
grant execute on function public.plataforma_fe_documentos(uuid) to authenticated;

-- ── 5. La vidriería ─────────────────────────────────────────────────────────────

-- Lo único que la app de la vidriería necesita saber: si factura y en qué ambiente.
create or replace function public.fe_estado()
returns table (activa boolean, ambiente text)
language sql stable security definer
set search_path = public
as $$
  select coalesce(c.activa and c.llave_secret_id is not null, false), coalesce(c.ambiente, 'sandbox')
  from (select 1) uno
  left join public.fe_config c on c.empresa_id = public.current_empresa_id();
$$;
revoke execute on function public.fe_estado() from public, anon;
grant execute on function public.fe_estado() to authenticated;

-- ── 6. Edge Function (service_role) ─────────────────────────────────────────────

create or replace function public.fe_llave(p_empresa_id uuid)
returns text
language sql stable security definer
set search_path = public
as $$
  select s.decrypted_secret
  from public.fe_config c
  join vault.decrypted_secrets s on s.id = c.llave_secret_id
  where c.empresa_id = p_empresa_id;
$$;

-- Toma el candado de la empresa y entrega el número a usar. Un candado de más de
-- 3 minutos se da por abandonado (DB Factus responde en menos de 2).
create or replace function public.fe_iniciar_envio(p_empresa_id uuid, p_tipo text)
returns table (prefijo text, consecutivo bigint, ambiente text, resolucion text, municipio_id integer)
language plpgsql security definer
set search_path = public
as $$
begin
  update public.fe_config c set enviando_desde = now()
  where c.empresa_id = p_empresa_id and c.activa and c.llave_secret_id is not null
    and (c.enviando_desde is null or c.enviando_desde < now() - interval '3 minutes');
  if not found then
    if exists (select 1 from public.fe_config c where c.empresa_id = p_empresa_id and c.activa and c.llave_secret_id is not null) then
      raise exception 'OCUPADO: hay otro documento de esta vidriería enviándose; intenta en unos segundos';
    end if;
    raise exception 'La facturación electrónica no está activa para esta vidriería';
  end if;
  return query
  select case when p_tipo = 'nota_credito' then c.prefijo_nc else c.prefijo_factura end,
         case when p_tipo = 'nota_credito' then c.siguiente_nc else c.siguiente_factura end,
         c.ambiente, c.resolucion_factura, c.municipio_id
  from public.fe_config c where c.empresa_id = p_empresa_id;
end;
$$;

-- Suelta el candado. p_avanzar: el número quedó usado (aprobado o numero_ya_usado).
create or replace function public.fe_terminar_envio(p_empresa_id uuid, p_tipo text, p_avanzar boolean)
returns void
language sql security definer
set search_path = public
as $$
  update public.fe_config set
    enviando_desde = null,
    siguiente_factura = siguiente_factura + case when p_avanzar and p_tipo = 'factura' then 1 else 0 end,
    siguiente_nc = siguiente_nc + case when p_avanzar and p_tipo = 'nota_credito' then 1 else 0 end
  where empresa_id = p_empresa_id;
$$;

revoke execute on function public.fe_llave(uuid) from public, anon, authenticated;
revoke execute on function public.fe_iniciar_envio(uuid, text) from public, anon, authenticated;
revoke execute on function public.fe_terminar_envio(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.fe_llave(uuid) to service_role;
grant execute on function public.fe_iniciar_envio(uuid, text) to service_role;
grant execute on function public.fe_terminar_envio(uuid, text, boolean) to service_role;

-- ── 7. Auditoría de la vidriería ────────────────────────────────────────────────
--
-- Emitir y anular facturas es de lo más delicado: sale en Configuración → Auditoría.
-- Los documentos los escribe la Edge Function con la service_role, así que auth.uid()
-- viene vacío: el autor se toma de creado_por.

create or replace function public.auditoria_fe_autor(p_usuario uuid)
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce(nullif(trim(coalesce(nombre, '') || ' ' || coalesce(apellido, '')), ''), 'Usuario')
  from public.usuarios where id = p_usuario
$$;
revoke all on function public.auditoria_fe_autor(uuid) from public, anon, authenticated;

create or replace function public.auditoria_fe_documentos()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cot text;
  v_factura text;
  v_pruebas text := case when new.ambiente = 'sandbox' then ' · pruebas, sin validez fiscal' else '' end;
  v_accion text;
  v_detalle text;
begin
  -- Solo cuando el envío termina (aprobado o rechazado), una vez.
  if new.estado = old.estado or new.estado not in ('aprobado', 'rechazado') then return null; end if;
  if current_setting('vidriosystem.borrando_empresa', true) = 'on' then return null; end if;

  select numero into v_cot from public.cotizaciones where id = new.cotizacion_id;
  if new.referencia_id is not null then
    select coalesce(numero, numero_solicitado) into v_factura from public.fe_documentos where id = new.referencia_id;
  end if;

  if new.tipo = 'factura' and new.estado = 'aprobado' then
    v_accion := 'factura_emitida';
    v_detalle := format('Emitió la factura electrónica %s por %s%s%s', new.numero, public.auditoria_cop(new.total),
                        coalesce(' (cotización ' || v_cot || ')', ''), v_pruebas);
  elsif new.tipo = 'factura' then
    v_accion := 'factura_rechazada';
    v_detalle := format('La DIAN rechazó la factura%s: %s%s', coalesce(' de la cotización ' || v_cot, ''),
                        coalesce(new.mensaje, 'sin detalle'), v_pruebas);
  elsif new.tipo = 'nota_credito' and new.estado = 'aprobado' then
    v_accion := 'factura_anulada';
    v_detalle := format('Anuló la factura electrónica %s con la nota crédito %s (%s). Motivo: %s%s',
                        coalesce(v_factura, ''), new.numero, public.auditoria_cop(new.total),
                        coalesce(nullif(trim(new.motivo), ''), 'sin motivo'), v_pruebas);
  elsif new.tipo = 'nota_credito' then
    v_accion := 'factura_rechazada';
    v_detalle := format('La DIAN rechazó la nota crédito para anular la factura %s: %s%s',
                        coalesce(v_factura, ''), coalesce(new.mensaje, 'sin detalle'), v_pruebas);
  else
    return null;
  end if;

  insert into public.empresa_auditoria (empresa_id, usuario_id, usuario_nombre, accion, detalle, referencia)
  values (new.empresa_id, new.creado_por,
          case when new.creado_por is null then 'Sistema' else public.auditoria_fe_autor(new.creado_por) end,
          v_accion, v_detalle, case when new.cotizacion_id is not null then 'cotizacion:' || new.cotizacion_id end);
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.fe_documentos;
create trigger zz_auditoria after update of estado on public.fe_documentos
  for each row execute function public.auditoria_fe_documentos();

-- Lo que hace el soporte de VidrioSystem desde el panel: encender, apagar, cambiar la llave.
-- Va con autor «Soporte de VidrioSystem» y sin usuario_id (no es un usuario de la vidriería).
create or replace function public.auditoria_fe_config()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_detalle text;
  v_amb text := case when new.ambiente = 'sandbox' then 'pruebas' else 'producción' end;
begin
  if current_setting('vidriosystem.borrando_empresa', true) = 'on' then return null; end if;
  if tg_op = 'UPDATE' and new.llave_pista is distinct from old.llave_pista and new.llave_pista is not null then
    v_detalle := format('Cargó la llave de facturación electrónica (%s, %s)', v_amb, new.llave_pista);
  elsif tg_op = 'UPDATE' and new.activa is distinct from old.activa then
    v_detalle := case when new.activa then format('Encendió la facturación electrónica (%s)', v_amb)
                      else 'Apagó la facturación electrónica' end;
  else
    return null;
  end if;
  insert into public.empresa_auditoria (empresa_id, usuario_id, usuario_nombre, accion, detalle)
  values (new.empresa_id, null, 'Soporte de VidrioSystem', 'factura_configuracion', v_detalle);
  return null;
end;
$$;

drop trigger if exists zz_auditoria on public.fe_config;
create trigger zz_auditoria after update on public.fe_config
  for each row execute function public.auditoria_fe_config();
