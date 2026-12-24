-- Color del avatar del cliente (la esfera con sus iniciales).
--
-- Null = el gris de siempre. El resto son los tonos de la paleta de la app
-- (src/components/shared/AvatarCliente.tsx); el check evita guardar cualquier texto.
alter table public.clientes
  add column if not exists color text;

alter table public.clientes
  drop constraint if exists clientes_color_valido;

alter table public.clientes
  add constraint clientes_color_valido
  check (color is null or color in ('azul', 'cian', 'verde', 'amarillo', 'naranja', 'rojo', 'rosa', 'morado'));
