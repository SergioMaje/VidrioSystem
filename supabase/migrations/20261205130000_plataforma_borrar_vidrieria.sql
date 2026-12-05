-- Borrar una vidriería desde el panel del superadmin, programado a 30 días.
--
-- Borrar no tiene vuelta atrás, así que pide más que suspender (código nuevo,
-- motivo, nota de 5 letras y el nombre):
--
--   1. La vidriería tiene que estar suspendida.
--   2. Dos códigos del 2FA: uno para empezar (plataforma_preparar_borrado) y otro,
--      al menos 30 s después y en los 10 minutos siguientes, para confirmar
--      (plataforma_programar_borrado). Los dos los hace la misma persona.
--   3. Escribir el nombre de la vidriería y además «BORRAR DEFINITIVAMENTE».
--   4. Una nota de al menos 10 letras.
--
-- No se borra en el momento: queda programada a 30 días y mientras tanto se puede
-- cancelar (y no se puede reactivar sin cancelar antes). Un trabajo de pg_cron
-- corre cada noche y borra las vencidas: todos sus registros, sus usuarios (y sus
-- cuentas de acceso) y el logo. La auditoría se queda, con el nombre en el detalle.

-- ── 1. Estado del borrado ───────────────────────────────────────────────────

create table if not exists public.empresa_borrados (
  empresa_id          uuid primary key references public.empresas(id) on delete cascade,
  preparado_por       uuid not null references auth.users(id),
  preparado_at        timestamptz not null default now(),
  preparado_codigo_at timestamptz not null,
  borrar_el           timestamptz,
  solicitado_por      uuid references auth.users(id),
  solicitado_email    text,
  nota                text
);

comment on table public.empresa_borrados is
  'Vidrierías en camino a borrarse. Sin borrar_el = solo se empezó (primer código); con borrar_el = programada.';

alter table public.empresa_borrados enable row level security;
revoke all on public.empresa_borrados from anon, authenticated;

-- ── 2. Historial: dos tipos de evento nuevos ────────────────────────────────

alter table public.empresa_eventos drop constraint if exists empresa_eventos_tipo_check;
alter table public.empresa_eventos add constraint empresa_eventos_tipo_check check (
  tipo in ('suspendida', 'reactivada', 'nota', 'plan', 'pago', 'borrado_programado', 'borrado_cancelado')
);

-- ── 3. Empezar: primer código ───────────────────────────────────────────────

create or replace function public.plataforma_preparar_borrado(p_empresa_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
begin
  perform public.plataforma_requiere_codigo_nuevo();

  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if v_empresa.activa then
    raise exception 'Primero suspende la vidrieria; solo se borra una suspendida';
  end if;
  if exists (select 1 from public.empresa_borrados where empresa_id = p_empresa_id and borrar_el is not null) then
    raise exception 'La vidrieria ya tiene el borrado programado';
  end if;

  insert into public.empresa_borrados (empresa_id, preparado_por, preparado_at, preparado_codigo_at)
  values (p_empresa_id, auth.uid(), now(), public.plataforma_ultimo_codigo())
  on conflict (empresa_id) do update
    set preparado_por = excluded.preparado_por,
        preparado_at = excluded.preparado_at,
        preparado_codigo_at = excluded.preparado_codigo_at;
end;
$$;

-- ── 4. Confirmar: segundo código, nombre, frase y nota ──────────────────────

create or replace function public.plataforma_programar_borrado(
  p_empresa_id uuid, p_nota text, p_nombre text, p_frase text
)
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
  v_borrado public.empresa_borrados;
  v_hasta timestamptz := now() + interval '30 days';
begin
  perform public.plataforma_requiere_codigo_nuevo();

  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if v_empresa.activa then
    raise exception 'Primero suspende la vidrieria; solo se borra una suspendida';
  end if;

  select * into v_borrado from public.empresa_borrados where empresa_id = p_empresa_id for update;
  if not found or v_borrado.preparado_por is distinct from auth.uid()
     or v_borrado.preparado_at < now() - interval '10 minutes' then
    raise exception 'Empieza de nuevo el borrado: el primer codigo vencio o lo pidio otra persona';
  end if;
  if v_borrado.borrar_el is not null then
    raise exception 'La vidrieria ya tiene el borrado programado';
  end if;
  if coalesce(public.plataforma_ultimo_codigo() < v_borrado.preparado_codigo_at + interval '30 seconds', true) then
    raise exception 'CODIGO_REQUERIDO: el segundo codigo tiene que ser distinto del primero (espera el siguiente)';
  end if;

  if lower(trim(coalesce(p_nombre, ''))) <> lower(trim(v_empresa.nombre)) then
    raise exception 'El nombre escrito no coincide con el de la vidrieria';
  end if;
  if trim(coalesce(p_frase, '')) <> 'BORRAR DEFINITIVAMENTE' then
    raise exception 'Escribe la frase BORRAR DEFINITIVAMENTE tal cual, en mayusculas';
  end if;
  if length(trim(coalesce(p_nota, ''))) < 10 then
    raise exception 'Escribe una nota de al menos 10 letras que explique por que se borra';
  end if;

  update public.empresa_borrados
  set borrar_el = v_hasta,
      solicitado_por = auth.uid(),
      solicitado_email = (select email from auth.users where id = auth.uid()),
      nota = trim(p_nota)
  where empresa_id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'borrado_programado',
    'Borrado programado para el ' || to_char(v_hasta at time zone 'America/Bogota', 'DD/MM/YYYY'),
    trim(p_nota));

  return v_hasta;
end;
$$;

-- ── 5. Cancelar ─────────────────────────────────────────────────────────────

create or replace function public.plataforma_cancelar_borrado(p_empresa_id uuid, p_nota text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_sudo();
  if length(trim(coalesce(p_nota, ''))) < 5 then
    raise exception 'Escribe una nota que explique por que se cancela';
  end if;

  delete from public.empresa_borrados where empresa_id = p_empresa_id and borrar_el is not null;
  if not found then raise exception 'La vidrieria no tiene un borrado programado'; end if;

  perform public.plataforma_registrar_evento(p_empresa_id, 'borrado_cancelado', 'Borrado cancelado', p_nota);
end;
$$;

-- ── 6. Consultar ────────────────────────────────────────────────────────────

create or replace function public.plataforma_estado_borrado(p_empresa_id uuid)
returns table (borrar_el timestamptz, solicitado_email text, nota text)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
    select b.borrar_el, b.solicitado_email, b.nota
    from public.empresa_borrados b
    where b.empresa_id = p_empresa_id and b.borrar_el is not null;
end;
$$;

-- ── 7. Reactivar: no con un borrado programado ──────────────────────────────
-- Cuerpo de 20261203140000 más la comprobación del borrado.

create or replace function public.plataforma_reactivar_empresa(p_empresa_id uuid, p_nota text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_codigo_nuevo();
  if length(trim(coalesce(p_nota, ''))) < 5 then
    raise exception 'Escribe una nota que explique la reactivacion';
  end if;
  if exists (select 1 from public.empresa_borrados where empresa_id = p_empresa_id and borrar_el is not null) then
    raise exception 'La vidrieria tiene el borrado programado: cancelalo antes de reactivarla';
  end if;

  update public.empresas
  set activa = true, suspension_motivo = null, suspension_mensaje = null, suspendida_at = null
  where id = p_empresa_id and not activa;
  if not found then raise exception 'La vidrieria no existe o ya esta activa'; end if;

  perform public.plataforma_registrar_evento(p_empresa_id, 'reactivada', 'Reactivada', p_nota);
end;
$$;

-- ── 8. Los registros protegidos se dejan borrar solo durante el borrado ─────
-- Mismos cuerpos de siempre; la única diferencia es la marca
-- vidriosystem.borrando_empresa, que solo pone plataforma_borrar_empresa.

create or replace function public.ventas_inmutable()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  c_mutables constant text[] := array['desembolso_id', 'anulado_at', 'anulado_por', 'motivo_anulacion'];
begin
  if tg_op = 'DELETE' then
    if current_setting('vidriosystem.borrando_empresa', true) = 'on' then
      return old;
    end if;
    raise exception 'Un cobro no se puede borrar: anúlalo';
  end if;

  if old.anulado_at is not null then
    raise exception 'Este cobro está anulado y no se puede modificar';
  end if;

  if (to_jsonb(new) - c_mutables) is distinct from (to_jsonb(old) - c_mutables) then
    raise exception 'Los datos de un cobro no se pueden modificar';
  end if;

  return new;
end;
$$;

create or replace function public.cotizaciones_proteger_anulada()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.estado = 'anulada'::public.estado_cotizacion
       and current_setting('vidriosystem.borrando_empresa', true) is distinct from 'on' then
      raise exception 'La cotización % está anulada y no se puede borrar', old.numero;
    end if;
    return old;
  end if;

  if old.estado = 'anulada'::public.estado_cotizacion then
    raise exception 'La cotización % está anulada y no se puede modificar', old.numero;
  end if;

  if new.estado = 'anulada'::public.estado_cotizacion
     and current_setting('glazz.anulando_cotizacion', true) is distinct from 'on' then
    raise exception 'Una cotización solo se anula con "Anular cotización"';
  end if;

  return new;
end;
$$;

-- ── 9. Borrar de verdad (solo lo llama el trabajo nocturno) ─────────────────

create or replace function public.plataforma_borrar_empresa(p_empresa_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
  v_borrado public.empresa_borrados;
  v_usuarios uuid[];
  v_pendientes text[];
  v_quedan text[];
  v_tabla text;
  v_vuelta int := 0;
begin
  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then return; end if;
  select * into v_borrado from public.empresa_borrados where empresa_id = p_empresa_id;
  if not found or v_borrado.borrar_el is null or v_borrado.borrar_el > now() or v_empresa.activa then
    raise exception 'La vidrieria % no esta programada para borrarse hoy', v_empresa.nombre;
  end if;

  perform set_config('vidriosystem.borrando_empresa', 'on', true);

  select coalesce(array_agg(id), '{}') into v_usuarios
  from public.usuarios
  where empresa_id = p_empresa_id
    and id not in (select user_id from public.plataforma_admins);

  -- Queda en la auditoría (sin actor: lo hace el sistema) antes de perder el nombre.
  perform public.plataforma_auditar(
    'borrada', p_empresa_id,
    format(E'Vidrieria «%s» borrada por el trabajo nocturno.\nLo programo %s el %s: %s',
      v_empresa.nombre, coalesce(v_borrado.solicitado_email, '—'),
      to_char(v_borrado.borrar_el - interval '30 days', 'DD/MM/YYYY'), coalesce(v_borrado.nota, '')));

  -- Un superadmin que la estaba viendo vuelve a su panel.
  update public.plataforma_admins set empresa_vista = null where empresa_vista = p_empresa_id;

  -- Todas las tablas con empresa_id, menos la auditoría (su llave queda en null).
  -- El orden lo da la base: se reintenta la que choca con una llave foránea.
  select array_agg(c.table_name::text) into v_pendientes
  from information_schema.columns c
  join information_schema.tables t using (table_schema, table_name)
  where c.table_schema = 'public' and c.column_name = 'empresa_id'
    and t.table_type = 'BASE TABLE'
    and c.table_name not in ('plataforma_auditoria', 'plataforma_admins', 'empresa_borrados');

  while coalesce(array_length(v_pendientes, 1), 0) > 0 loop
    v_vuelta := v_vuelta + 1;
    if v_vuelta > 50 then
      raise exception 'No se pudo borrar la vidrieria: quedan registros enlazados en %', v_pendientes;
    end if;
    v_quedan := '{}';
    foreach v_tabla in array v_pendientes loop
      begin
        execute format('delete from public.%I where empresa_id = $1', v_tabla) using p_empresa_id;
      exception when foreign_key_violation then
        v_quedan := v_quedan || v_tabla;
      end;
    end loop;
    v_pendientes := v_quedan;
  end loop;

  delete from public.verificacion_password where user_id = any (v_usuarios);
  delete from auth.users where id = any (v_usuarios);

  -- El logo. Si el almacenamiento no deja borrar desde SQL, el archivo queda huérfano.
  begin
    delete from storage.objects
    where bucket_id = 'empresa' and (storage.foldername(name))[1] = p_empresa_id::text;
  exception when others then
    null;
  end;

  delete from public.empresas where id = p_empresa_id;
end;
$$;

create or replace function public.plataforma_ejecutar_borrados()
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n int := 0;
begin
  for v_id in
    select empresa_id from public.empresa_borrados where borrar_el is not null and borrar_el <= now()
  loop
    perform public.plataforma_borrar_empresa(v_id);
    v_n := v_n + 1;
  end loop;
  -- Los que solo se empezaron y nunca se confirmaron.
  delete from public.empresa_borrados where borrar_el is null and preparado_at < now() - interval '1 day';
  return v_n;
end;
$$;

-- ── 10. Permisos ────────────────────────────────────────────────────────────

revoke execute on function public.plataforma_preparar_borrado(uuid) from public, anon;
revoke execute on function public.plataforma_programar_borrado(uuid, text, text, text) from public, anon;
revoke execute on function public.plataforma_cancelar_borrado(uuid, text) from public, anon;
revoke execute on function public.plataforma_estado_borrado(uuid) from public, anon;
grant execute on function public.plataforma_preparar_borrado(uuid) to authenticated;
grant execute on function public.plataforma_programar_borrado(uuid, text, text, text) to authenticated;
grant execute on function public.plataforma_cancelar_borrado(uuid, text) to authenticated;
grant execute on function public.plataforma_estado_borrado(uuid) to authenticated;

-- Borrar de verdad: nadie desde la app, solo el trabajo nocturno (postgres).
revoke execute on function public.plataforma_borrar_empresa(uuid) from public, anon, authenticated;
revoke execute on function public.plataforma_ejecutar_borrados() from public, anon, authenticated;

-- ── 11. Trabajo nocturno ────────────────────────────────────────────────────
-- 3:00 a. m. de Colombia (08:00 UTC).

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

select cron.schedule('borrar-vidrierias-vencidas', '0 8 * * *', $$select public.plataforma_ejecutar_borrados()$$);
