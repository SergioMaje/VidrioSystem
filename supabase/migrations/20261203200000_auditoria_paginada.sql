-- Auditoría paginada en el servidor: la tabla crece sin fin, así que la página ya no trae
-- los últimos N registros para filtrarlos en el navegador (lo viejo quedaba fuera de la
-- búsqueda). Filtra por periodo, persona, acción y texto, y pagina con cursor
-- (created_at, id) para que pedir «más antiguos» sea igual de rápido en la página 1 y en la 100.

create index if not exists idx_plataforma_auditoria_fecha_id on public.plataforma_auditoria(created_at desc, id desc);

create or replace function public.plataforma_auditoria_buscar(
  p_desde timestamptz default null,
  p_actor text default null,
  p_accion text default null,
  p_texto text default null,
  p_antes_fecha timestamptz default null,
  p_antes_id bigint default null,
  p_limite integer default 50
)
returns table (
  id bigint, actor_email text, accion text, empresa_id uuid, empresa_nombre text,
  detalle text, ip text, created_at timestamptz, total bigint
)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_texto text := nullif(trim(p_texto), '');
begin
  perform public.plataforma_requiere_aal2();
  return query
  with filtradas as (
    select a.id, a.actor_email, a.accion, a.empresa_id, e.nombre as empresa_nombre, a.detalle, a.ip, a.created_at
    from public.plataforma_auditoria a
    left join public.empresas e on e.id = a.empresa_id
    where (p_desde is null or a.created_at >= p_desde)
      and (p_actor is null or a.actor_email = p_actor)
      and (p_accion is null or a.accion = p_accion)
      and (v_texto is null
           or e.nombre ilike '%' || v_texto || '%'
           or a.detalle ilike '%' || v_texto || '%')
  )
  select f.id, f.actor_email, f.accion, f.empresa_id, f.empresa_nombre, f.detalle, f.ip, f.created_at,
         (select count(*) from filtradas)::bigint
  from filtradas f
  where p_antes_fecha is null or (f.created_at, f.id) < (p_antes_fecha, p_antes_id)
  order by f.created_at desc, f.id desc
  limit least(greatest(coalesce(p_limite, 50), 1), 5000);
end;
$$;

-- Personas que aparecen en la auditoría, para el filtro «Quién».
create or replace function public.plataforma_auditoria_personas()
returns table (actor_email text)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
  select distinct a.actor_email from public.plataforma_auditoria a
  where a.actor_email is not null order by 1;
end;
$$;

revoke execute on function public.plataforma_auditoria_buscar(timestamptz, text, text, text, timestamptz, bigint, integer) from public, anon;
grant execute on function public.plataforma_auditoria_buscar(timestamptz, text, text, text, timestamptz, bigint, integer) to authenticated;
revoke execute on function public.plataforma_auditoria_personas() from public, anon;
grant execute on function public.plataforma_auditoria_personas() to authenticated;
