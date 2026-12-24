-- Condiciones que la vidriería imprime al pie de cada cotización (entrega, garantía,
-- medidas, vigencia…). Una por línea. Null = las condiciones por defecto
-- (CONDICIONES_DEFECTO en src/lib/condiciones.ts).
alter table public.configuracion_empresa
  add column if not exists condiciones_cotizacion text;

alter table public.configuracion_empresa
  drop constraint if exists configuracion_empresa_condiciones_cotizacion_check;
alter table public.configuracion_empresa
  add constraint configuracion_empresa_condiciones_cotizacion_check
  check (condiciones_cotizacion is null or char_length(condiciones_cotizacion) between 1 and 1200);
