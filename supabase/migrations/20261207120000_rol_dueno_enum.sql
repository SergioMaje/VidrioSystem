-- Rol «Dueño» de la vidriería: arriba del administrador.
--
-- Va solo en su archivo porque Postgres no deja usar un valor de enum dentro de la
-- misma transacción que lo agrega (mismo patrón que 20261108120000_cotizacion_anulada_enum.sql).
-- La lógica está en 20261207120100_rol_dueno.sql.

alter type public.rol_usuario add value if not exists 'dueno';
