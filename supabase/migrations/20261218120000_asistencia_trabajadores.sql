-- Asistencia de los trabajadores: planilla diaria con la llegada, la salida,
-- el estado del día y observaciones.
--
-- Contra el horario estipulado se calcula:
--   · la llegada tarde (solo se registra, no se descuenta, sin tolerancia);
--   · las horas extra: lo trabajado después de la hora de salida, en bloques
--     completos de media hora. En un día no laboral (domingo, festivo o un día
--     que el horario no incluye) todo lo trabajado es extra. Llegar antes no suma.
--
-- Las horas extra quedan pendientes hasta que el admin las pasa a la libreta:
-- un movimiento 'hora_extra' por día (registrar_hora_extra). Si ese movimiento
-- se anula en la libreta, el día vuelve a quedar pendiente.
--
-- El horario es de la empresa (empleado_id null) y cada trabajador puede tener
-- uno propio (empleados.horario_propio). Un día sin fila no es laboral.
--
-- Todo es solo del admin (y del dueño, que get_user_rol mapea a admin).

-- ── 1. Horario ──────────────────────────────────────────────────────────────

alter table public.empleados
  add column if not exists horario_propio boolean not null default false;

comment on column public.empleados.horario_propio is
  'false = usa el horario de la empresa; true = usa sus propias filas en horarios_trabajo.';

create table if not exists public.horarios_trabajo (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default public.current_empresa_id() references public.empresas(id),
  -- Null = horario general de la empresa.
  empleado_id uuid,
  -- ISO: 1 = lunes … 7 = domingo.
  dia_semana  smallint not null,
  entrada     time not null,
  salida      time not null,
  constraint horarios_trabajo_empleado_fkey
    foreign key (empresa_id, empleado_id) references public.empleados (empresa_id, id) on delete cascade,
  constraint horarios_trabajo_dia_valido check (dia_semana between 1 and 7),
  constraint horarios_trabajo_horas_validas check (salida > entrada)
);

comment on table public.horarios_trabajo is
  'Turno por día de la semana: de la empresa (empleado_id null) o propio de un trabajador. Sin fila = día no laboral.';

create unique index if not exists horarios_trabajo_empresa_dia
  on public.horarios_trabajo (empresa_id, dia_semana) where empleado_id is null;
create unique index if not exists horarios_trabajo_empleado_dia
  on public.horarios_trabajo (empleado_id, dia_semana) where empleado_id is not null;

create or replace trigger trg_00_forzar_empresa_id
  before insert or update or delete on public.horarios_trabajo
  for each row execute function public.forzar_empresa_id();

alter table public.horarios_trabajo enable row level security;
create policy admin_select_horarios_trabajo on public.horarios_trabajo
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
-- Se escribe por guardar_horario: la semana entera se cambia de una vez.
revoke insert, update, delete, truncate on public.horarios_trabajo from anon, authenticated;

create table if not exists public.dias_festivos (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.current_empresa_id() references public.empresas(id),
  fecha      date not null,
  created_at timestamptz not null default now(),
  constraint dias_festivos_unico unique (empresa_id, fecha)
);

comment on table public.dias_festivos is
  'Días que la vidriería marca como festivos: no son laborales para nadie.';

create or replace trigger trg_00_forzar_empresa_id
  before insert or update or delete on public.dias_festivos
  for each row execute function public.forzar_empresa_id();

alter table public.dias_festivos enable row level security;
create policy admin_select_dias_festivos on public.dias_festivos
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
revoke insert, update, delete, truncate on public.dias_festivos from anon, authenticated;

-- ── 2. Asistencias ──────────────────────────────────────────────────────────

do $$ begin
  create type public.estado_asistencia as enum
    ('asistio', 'falto', 'permiso', 'incapacidad', 'vacaciones');
exception when duplicate_object then null;
end $$;

create table if not exists public.asistencias (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.current_empresa_id() references public.empresas(id),
  empleado_id    uuid not null,
  fecha          date not null,
  estado         public.estado_asistencia not null,
  llegada        time,
  salida         time,
  -- Copia del turno al anotar: cambiar el horario después no altera lo anotado.
  -- Ambos null = día no laboral.
  turno_entrada  time,
  turno_salida   time,
  minutos_tarde  integer not null default 0,
  horas_extra    numeric(4,1) not null default 0,
  observaciones  text,
  -- Movimiento de la libreta con las horas extra de este día.
  movimiento_id  uuid references public.empleado_movimientos(id),
  usuario_id     uuid not null references public.usuarios(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint asistencias_empleado_fkey
    foreign key (empresa_id, empleado_id) references public.empleados (empresa_id, id),
  constraint asistencias_un_dia unique (empleado_id, fecha),
  constraint asistencias_horas_validas check (salida is null or llegada is null or salida > llegada),
  constraint asistencias_salida_con_llegada check (salida is null or llegada is not null),
  constraint asistencias_horas_segun_estado check (estado in ('asistio', 'permiso') or (llegada is null and salida is null)),
  constraint asistencias_turno_completo check ((turno_entrada is null) = (turno_salida is null)),
  constraint asistencias_calculos_validos check (minutos_tarde >= 0 and horas_extra >= 0),
  constraint asistencias_observaciones_largo check (coalesce(length(observaciones), 0) <= 300)
);

comment on table public.asistencias is
  'Planilla diaria: llegada, salida, estado y observaciones de cada trabajador, con la llegada tarde y las horas extra calculadas.';
comment on column public.asistencias.movimiento_id is
  'Movimiento hora_extra en la libreta. Si se anula allá, las horas vuelven a quedar pendientes.';

create index if not exists asistencias_empresa_fecha on public.asistencias (empresa_id, fecha);

create or replace trigger trg_00_forzar_empresa_id
  before insert or update or delete on public.asistencias
  for each row execute function public.forzar_empresa_id();

alter table public.asistencias enable row level security;
create policy admin_select_asistencias on public.asistencias
  for select using (empresa_id = (select public.current_empresa_id()) and public.get_user_rol() = 'admin'::public.rol_usuario);
revoke insert, update, delete, truncate on public.asistencias from anon, authenticated;

-- ── 3. Utilidades internas ──────────────────────────────────────────────────

create or replace function public.exigir_admin_trabajadores()
returns void
language plpgsql stable
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión';
  end if;
  if public.get_user_rol() is distinct from 'admin'::public.rol_usuario then
    raise exception 'Solo un administrador maneja la cuenta de los trabajadores';
  end if;
end;
$$;

revoke execute on function public.exigir_admin_trabajadores() from public, anon, authenticated;

-- Turno del trabajador ese día; null en ambos si no es laboral.
create or replace function public.turno_de(p_empleado_id uuid, p_fecha date, out entrada time, out salida time)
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

  select h.entrada, h.salida into entrada, salida
  from public.horarios_trabajo h
  where h.empresa_id = v_empleado.empresa_id
    and h.dia_semana = extract(isodow from p_fecha)
    and (case when v_empleado.horario_propio then h.empleado_id = v_empleado.id else h.empleado_id is null end);
end;
$$;

revoke execute on function public.turno_de(uuid, date) from public, anon, authenticated;

-- Llegada tarde y horas extra. Espejo de calcularAsistencia en src/lib/asistencia.ts.
create or replace function public.calcular_asistencia(
  p_estado public.estado_asistencia,
  p_llegada time,
  p_salida time,
  p_turno_entrada time,
  p_turno_salida time,
  out minutos_tarde integer,
  out horas_extra numeric
)
language plpgsql immutable
as $$
declare
  v_minutos integer;
begin
  minutos_tarde := 0;
  horas_extra := 0;

  if p_estado is distinct from 'asistio' then
    return;
  end if;

  if p_turno_entrada is not null and p_llegada is not null and p_llegada > p_turno_entrada then
    minutos_tarde := floor(extract(epoch from (p_llegada - p_turno_entrada)) / 60);
  end if;

  if p_salida is null then
    return;
  end if;

  if p_turno_salida is not null then
    v_minutos := greatest(0, floor(extract(epoch from (p_salida - p_turno_salida)) / 60));
  elsif p_llegada is not null then
    v_minutos := floor(extract(epoch from (p_salida - p_llegada)) / 60);
  else
    v_minutos := 0;
  end if;

  horas_extra := floor(v_minutos / 30) * 0.5;
end;
$$;

-- ¿Las horas extra de este registro ya están vivas en la libreta?
create or replace function public.asistencia_pasada(p_movimiento_id uuid)
returns boolean
language sql stable
security definer
set search_path to 'public'
as $$
  select p_movimiento_id is not null and exists (
    select 1 from public.empleado_movimientos where id = p_movimiento_id and anulado_at is null
  );
$$;

revoke execute on function public.asistencia_pasada(uuid) from public, anon, authenticated;

-- Vuelve a tomar el turno vigente y recalcula (si no se ha pasado a la libreta).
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
begin
  select * into v from public.asistencias where id = p_asistencia_id;
  if not found or public.asistencia_pasada(v.movimiento_id) then
    return;
  end if;

  select * into v_turno from public.turno_de(v.empleado_id, v.fecha);
  select * into v_calc from public.calcular_asistencia(v.estado, v.llegada, v.salida, v_turno.entrada, v_turno.salida);

  update public.asistencias
  set turno_entrada = v_turno.entrada, turno_salida = v_turno.salida,
      minutos_tarde = v_calc.minutos_tarde, horas_extra = v_calc.horas_extra
  where id = p_asistencia_id;
end;
$$;

revoke execute on function public.recalcular_asistencia(uuid) from public, anon, authenticated;

-- ── 4. Horario ──────────────────────────────────────────────────────────────

-- p_empleado_id null = horario de la empresa.
-- p_dias: [{"dia":1,"entrada":"07:00","salida":"17:00"}, …]; los días que no
-- vienen no son laborales. Para un trabajador, p_dias null = vuelve a usar el
-- horario de la empresa.
create or replace function public.guardar_horario(p_empleado_id uuid, p_dias jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empresa uuid := public.current_empresa_id();
  v_dia jsonb;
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
    if (v_dia->>'salida')::time <= (v_dia->>'entrada')::time then
      raise exception 'La hora de salida debe ser después de la de entrada';
    end if;
    insert into public.horarios_trabajo (empresa_id, empleado_id, dia_semana, entrada, salida)
    values (v_empresa, p_empleado_id, (v_dia->>'dia')::smallint, (v_dia->>'entrada')::time, (v_dia->>'salida')::time);
  end loop;
end;
$$;

-- ── 5. Planilla ─────────────────────────────────────────────────────────────

-- Anota o corrige el día de un trabajador. p_estado null = borra la anotación.
create or replace function public.guardar_asistencia(
  p_empleado_id uuid,
  p_fecha date,
  p_estado public.estado_asistencia,
  p_llegada time default null,
  p_salida time default null,
  p_observaciones text default null
) returns public.asistencias
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empleado public.empleados := public.empleado_para_operar(p_empleado_id);
  v_actual public.asistencias;
  v_obs text := nullif(btrim(p_observaciones), '');
  v_llegada time := case when p_estado in ('asistio', 'permiso') then p_llegada end;
  v_salida time := case when p_estado in ('asistio', 'permiso') then p_salida end;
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

  select * into v_actual from public.asistencias where empleado_id = v_empleado.id and fecha = p_fecha;

  if found and public.asistencia_pasada(v_actual.movimiento_id) then
    if p_estado is distinct from v_actual.estado
       or v_llegada is distinct from v_actual.llegada
       or v_salida is distinct from v_actual.salida then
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
    (empresa_id, empleado_id, fecha, estado, llegada, salida, observaciones, usuario_id)
  values
    (v_empleado.empresa_id, v_empleado.id, p_fecha, p_estado, v_llegada, v_salida, v_obs, auth.uid())
  on conflict (empleado_id, fecha) do update
    set estado = excluded.estado, llegada = excluded.llegada, salida = excluded.salida,
        observaciones = excluded.observaciones, usuario_id = excluded.usuario_id,
        -- Un movimiento anulado deja de contar: se suelta para poder pasar de nuevo.
        movimiento_id = null, updated_at = now()
  returning * into v_resultado;

  perform public.recalcular_asistencia(v_resultado.id);

  select * into v_resultado from public.asistencias where id = v_resultado.id;
  return v_resultado;
end;
$$;

-- Marca o desmarca un festivo y recalcula lo anotado ese día (salvo lo ya pasado).
create or replace function public.marcar_festivo(p_fecha date, p_festivo boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_empresa uuid := public.current_empresa_id();
  v_id uuid;
begin
  perform public.exigir_admin_trabajadores();

  if p_festivo then
    insert into public.dias_festivos (empresa_id, fecha) values (v_empresa, p_fecha)
    on conflict (empresa_id, fecha) do nothing;
  else
    delete from public.dias_festivos where empresa_id = v_empresa and fecha = p_fecha;
  end if;

  for v_id in select id from public.asistencias where empresa_id = v_empresa and fecha = p_fecha loop
    perform public.recalcular_asistencia(v_id);
  end loop;
end;
$$;

-- ── 6. Pasar horas extra a la libreta ───────────────────────────────────────

-- «5:00 p. m.», como se lee la hora en Colombia. Espejo de horaCorta en src/lib/asistencia.ts.
create or replace function public.hora_12(p_hora time)
returns text
language sql immutable
as $$
  select to_char(p_hora, 'FMHH12:MI') || case when p_hora < '12:00' then ' a. m.' else ' p. m.' end;
$$;

-- «Horas extra 12 dic (5:00 p. m.–7:30 p. m.)».
create or replace function public.concepto_horas_extra(p public.asistencias)
returns text
language sql immutable
as $$
  select 'Horas extra '
    || extract(day from p.fecha)::int || ' '
    || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from p.fecha)::int]
    || case when p.salida is null then ''
            else ' (' || public.hora_12(coalesce(p.turno_salida, p.llegada)) || '–' || public.hora_12(p.salida) || ')' end;
$$;

-- p_horas y p_tarifa son opcionales: por defecto las calculadas y la tarifa del
-- trabajador (se puede indicar otra, como la dominical).
create or replace function public.pasar_horas_extra(
  p_asistencia_id uuid,
  p_horas numeric default null,
  p_tarifa numeric default null
) returns public.asistencias
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v public.asistencias;
  v_horas numeric;
  v_movimiento public.empleado_movimientos;
begin
  select * into v from public.asistencias where id = p_asistencia_id and empresa_id = public.current_empresa_id();
  if not found then
    raise exception 'La asistencia no existe';
  end if;

  perform public.empleado_para_operar(v.empleado_id);
  select * into v from public.asistencias where id = p_asistencia_id;

  if public.asistencia_pasada(v.movimiento_id) then
    raise exception 'Las horas extra de este día ya están en la libreta';
  end if;

  v_horas := coalesce(p_horas, v.horas_extra);
  if v_horas is null or v_horas <= 0 then
    raise exception 'Este día no tiene horas extra';
  end if;

  v_movimiento := public.registrar_hora_extra(
    v.empleado_id, public.quincena_de(v.fecha), v_horas, public.concepto_horas_extra(v), p_tarifa
  );

  update public.asistencias set movimiento_id = v_movimiento.id where id = v.id
  returning * into v;

  return v;
end;
$$;

-- Pasa todas las pendientes del trabajador en la quincena. Devuelve cuántas.
create or replace function public.pasar_horas_extra_pendientes(p_empleado_id uuid, p_quincena date)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_quincena date := public.quincena_de(p_quincena);
  v_id uuid;
  v_total integer := 0;
begin
  perform public.empleado_para_operar(p_empleado_id);

  for v_id in
    select id from public.asistencias
    where empleado_id = p_empleado_id
      and fecha >= v_quincena and fecha < public.quincena_siguiente(v_quincena)
      and horas_extra > 0
      and not public.asistencia_pasada(movimiento_id)
    order by fecha
  loop
    perform public.pasar_horas_extra(v_id);
    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;

-- ── 7. Permisos de las RPC ──────────────────────────────────────────────────

revoke execute on function public.guardar_horario(uuid, jsonb) from public, anon;
revoke execute on function public.guardar_asistencia(uuid, date, public.estado_asistencia, time, time, text) from public, anon;
revoke execute on function public.marcar_festivo(date, boolean) from public, anon;
revoke execute on function public.pasar_horas_extra(uuid, numeric, numeric) from public, anon;
revoke execute on function public.pasar_horas_extra_pendientes(uuid, date) from public, anon;

grant execute on function public.guardar_horario(uuid, jsonb) to authenticated;
grant execute on function public.guardar_asistencia(uuid, date, public.estado_asistencia, time, time, text) to authenticated;
grant execute on function public.marcar_festivo(date, boolean) to authenticated;
grant execute on function public.pasar_horas_extra(uuid, numeric, numeric) to authenticated;
grant execute on function public.pasar_horas_extra_pendientes(uuid, date) to authenticated;
