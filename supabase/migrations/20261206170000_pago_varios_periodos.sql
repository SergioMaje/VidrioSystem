-- Registrar pago: varios meses (o años) de una vez y la opción de perdonar lo atrasado.
--
-- Hasta aquí cada pago cubría un periodo contado desde la fecha en que vencía. Con
-- una vidriería atrasada tres meses, un pago la dejaba todavía vencida y no se
-- entendía por qué. Ahora:
--
--   p_periodos           cuántos meses (o años, si el plan es anual) cubre el pago.
--   p_desde_fecha_pago   perdona lo atrasado: el periodo empieza en la fecha del pago
--                        y no en la que vencía. Queda en el pago (perdonado_desde)
--                        y en la auditoría.
--
-- La regla de siempre no cambia: sin perdonar, el pago cubre desde la fecha en que
-- vencía, para que los meses atrasados no se pierdan.

alter table public.empresa_pagos add column if not exists periodos smallint not null default 1;
alter table public.empresa_pagos add column if not exists perdonado_desde date;

alter table public.empresa_pagos drop constraint if exists empresa_pagos_periodos_validos;
alter table public.empresa_pagos add constraint empresa_pagos_periodos_validos check (periodos between 1 and 36);

comment on column public.empresa_pagos.periodos is 'Meses (o años, en plan anual) que cubre el pago.';
comment on column public.empresa_pagos.perdonado_desde is
  'Si se perdonó lo atrasado: la fecha en que vencía y desde la que no se cobró.';

drop function if exists public.plataforma_registrar_pago(uuid, date, numeric, text, text);

create or replace function public.plataforma_registrar_pago(
  p_empresa_id uuid, p_fecha date, p_valor numeric, p_metodo text, p_referencia text,
  p_periodos integer default 1, p_desde_fecha_pago boolean default false
)
returns date
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
  v_desde date;
  v_hasta date;
  v_periodo interval;
  v_perdonado date;
begin
  perform public.plataforma_requiere_sudo();
  select * into v_empresa from public.empresas where id = p_empresa_id for update;
  if not found then raise exception 'La vidrieria no existe'; end if;
  if v_empresa.plan not in ('mensual', 'anual') then
    raise exception 'Primero asigna un plan mensual o anual';
  end if;
  if p_valor is null or p_valor <= 0 then raise exception 'El valor del pago debe ser mayor que cero'; end if;
  if p_fecha is null then raise exception 'Indica la fecha del pago'; end if;
  if length(trim(coalesce(p_metodo, ''))) = 0 then raise exception 'Indica el medio de pago'; end if;
  if p_periodos is null or p_periodos < 1 or p_periodos > 36 then
    raise exception 'El pago cubre entre 1 y 36 periodos';
  end if;

  v_periodo := case when v_empresa.plan = 'anual' then interval '1 year' else interval '1 month' end;
  v_desde := coalesce(v_empresa.proximo_cobro, p_fecha);

  -- Perdonar solo tiene sentido si estaba atrasada.
  if coalesce(p_desde_fecha_pago, false) then
    if v_empresa.proximo_cobro is null or v_empresa.proximo_cobro >= p_fecha then
      raise exception 'No hay nada atrasado que perdonar';
    end if;
    v_perdonado := v_empresa.proximo_cobro;
    v_desde := p_fecha;
  end if;

  v_hasta := (v_desde + v_periodo * p_periodos)::date;

  insert into public.empresa_pagos
    (empresa_id, fecha, valor, metodo, referencia, cubre_desde, cubre_hasta, periodos, perdonado_desde, registrado_por)
  values
    (p_empresa_id, p_fecha, p_valor, trim(p_metodo), nullif(trim(p_referencia), ''), v_desde, v_hasta,
     p_periodos, v_perdonado, auth.uid());

  update public.empresas set proximo_cobro = v_hasta where id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'pago', 'Pago registrado',
    format('%s por %s (%s). Cubre %s %s, del %s al %s.%s',
      p_valor, trim(p_metodo), coalesce(nullif(trim(p_referencia), ''), 'sin referencia'),
      p_periodos, case when v_empresa.plan = 'anual' then 'año(s)' else 'mes(es)' end,
      v_desde, v_hasta,
      case when v_perdonado is not null
           then format(' Se perdonó lo atrasado desde el %s.', v_perdonado) else '' end));
  return v_hasta;
end;
$$;

revoke execute on function public.plataforma_registrar_pago(uuid, date, numeric, text, text, integer, boolean) from public, anon;
grant execute on function public.plataforma_registrar_pago(uuid, date, numeric, text, text, integer, boolean) to authenticated;
