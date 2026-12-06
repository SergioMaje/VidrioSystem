-- Secciones, fase 2: la predeterminada guarda su sección.
--
-- Al usarla, el ítem la lleva escrita (el vendedor la puede cambiar en esa
-- cotización). Vacía = el ítem se clasifica como cualquier otro (plantilla,
-- categoría del envío o palabras de la descripción).
--
-- Las predeterminadas que ya existen se clasifican por su descripción.

alter table public.cotizaciones_predeterminadas
  add column if not exists seccion public.tipo_producto_enum;

comment on column public.cotizaciones_predeterminadas.seccion is
  'Carpeta de los ítems hechos con ella (ventana, puerta, división, espejo, otro). Vacía = se adivina por la descripción del ítem.';

update public.cotizaciones_predeterminadas
   set seccion = public.adivinar_seccion(descripcion)
 where seccion is null;
