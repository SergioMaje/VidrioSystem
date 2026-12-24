-- El valor del m² de una predeterminada deja de ser obligatorio.
--
-- Decisión de los administradores (2026-12-05): hay productos que se cotizan
-- seguido pero no se cobran por m² (o cada vez tienen un precio distinto). La
-- predeterminada guarda su descripción, especificaciones y notas, y el
-- vendedor escribe el precio en cada cotización.
--
-- El área mínima solo tiene sentido con valor del m²: sin él no hay nada que
-- multiplicar.

alter table public.cotizaciones_predeterminadas
  alter column precio_m2 drop not null;

alter table public.cotizaciones_predeterminadas
  drop constraint if exists cotizaciones_predeterminadas_precio_valido;
alter table public.cotizaciones_predeterminadas
  add constraint cotizaciones_predeterminadas_precio_valido check (precio_m2 is null or precio_m2 > 0);

alter table public.cotizaciones_predeterminadas
  add constraint cotizaciones_predeterminadas_area_minima_con_precio check (area_minima_m2 is null or precio_m2 is not null);

comment on column public.cotizaciones_predeterminadas.precio_m2 is
  'Precio unitario = máx(área, área mínima) × precio_m2, redondeado al peso. Vacío = el vendedor escribe el precio al cotizar.';
