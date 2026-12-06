-- Las vidrierías con borrado programado y su fecha, para el filtro «Por borrar» del
-- listado (una consulta para todas en vez de una por fila).

create or replace function public.plataforma_borrados_programados()
returns table (empresa_id uuid, borrar_el timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  perform public.plataforma_requiere_aal2();
  return query
    select b.empresa_id, b.borrar_el from public.empresa_borrados b where b.borrar_el is not null;
end;
$$;

revoke execute on function public.plataforma_borrados_programados() from public, anon;
grant execute on function public.plataforma_borrados_programados() to authenticated;
