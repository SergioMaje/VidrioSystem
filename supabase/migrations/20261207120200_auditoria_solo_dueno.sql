-- La auditoría de la vidriería pasa a ser solo del dueño.
--
-- Es la herramienta con la que el dueño vigila a todos, también a los administradores, así
-- que ellos ya no la leen. El superadmin la sigue viendo en «ver como». Lo que se registra
-- no cambia: mientras una vidriería no tenga dueño la auditoría se sigue llenando y aparece
-- completa cuando se le asigne.
--
-- Igual a 20261206180000_auditoria_vidrieria.sql salvo la condición de acceso.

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
  -- El dueño, o el superadmin mientras «ve como» esa vidriería (ahí get_user_rol() es
  -- 'admin' solo si la sesión de solo lectura es válida).
  if v_empresa is null
     or not (public.es_dueno()
             or (public.es_admin_plataforma() and public.get_user_rol() = 'admin'::public.rol_usuario)) then
    raise exception 'Solo el dueño ve la auditoría' using errcode = '42501';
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
