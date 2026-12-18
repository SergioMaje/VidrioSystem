-- Recordatorio de fin de jornada en la planilla de asistencia.
--
-- La app avisa al admin desde X minutos antes de la salida del horario general
-- de la empresa para que anote las salidas y las horas extra del día, y desde
-- el día siguiente le muestra los días que quedaron incompletos (alguien se
-- quedó haciendo extras y su salida no se anotó, trabajadores sin anotar,
-- horas extra sin pasar a la libreta). El aviso vive en la app; aquí solo
-- están el ajuste y la consulta de lo pendiente.

-- ── 1. Ajuste ───────────────────────────────────────────────────────────────

alter table public.configuracion_empresa
  add column if not exists minutos_recordatorio_asistencia smallint not null default 30;

alter table public.configuracion_empresa
  drop constraint if exists configuracion_empresa_minutos_recordatorio_valido,
  add constraint configuracion_empresa_minutos_recordatorio_valido
    check (minutos_recordatorio_asistencia in (15, 30, 45, 60));

comment on column public.configuracion_empresa.minutos_recordatorio_asistencia is
  'Minutos antes de la salida del horario general en que la app recuerda anotar la asistencia del día.';

-- ── 2. Lo pendiente ─────────────────────────────────────────────────────────

-- Días con algo por completar, desde hace 15 días (o desde la primera
-- asistencia anotada, si es más reciente: al estrenar la planilla no aparecen
-- semanas viejas) hasta hoy. Hoy se incluye; la app decide cuándo mostrarlo.
--   sin_anotar:       trabajadores activos sin anotar en un día laboral de la
--                     empresa (y con turno ese día, si tienen horario propio).
--   sin_salida:       «asistió» con llegada y sin salida.
--   extras_por_pasar: horas extra que aún no están en la libreta, en
--                     quincenas sin liquidar (en una liquidada ya no entran).
create or replace function public.asistencia_pendiente()
returns table (fecha date, sin_anotar integer, sin_salida integer, extras_por_pasar numeric)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_empresa uuid := public.current_empresa_id();
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_desde date;
begin
  perform public.exigir_admin_trabajadores();

  select min(a.fecha) into v_desde from public.asistencias a where a.empresa_id = v_empresa;
  if v_desde is null then
    return;
  end if;
  v_desde := greatest(v_desde, v_hoy - 15);

  return query
  with dias as (
    select d::date as dia
    from generate_series(v_desde, v_hoy, interval '1 day') d
  ),
  laborales as (
    select dias.dia
    from dias
    where exists (
      select 1 from public.horarios_trabajo h
      where h.empresa_id = v_empresa and h.empleado_id is null
        and h.dia_semana = extract(isodow from dias.dia)
    )
    and not exists (
      select 1 from public.dias_festivos f where f.empresa_id = v_empresa and f.fecha = dias.dia
    )
  ),
  conteo as (
    select
      dias.dia,
      (
        select count(*)::int
        from laborales l
        join public.empleados e on e.empresa_id = v_empresa and e.activo
        where l.dia = dias.dia
          and (e.created_at at time zone 'America/Bogota')::date <= dias.dia
          and (select t.entrada from public.turno_de(e.id, dias.dia) t) is not null
          and not exists (
            select 1 from public.asistencias a where a.empleado_id = e.id and a.fecha = dias.dia
          )
      ) as sin_anotar,
      (
        select count(*)::int
        from public.asistencias a
        where a.empresa_id = v_empresa and a.fecha = dias.dia
          and a.estado = 'asistio' and a.llegada is not null and a.salida is null
      ) as sin_salida,
      (
        select coalesce(sum(a.horas_extra), 0)
        from public.asistencias a
        where a.empresa_id = v_empresa and a.fecha = dias.dia
          and a.horas_extra > 0
          and not public.asistencia_pasada(a.movimiento_id)
          and not public.quincena_liquidada(a.empleado_id, public.quincena_de(a.fecha))
      ) as extras_por_pasar
    from dias
  )
  select c.dia, c.sin_anotar, c.sin_salida, c.extras_por_pasar
  from conteo c
  where c.sin_anotar > 0 or c.sin_salida > 0 or c.extras_por_pasar > 0
  order by c.dia;
end;
$$;

revoke execute on function public.asistencia_pendiente() from public, anon;
grant execute on function public.asistencia_pendiente() to authenticated;
