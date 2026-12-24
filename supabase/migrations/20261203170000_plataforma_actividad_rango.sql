-- Actividad por rango de fechas y agrupada por día, semana o mes: el selector de periodo
-- del panel (7/28/90/365 días, este mes, mes anterior, años, desde siempre, personalizado).
-- p_desde null = desde la primera cotización (de esa vidriería o de todas).

create or replace function public.plataforma_actividad_rango(
  p_desde date,
  p_hasta date,
  p_empresa_id uuid default null,
  p_grupo text default 'dia'
)
returns table (periodo date, cotizaciones bigint, vendidas bigint, valor_vendido numeric)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_hasta date := least(coalesce(p_hasta, v_hoy), v_hoy);
  v_desde date := p_desde;
  v_paso interval;
begin
  perform public.plataforma_requiere_aal2();

  if p_grupo not in ('dia', 'semana', 'mes') then
    raise exception 'Agrupación no válida: %', p_grupo;
  end if;

  if v_desde is null then
    select coalesce(min((c.created_at at time zone 'America/Bogota')::date), v_hoy) into v_desde
    from public.cotizaciones c
    where p_empresa_id is null or c.empresa_id = p_empresa_id;
  end if;

  if v_desde > v_hasta then
    raise exception 'El rango de fechas está al revés';
  end if;
  if p_grupo = 'dia' and v_hasta - v_desde > 400 then
    raise exception 'Para más de 400 días agrupa por semana o mes';
  end if;

  v_paso := case p_grupo when 'dia' then interval '1 day' when 'semana' then interval '7 days' else interval '1 month' end;

  return query
  with periodos as (
    select g::date as periodo
    from generate_series(
      case p_grupo when 'dia' then v_desde::timestamp else date_trunc(case p_grupo when 'semana' then 'week' else 'month' end, v_desde::timestamp) end,
      v_hasta::timestamp, v_paso) g
  ),
  creadas as (
    select (c.created_at at time zone 'America/Bogota')::date as dia
    from public.cotizaciones c
    where (c.created_at at time zone 'America/Bogota')::date between v_desde and v_hasta
      and (p_empresa_id is null or c.empresa_id = p_empresa_id)
  ),
  vendidas as (
    select (coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date as dia, c.total
    from public.cotizaciones c
    where c.estado = 'vendida'
      and (coalesce(c.fecha_aprobacion, c.updated_at) at time zone 'America/Bogota')::date between v_desde and v_hasta
      and (p_empresa_id is null or c.empresa_id = p_empresa_id)
  ),
  agrupar as (
    select case p_grupo when 'dia' then dia when 'semana' then date_trunc('week', dia)::date else date_trunc('month', dia)::date end as periodo,
           1 as creada, 0 as vendida, 0::numeric as valor
    from creadas
    union all
    select case p_grupo when 'dia' then dia when 'semana' then date_trunc('week', dia)::date else date_trunc('month', dia)::date end,
           0, 1, total
    from vendidas
  )
  select p.periodo,
         coalesce(sum(a.creada), 0)::bigint,
         coalesce(sum(a.vendida), 0)::bigint,
         coalesce(sum(a.valor), 0)
  from periodos p
  left join agrupar a on a.periodo = p.periodo
  group by p.periodo
  order by p.periodo;
end;
$$;
revoke execute on function public.plataforma_actividad_rango(date, date, uuid, text) from public, anon;
grant execute on function public.plataforma_actividad_rango(date, date, uuid, text) to authenticated;
