-- Ítems en $0 sí, cotizaciones en $0 no.
--
-- Desde ahora el precio unitario de un ítem es opcional (vacío = $0, p. ej.
-- "instalación incluida"). Pero una cotización que suma $0 no se puede aprobar
-- ni vender: el anticipo mínimo (50% de $0) sería $0 y pasaría a producción sin
-- cobrar nada. La pantalla ya no deja guardar una opción en $0; esto lo
-- garantiza en la base para cualquier camino: el anticipo
-- (registrar_anticipo_cotizacion → 'vendida'), el crédito
-- (aprobar_cotizacion_credito) y el pedido consolidado de un envío por
-- categorías (consolidar_eleccion_envio, que inserta 'aprobada').
--
-- Solo mira la transición: las cotizaciones que ya estén aprobadas o vendidas
-- se pueden seguir actualizando (anular, cambiar de estado de producción…).

create or replace function public.cotizaciones_rechazar_total_cero()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if new.estado in ('aprobada', 'vendida')
     and (tg_op = 'INSERT' or old.estado is distinct from new.estado)
     and coalesce(new.total, 0) <= 0 then
    raise exception 'Una cotización en $0 no se puede aprobar ni vender: ponle precio a algún ítem';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_cotizaciones_rechazar_total_cero on public.cotizaciones;
create trigger trg_cotizaciones_rechazar_total_cero
  before insert or update of estado on public.cotizaciones
  for each row execute function public.cotizaciones_rechazar_total_cero();
