-- La fecha de vencimiento de una cotización pasa a ser solo informativa: es lo
-- que el cliente ve en el documento, pero la cotización no se cierra. Antes la
-- app marcaba 'vencida' toda cotización en borrador/enviada con la fecha
-- vencida, y desde ese estado ya no se podía editar, cobrar ni elegir opción.
--
-- La app dejó de hacerlo. Las que ya quedaron en 'vencida' no guardan si eran
-- borrador o enviada: vuelven a 'enviada' (decisión de la vidriería), que es el
-- estado desde el que se cobra el anticipo.
--
-- El valor 'vencida' se queda en el tipo: una PWA con caché vieja todavía puede
-- escribirlo hasta que se actualice (su consulta solo toca borrador/enviada).

update public.cotizaciones
   set estado = 'enviada'
 where estado = 'vencida';

-- Una app con caché vieja sigue intentando marcar 'vencida' al listar
-- cotizaciones. En vez de fallar, el cambio se ignora y la cotización queda
-- en el estado que tenía.
create or replace function public.cotizaciones_ignorar_vencida()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.estado = 'vencida' and old.estado is distinct from 'vencida' then
    new.estado := old.estado;
  end if;
  return new;
end;
$$;

revoke execute on function public.cotizaciones_ignorar_vencida() from public, anon, authenticated;

drop trigger if exists cotizaciones_ignorar_vencida on public.cotizaciones;
create trigger cotizaciones_ignorar_vencida
  before update of estado on public.cotizaciones
  for each row execute function public.cotizaciones_ignorar_vencida();
