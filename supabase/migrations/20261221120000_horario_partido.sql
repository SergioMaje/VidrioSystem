-- Horario partido: hasta dos jornadas por día (por ejemplo 7:00–12:00 y
-- 13:00–17:00), en el horario de la empresa, en el propio de cada trabajador y
-- en la planilla, que anota la llegada y la salida de cada jornada.
--
-- Reglas:
--   · Llegada tarde: se mide en cada jornada contra su entrada y se suma.
--   · Horas extra en día laboral: lo trabajado después de la salida final del
--     turno (la de la segunda jornada, si la hay). El rato entre jornadas
--     nunca cuenta.
--   · En día no laboral todo es extra; el almuerzo (el rato entre la salida de
--     la primera jornada y la llegada de la segunda) cuenta solo si la empresa
--     lo decide (configuracion_empresa.almuerzo_pagado_no_laboral). Se copia en
--     la asistencia al calcularla.
--   · Mientras una jornada anotada no tenga salida, no se calculan extras.

-- ── 1. Columnas ─────────────────────────────────────────────────────────────

alter table public.horarios_trabajo
  add column if not exists entrada_2 time,
  add column if not exists salida_2 time;

alter table public.horarios_trabajo
  drop constraint if exists horarios_trabajo_segunda_completa,
  add constraint horarios_trabajo_segunda_completa check ((entrada_2 is null) = (salida_2 is null)),
  drop constraint if exists horarios_trabajo_segunda_valida,
  add constraint horarios_trabajo_segunda_valida check (entrada_2 is null or (entrada_2 >= salida and salida_2 > entrada_2));

comment on column public.horarios_trabajo.entrada_2 is
  'Segunda jornada del día (opcional), después de la salida de la primera.';

alter table public.asistencias
  add column if not exists llegada_2 time,
  add column if not exists salida_2 time,
  add column if not exists turno_entrada_2 time,
  add column if not exists turno_salida_2 time,
  add column if not exists almuerzo_pagado boolean not null default false;

alter table public.asistencias
  drop constraint if exists asistencias_horas_segun_estado,
  add constraint asistencias_horas_segun_estado check (
    estado in ('asistio', 'permiso')
    or (llegada is null and salida is null and llegada_2 is null and salida_2 is null)
  ),
  drop constraint if exists asistencias_segunda_salida_con_llegada,
  add constraint asistencias_segunda_salida_con_llegada check (salida_2 is null or llegada_2 is not null),
  drop constraint if exists asistencias_segunda_despues_primera,
  add constraint asistencias_segunda_despues_primera check (llegada_2 is null or (salida is not null and llegada_2 >= salida)),
  drop constraint if exists asistencias_segunda_horas_validas,
  add constraint asistencias_segunda_horas_validas check (salida_2 is null or salida_2 > llegada_2),
  drop constraint if exists asistencias_turno_2_completo,
  add constraint asistencias_turno_2_completo check (
    (turno_entrada_2 is null) = (turno_salida_2 is null)
    and (turno_entrada_2 is null or turno_entrada is not null)
  );

comment on column public.asistencias.almuerzo_pagado is
  'Copia de configuracion_empresa.almuerzo_pagado_no_laboral al calcular: en día no laboral, si el rato entre jornadas cuenta como extra.';

alter table public.configuracion_empresa
  add column if not exists almuerzo_pagado_no_laboral boolean not null default false;

comment on column public.configuracion_empresa.almuerzo_pagado_no_laboral is
  'En días no laborales (todo es extra), si el rato entre la primera y la segunda jornada también se paga.';

-- ── 2. Turno del día ────────────────────────────────────────────────────────

drop function if exists public.turno_de(uuid, date);
create function public.turno_de(
  p_empleado_id uuid,
  p_fecha date,
  out entrada time,
  out salida time,
  out entrada_2 time,
  out salida_2 time
)
language plpgsql stable
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados;
begin
  select * into v_empleado from public.empleados where id = p_empleado_id;
  if not found then
    return;
  end if;

  if exists (select 1 from public.dias_festivos where empresa_id = v_empleado.empresa_id and fecha = p_fecha) then
    return;
  end if;

  select h.entrada, h.salida, h.entrada_2, h.salida_2 into entrada, salida, entrada_2, salida_2
  from public.horarios_trabajo h
  where h.empresa_id = v_empleado.empresa_id
    and h.dia_semana = extract(isodow from p_fecha)
    and (case when v_empleado.horario_propio then h.empleado_id = v_empleado.id else h.empleado_id is null end);
end;
$$;

revoke execute on function public.turno_de(uuid, date) from public, anon, authenticated;

-- ── 3. Cálculo ──────────────────────────────────────────────────────────────

-- Minutos de [a, b] que caen desde p_desde en adelante.
create or replace function public.minutos_desde(p_a time, p_b time, p_desde time)
returns integer
language sql immutable
as $$
  select case
    when p_a is null or p_b is null then 0
    else greatest(0, floor(extract(epoch from (p_b - greatest(p_a, p_desde))) / 60))::int
  end;
$$;

drop function if exists public.calcular_asistencia(public.estado_asistencia, time, time, time, time);
-- Espejo de calcularAsistencia en src/lib/asistencia.ts.
create function public.calcular_asistencia(
  p_estado public.estado_asistencia,
  p_llegada time,
  p_salida time,
  p_turno_entrada time,
  p_turno_salida time,
  p_llegada_2 time default null,
  p_salida_2 time default null,
  p_turno_entrada_2 time default null,
  p_turno_salida_2 time default null,
  p_almuerzo_pagado boolean default false,
  out minutos_tarde integer,
  out horas_extra numeric
)
language plpgsql immutable
as $$
declare
  v_minutos integer;
  v_fin_turno time := coalesce(p_turno_salida_2, p_turno_salida);
begin
  minutos_tarde := 0;
  horas_extra := 0;

  if p_estado is distinct from 'asistio' then
    return;
  end if;

  if p_turno_entrada is not null and p_llegada is not null and p_llegada > p_turno_entrada then
    minutos_tarde := floor(extract(epoch from (p_llegada - p_turno_entrada)) / 60);
  end if;
  if p_turno_entrada_2 is not null and p_llegada_2 is not null and p_llegada_2 > p_turno_entrada_2 then
    minutos_tarde := minutos_tarde + floor(extract(epoch from (p_llegada_2 - p_turno_entrada_2)) / 60);
  end if;

  -- Jornada sin cerrar: aún no hay extras.
  if p_salida is null or (p_llegada_2 is not null and p_salida_2 is null) or p_llegada is null then
    return;
  end if;

  if v_fin_turno is not null then
    v_minutos := public.minutos_desde(p_llegada, p_salida, v_fin_turno)
               + public.minutos_desde(p_llegada_2, p_salida_2, v_fin_turno);
  elsif p_llegada_2 is not null and p_almuerzo_pagado then
    v_minutos := floor(extract(epoch from (p_salida_2 - p_llegada)) / 60);
  else
    v_minutos := floor(extract(epoch from (p_salida - p_llegada)) / 60)
               + coalesce(floor(extract(epoch from (p_salida_2 - p_llegada_2)) / 60), 0);
  end if;

  horas_extra := floor(v_minutos / 30) * 0.5;
end;
$$;

create or replace function public.recalcular_asistencia(p_asistencia_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.asistencias;
  v_turno record;
  v_calc record;
  v_almuerzo boolean;
begin
  select * into v from public.asistencias where id = p_asistencia_id;
  if not found or public.asistencia_pasada(v.movimiento_id) then
    return;
  end if;

  select * into v_turno from public.turno_de(v.empleado_id, v.fecha);
  select coalesce(c.almuerzo_pagado_no_laboral, false) into v_almuerzo
  from public.configuracion_empresa c where c.empresa_id = v.empresa_id;
  v_almuerzo := coalesce(v_almuerzo, false);

  select * into v_calc from public.calcular_asistencia(
    v.estado, v.llegada, v.salida, v_turno.entrada, v_turno.salida,
    v.llegada_2, v.salida_2, v_turno.entrada_2, v_turno.salida_2, v_almuerzo
  );

  update public.asistencias
  set turno_entrada = v_turno.entrada, turno_salida = v_turno.salida,
      turno_entrada_2 = v_turno.entrada_2, turno_salida_2 = v_turno.salida_2,
      almuerzo_pagado = v_almuerzo,
      minutos_tarde = v_calc.minutos_tarde, horas_extra = v_calc.horas_extra
  where id = p_asistencia_id;
end;
$$;

revoke execute on function public.recalcular_asistencia(uuid) from public, anon, authenticated;

-- ── 4. Guardar el horario ───────────────────────────────────────────────────

-- p_dias: [{"dia":1,"entrada":"07:00","salida":"12:00","entrada_2":"13:00","salida_2":"17:00"}, …];
-- entrada_2/salida_2 son opcionales.
create or replace function public.guardar_horario(p_empleado_id uuid, p_dias jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empresa uuid := public.current_empresa_id();
  v_dia jsonb;
  v_entrada time;
  v_salida time;
  v_entrada_2 time;
  v_salida_2 time;
begin
  if p_empleado_id is null then
    perform public.exigir_admin_trabajadores();
  else
    perform public.empleado_para_operar(p_empleado_id);
  end if;

  if p_dias is not null and jsonb_typeof(p_dias) <> 'array' then
    raise exception 'El horario no es válido';
  end if;

  if p_empleado_id is null then
    delete from public.horarios_trabajo where empresa_id = v_empresa and empleado_id is null;
  else
    delete from public.horarios_trabajo where empleado_id = p_empleado_id;
    update public.empleados set horario_propio = (p_dias is not null) where id = p_empleado_id;
  end if;

  if p_dias is null then
    return;
  end if;

  for v_dia in select * from jsonb_array_elements(p_dias) loop
    v_entrada := (v_dia->>'entrada')::time;
    v_salida := (v_dia->>'salida')::time;
    v_entrada_2 := nullif(v_dia->>'entrada_2', '')::time;
    v_salida_2 := nullif(v_dia->>'salida_2', '')::time;

    if v_salida <= v_entrada then
      raise exception 'La hora de salida debe ser después de la de entrada';
    end if;
    if (v_entrada_2 is null) <> (v_salida_2 is null) then
      raise exception 'Completa la entrada y la salida de la segunda jornada';
    end if;
    if v_entrada_2 is not null and v_entrada_2 < v_salida then
      raise exception 'La segunda jornada debe empezar después de la salida de la primera';
    end if;
    if v_salida_2 is not null and v_salida_2 <= v_entrada_2 then
      raise exception 'La salida de la segunda jornada debe ser después de su entrada';
    end if;

    insert into public.horarios_trabajo (empresa_id, empleado_id, dia_semana, entrada, salida, entrada_2, salida_2)
    values (v_empresa, p_empleado_id, (v_dia->>'dia')::smallint, v_entrada, v_salida, v_entrada_2, v_salida_2);
  end loop;
end;
$$;

-- ── 5. Planilla ─────────────────────────────────────────────────────────────

drop function if exists public.guardar_asistencia(uuid, date, public.estado_asistencia, time, time, text);
create function public.guardar_asistencia(
  p_empleado_id uuid,
  p_fecha date,
  p_estado public.estado_asistencia,
  p_llegada time default null,
  p_salida time default null,
  p_observaciones text default null,
  p_llegada_2 time default null,
  p_salida_2 time default null
) returns public.asistencias
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_actual public.asistencias;
  v_obs text := nullif(btrim(p_observaciones), '');
  v_con_horas boolean := p_estado in ('asistio', 'permiso');
  v_llegada time := case when v_con_horas then p_llegada end;
  v_salida time := case when v_con_horas then p_salida end;
  v_llegada_2 time := case when v_con_horas then p_llegada_2 end;
  v_salida_2 time := case when v_con_horas then p_salida_2 end;
  v_resultado public.asistencias;
begin
  if p_fecha is null then
    raise exception 'Indica el día';
  end if;

  if p_fecha > (now() at time zone 'America/Bogota')::date and p_estado = 'asistio' then
    raise exception 'No se puede anotar la asistencia de un día que aún no llega';
  end if;

  if v_salida is not null and v_llegada is null then
    raise exception 'Anota primero la hora de llegada';
  end if;

  if v_salida is not null and v_salida <= v_llegada then
    raise exception 'La hora de salida debe ser después de la de llegada';
  end if;

  if v_llegada_2 is not null and v_salida is null then
    raise exception 'Anota primero la salida de la primera jornada';
  end if;

  if v_llegada_2 is not null and v_llegada_2 < v_salida then
    raise exception 'El regreso debe ser después de la salida de la primera jornada';
  end if;

  if v_salida_2 is not null and v_llegada_2 is null then
    raise exception 'Anota primero la llegada de la segunda jornada';
  end if;

  if v_salida_2 is not null and v_salida_2 <= v_llegada_2 then
    raise exception 'La salida de la segunda jornada debe ser después de su llegada';
  end if;

  select * into v_actual from public.asistencias where empleado_id = v_empleado.id and fecha = p_fecha;

  if found and public.asistencia_pasada(v_actual.movimiento_id) then
    if p_estado is distinct from v_actual.estado
       or v_llegada is distinct from v_actual.llegada
       or v_salida is distinct from v_actual.salida
       or v_llegada_2 is distinct from v_actual.llegada_2
       or v_salida_2 is distinct from v_actual.salida_2 then
      raise exception 'Las horas extra de este día ya están en la libreta; anula ese movimiento para cambiar las horas';
    end if;
    update public.asistencias
    set observaciones = v_obs, updated_at = now()
    where id = v_actual.id
    returning * into v_resultado;
    return v_resultado;
  end if;

  if p_estado is null then
    delete from public.asistencias where id = v_actual.id;
    return null;
  end if;

  insert into public.asistencias
    (empresa_id, empleado_id, fecha, estado, llegada, salida, llegada_2, salida_2, observaciones, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, p_fecha, p_estado, v_llegada, v_salida, v_llegada_2, v_salida_2, v_obs, auth.uid())
  on conflict (empleado_id, fecha) do update
    set estado = excluded.estado, llegada = excluded.llegada, salida = excluded.salida,
        llegada_2 = excluded.llegada_2, salida_2 = excluded.salida_2,
        observaciones = excluded.observaciones, usuario_id = excluded.usuario_id,
        movimiento_id = null, updated_at = now()
  returning * into v_resultado;

  perform public.recalcular_asistencia(v_resultado.id);

  select * into v_resultado from public.asistencias where id = v_resultado.id;
  return v_resultado;
end;
$$;

revoke execute on function public.guardar_asistencia(uuid, date, public.estado_asistencia, time, time, text, time, time) from public, anon;
grant execute on function public.guardar_asistencia(uuid, date, public.estado_asistencia, time, time, text, time, time) to authenticated;

-- «Horas extra 12 dic (5:00 p. m.–7:30 p. m.)»: desde el fin del turno (o la
-- primera llegada, en día no laboral) hasta la última salida.
create or replace function public.concepto_horas_extra(p public.asistencias)
returns text
language sql immutable
as $$
  select 'Horas extra '
    || extract(day from p.fecha)::int || ' '
    || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from p.fecha)::int]
    || case when coalesce(p.salida_2, p.salida) is null then ''
            else ' (' || public.hora_12(coalesce(p.turno_salida_2, p.turno_salida, p.llegada))
                 || '–' || public.hora_12(coalesce(p.salida_2, p.salida)) || ')' end;
$$;

-- ── 6. Lo pendiente: también la segunda jornada sin salida ──────────────────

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
          and a.estado = 'asistio'
          and ((a.llegada is not null and a.salida is null) or (a.llegada_2 is not null and a.salida_2 is null))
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
