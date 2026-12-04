-- Cierra la autoalta en public.usuarios.
--
-- La política usuario_insert_propio dejaba que una cuenta de Auth sin fila en usuarios se
-- creara la suya como vendedor en CUALQUIER empresa (no miraba empresa_id). Hoy no se podía
-- aprovechar porque el id de otra empresa no se filtra, pero la app no la usa: las filas las
-- crean handle_new_user (alta por script o por la Edge Function) y vincular_usuario, ambas
-- security definer. Sin la política, nadie inserta en usuarios por la API.
drop policy if exists usuario_insert_propio on public.usuarios;
