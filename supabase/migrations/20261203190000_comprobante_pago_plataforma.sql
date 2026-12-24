-- Comprobante de pago de una vidriería a VidrioSystem (panel de la plataforma).
--
-- Cada pago recibe un número consecutivo (no se reutiliza) y guarda desde qué fecha cubre,
-- para que el comprobante diga el periodo exacto. Los pagos anteriores a esta migración se
-- numeran por orden de registro y su «desde» se calcula con el plan actual de la vidriería.

create sequence if not exists public.empresa_pagos_numero_seq;

alter table public.empresa_pagos add column if not exists numero bigint;
alter table public.empresa_pagos add column if not exists cubre_desde date;

with orden as (
  select id, row_number() over (order by created_at, id) as n
  from public.empresa_pagos
  where numero is null
)
update public.empresa_pagos p set numero = o.n from orden o where o.id = p.id;

select setval('public.empresa_pagos_numero_seq', greatest((select max(numero) from public.empresa_pagos), 0) + 1, false);

alter table public.empresa_pagos alter column numero set default nextval('public.empresa_pagos_numero_seq');
alter table public.empresa_pagos alter column numero set not null;
alter sequence public.empresa_pagos_numero_seq owned by public.empresa_pagos.numero;
create unique index if not exists empresa_pagos_numero_key on public.empresa_pagos(numero);

update public.empresa_pagos p
   set cubre_desde = (p.cubre_hasta - case when e.plan = 'anual' then interval '1 year' else interval '1 month' end)::date
  from public.empresas e
 where e.id = p.empresa_id and p.cubre_desde is null;

-- Igual que antes, pero guarda el inicio del periodo que paga.
create or replace function public.plataforma_registrar_pago(
  p_empresa_id uuid, p_fecha date, p_valor numeric, p_metodo text, p_referencia text
)
returns date
language plpgsql security definer
set search_path = public
as $$
declare
  v_empresa public.empresas;
  v_desde date;
  v_hasta date;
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

  v_desde := coalesce(v_empresa.proximo_cobro, p_fecha);
  v_hasta := (v_desde + case when v_empresa.plan = 'anual' then interval '1 year' else interval '1 month' end)::date;

  insert into public.empresa_pagos (empresa_id, fecha, valor, metodo, referencia, cubre_desde, cubre_hasta, registrado_por)
  values (p_empresa_id, p_fecha, p_valor, trim(p_metodo), nullif(trim(p_referencia), ''), v_desde, v_hasta, auth.uid());

  update public.empresas set proximo_cobro = v_hasta where id = p_empresa_id;

  perform public.plataforma_registrar_evento(
    p_empresa_id, 'pago', 'Pago registrado',
    format('%s por %s (%s). Próximo cobro: %s.', p_valor, trim(p_metodo),
      coalesce(nullif(trim(p_referencia), ''), 'sin referencia'), v_hasta));
  return v_hasta;
end;
$$;

-- Todo lo que lleva el comprobante: el pago, la vidriería con sus datos fiscales y quién lo registró.
create or replace function public.plataforma_comprobante_pago(p_pago_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform public.plataforma_requiere_aal2();
  select jsonb_build_object(
    'id', p.id,
    'numero', p.numero,
    'fecha', p.fecha,
    'valor', p.valor,
    'metodo', p.metodo,
    'referencia', p.referencia,
    'cubre_desde', p.cubre_desde,
    'cubre_hasta', p.cubre_hasta,
    'registrado_at', p.created_at,
    'registrado_por_email', u.email,
    'empresa_id', e.id,
    'empresa_nombre', e.nombre,
    'plan', e.plan,
    'valor_plan', e.valor_plan,
    'nit', c.nit,
    'direccion', c.direccion,
    'ciudad', c.ciudad,
    'telefono', c.telefono,
    'email', c.email
  ) into v
  from public.empresa_pagos p
  join public.empresas e on e.id = p.empresa_id
  left join public.configuracion_empresa c on c.empresa_id = e.id
  left join auth.users u on u.id = p.registrado_por
  where p.id = p_pago_id;
  if v is null then raise exception 'El pago no existe'; end if;
  return v;
end;
$$;

revoke execute on function public.plataforma_comprobante_pago(uuid) from public, anon;
grant execute on function public.plataforma_comprobante_pago(uuid) to authenticated;
