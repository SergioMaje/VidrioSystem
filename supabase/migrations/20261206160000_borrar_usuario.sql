-- El admin de una vidriería puede borrar un usuario, confirmando con un código
-- que le llega al correo.
--
-- El código es el mismo de «cambiar contraseña» (supabase.auth.reauthenticate(),
-- 20261203180000): la Edge Function usuarios-empresa lo comprueba con
-- consumir_codigo_correo, que además lo gasta para que no sirva dos veces.
--
-- Borrar depende de lo que el usuario haya hecho:
--   · sin registros (nunca cotizó, vendió ni movió caja): se borra la cuenta entera.
--   · con registros: se conserva la fila para el historial («lo hizo Ana»), pero se
--     marca eliminado_at, queda inactivo, sale de la lista y su correo se libera
--     (pasa a una dirección inventada) para poder crearle otra cuenta.

alter table public.usuarios add column if not exists eliminado_at timestamptz;

comment on column public.usuarios.eliminado_at is
  'Borrado por el admin con registros a su nombre: se conserva por el historial, no aparece en la lista ni puede entrar.';

-- ── 1. Código del correo, de un solo uso ────────────────────────────────────

create or replace function public.consumir_codigo_correo(p_codigo text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_resultado text := public.verificar_codigo_password(p_codigo);
begin
  if v_resultado = 'ok' then
    update auth.users
    set reauthentication_token = '', reauthentication_sent_at = null
    where id = auth.uid();
  end if;
  return v_resultado;
end;
$$;

revoke all on function public.consumir_codigo_correo(text) from public, anon;
grant execute on function public.consumir_codigo_correo(text) to authenticated;

-- ── 2. ¿Tiene registros a su nombre? ────────────────────────────────────────
-- Mira todas las llaves foráneas que apuntan a usuarios, así una tabla nueva no
-- se escapa.

create or replace function public.usuario_tiene_historial(p_usuario_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ref record;
  v_hay boolean;
begin
  for v_ref in
    -- Muchas llaves son compuestas (empresa_id, usuario): se toma la columna que
    -- apunta a usuarios.id, no la primera.
    select distinct c.conrelid::regclass as tabla, a.attname as columna
    from pg_constraint c
    cross join lateral unnest(c.conkey, c.confkey) as k(local, remota)
    join pg_attribute ar on ar.attrelid = c.confrelid and ar.attnum = k.remota and ar.attname = 'id'
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.local
    where c.contype = 'f' and c.confrelid = 'public.usuarios'::regclass
  loop
    execute format('select exists (select 1 from %s where %I = $1)', v_ref.tabla, v_ref.columna)
      into v_hay using p_usuario_id;
    if v_hay then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

-- ── 3. Borrar conservando el historial ──────────────────────────────────────

create or replace function public.marcar_usuario_eliminado(p_usuario_id uuid, p_email_libre text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.usuarios
  set eliminado_at = now(), activo = false, email = p_email_libre
  where id = p_usuario_id and eliminado_at is null;
end;
$$;

-- Solo la Edge Function (service_role).
revoke all on function public.usuario_tiene_historial(uuid) from public, anon, authenticated;
revoke all on function public.marcar_usuario_eliminado(uuid, text) from public, anon, authenticated;
grant execute on function public.usuario_tiene_historial(uuid) to service_role;
grant execute on function public.marcar_usuario_eliminado(uuid, text) to service_role;
