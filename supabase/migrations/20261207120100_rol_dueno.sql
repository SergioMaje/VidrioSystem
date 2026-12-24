-- Rol «Dueño» de la vidriería.
--
-- El dueño puede todo lo del administrador y además es el único que maneja las cuentas
-- de administración: crear, cambiar de rol, desactivar, restablecer o borrar a un admin
-- u otro dueño. Antes cualquier admin podía restablecerle la contraseña a otro admin (y
-- recibir la temporal), así que el dueño no tenía cómo protegerse.
--
--   1. get_user_rol() devuelve 'admin' para el dueño: es el rol efectivo para permisos,
--      y así todas las reglas que piden 'admin' le valen sin reescribirlas.
--   2. es_dueno(): para lo exclusivo del dueño.
--   3. Disparador en usuarios: por la API, solo el dueño cambia rol, estado o empresa de
--      una cuenta de administración, o pone a alguien como admin/dueño.
--
-- La Edge Function usuarios-empresa aplica las mismas reglas (usa la service_role, que
-- no pasa por este disparador).

-- ── 1. Rol efectivo ─────────────────────────────────────────────────────────

-- Parte de 20261204130000_plataforma_sesion_unica.sql; solo cambia la rama de la cuenta
-- propia. La app lee usuarios.rol directo, así que ella sí ve 'dueno'.
create or replace function public.get_user_rol()
returns public.rol_usuario
language sql stable security definer
set search_path = public
as $$
  select case
    when pa.empresa_vista is not null then
      case
        when current_setting('transaction_read_only') = 'on' and coalesce(auth.jwt()->>'aal', '') = 'aal2'
             and pa.sesion_activa = public.plataforma_sesion_actual()
        then 'admin'::public.rol_usuario
      end
    else (
      select case when u.rol::text = 'dueno' then 'admin'::public.rol_usuario else u.rol end
      from public.usuarios u where u.id = auth.uid()
    )
  end
  from (select 1) uno
  left join public.plataforma_admins pa on pa.user_id = auth.uid();
$$;

comment on function public.get_user_rol() is
  'Rol efectivo para permisos: el dueño cuenta como admin. Para lo exclusivo del dueño, es_dueno().';

-- ── 2. ¿Es el dueño? ────────────────────────────────────────────────────────

create or replace function public.es_dueno()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.usuarios u
    join public.empresas e on e.id = u.empresa_id
    where u.id = auth.uid()
      and u.rol::text = 'dueno'
      and u.activo
      and u.eliminado_at is null
      and e.activa
  );
$$;

revoke execute on function public.es_dueno() from public, anon;
grant execute on function public.es_dueno() to authenticated;

-- ── 3. Cuentas de administración protegidas ─────────────────────────────────

create or replace function public.proteger_cuentas_administracion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_toca_admin boolean;
begin
  -- Sin sesión (Edge Function con service_role, scripts, SQL Editor, seed) o el panel de
  -- la plataforma (borrar una vidriería): ellos validan por su cuenta.
  if auth.uid() is null or public.es_admin_plataforma() then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' then
    -- Lo que no es acceso (cambiar la contraseña, el nombre…) no se restringe aquí.
    if new.rol is not distinct from old.rol
       and new.activo is not distinct from old.activo
       and new.empresa_id is not distinct from old.empresa_id
       and new.eliminado_at is not distinct from old.eliminado_at then
      return new;
    end if;
    v_toca_admin := old.rol::text in ('admin', 'dueno') or new.rol::text in ('admin', 'dueno');
  else
    v_toca_admin := old.rol::text in ('admin', 'dueno');
  end if;

  if v_toca_admin and not public.es_dueno() then
    raise exception 'Solo el dueño puede cambiar las cuentas de administración'
      using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function public.proteger_cuentas_administracion() from public, anon, authenticated;

drop trigger if exists proteger_cuentas_administracion on public.usuarios;
create trigger proteger_cuentas_administracion
  before update or delete on public.usuarios
  for each row execute function public.proteger_cuentas_administracion();
