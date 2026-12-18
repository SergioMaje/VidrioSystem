-- Datos personales de los trabajadores: nacimiento, sangre, EPS, dirección,
-- dos contactos de emergencia y observaciones. Todo opcional: los trabajadores
-- ya cargados siguen válidos. La visibilidad no cambia: empleados ya es solo
-- admin (y dueño, que get_user_rol mapea a admin) por sus políticas RLS.

alter table public.empleados
  add column if not exists fecha_nacimiento     date,
  add column if not exists tipo_sangre          text,
  add column if not exists eps                  text,
  add column if not exists direccion            text,
  add column if not exists contacto1_nombre     text,
  add column if not exists contacto1_parentesco text,
  add column if not exists contacto1_telefono   text,
  add column if not exists contacto2_nombre     text,
  add column if not exists contacto2_parentesco text,
  add column if not exists contacto2_telefono   text,
  add column if not exists observaciones        text;

alter table public.empleados
  drop constraint if exists empleados_fecha_nacimiento_valida,
  add constraint empleados_fecha_nacimiento_valida
    check (fecha_nacimiento is null or fecha_nacimiento between date '1900-01-01' and current_date),
  drop constraint if exists empleados_tipo_sangre_valido,
  add constraint empleados_tipo_sangre_valido
    check (tipo_sangre is null or tipo_sangre in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')),
  drop constraint if exists empleados_datos_personales_largo,
  add constraint empleados_datos_personales_largo check (
        coalesce(length(eps), 0) <= 80
    and coalesce(length(direccion), 0) <= 200
    and coalesce(length(contacto1_nombre), 0) <= 80
    and coalesce(length(contacto1_parentesco), 0) <= 40
    and coalesce(length(contacto1_telefono), 0) <= 30
    and coalesce(length(contacto2_nombre), 0) <= 80
    and coalesce(length(contacto2_parentesco), 0) <= 40
    and coalesce(length(contacto2_telefono), 0) <= 30
    and coalesce(length(observaciones), 0) <= 1000
  );

comment on column public.empleados.fecha_nacimiento is
  'Fecha de nacimiento del trabajador. La app muestra la edad calculada.';
comment on column public.empleados.tipo_sangre is
  'Grupo sanguíneo y RH (O+, O-, A+, A-, B+, B-, AB+, AB-). Útil ante un accidente en obra.';
comment on column public.empleados.eps is
  'EPS a la que está afiliado, escrita a mano.';
comment on column public.empleados.direccion is
  'Dirección del hogar del trabajador.';
comment on column public.empleados.contacto1_nombre is
  'Primer contacto de emergencia (nombre; parentesco y teléfono en contacto1_*). El segundo va en contacto2_*.';
comment on column public.empleados.observaciones is
  'Notas libres del admin sobre el trabajador (alergias, restricciones, etc.).';
