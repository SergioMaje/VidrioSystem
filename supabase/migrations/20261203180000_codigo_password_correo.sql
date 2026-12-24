-- Código por correo para cambiar la contraseña (cambio voluntario, desde el menú de la cuenta).
--
-- Flujo: la app pide a Supabase Auth que envíe el código (supabase.auth.reauthenticate(),
-- plantilla «reauthentication»), la persona lo escribe y esta función lo comprueba contra el
-- hash que guarda Auth en auth.users.reauthentication_token (sha224 del correo + el código,
-- comprobado en local). Solo si es correcto la app manda el cambio, con el código como nonce.
--
-- Por qué hace falta: Auth solo exige el código si la sesión tiene más de 24 h
-- (secure_password_change); con una sesión reciente ignora el nonce, aunque esté mal.
--
-- Límites: el código vale 15 minutos (Auth lo acepta hasta 1 h; aquí somos más estrictos)
-- y se permiten 5 intentos por código enviado. Pedir un código nuevo reinicia los intentos.

create table if not exists public.verificacion_password (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enviado_at timestamptz not null,
  intentos int not null default 0
);

alter table public.verificacion_password enable row level security;
-- Sin políticas: solo la función de abajo (security definer) la toca.
revoke all on public.verificacion_password from anon, authenticated;

create or replace function public.verificar_codigo_password(p_codigo text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_token text;
  v_enviado timestamptz;
  v_intentos int;
begin
  if v_uid is null then
    raise exception 'Sesión requerida' using errcode = '42501';
  end if;
  if p_codigo is null or p_codigo !~ '^\d{6}$' then
    return 'invalido';
  end if;

  select u.email, u.reauthentication_token, u.reauthentication_sent_at
    into v_email, v_token, v_enviado
    from auth.users u
   where u.id = v_uid;

  if coalesce(v_token, '') = '' or v_enviado is null or v_enviado < now() - interval '15 minutes' then
    return 'vencido';
  end if;

  -- Intentos por código: si Auth envió uno nuevo, se empieza de cero.
  insert into public.verificacion_password as vp (user_id, enviado_at, intentos)
  values (v_uid, v_enviado, 0)
  on conflict (user_id) do update
    set enviado_at = excluded.enviado_at,
        intentos = case when vp.enviado_at = excluded.enviado_at then vp.intentos else 0 end
  returning intentos into v_intentos;

  if v_intentos >= 5 then
    return 'bloqueado';
  end if;

  if v_token <> encode(extensions.digest(convert_to(v_email || p_codigo, 'UTF8'), 'sha224'), 'hex') then
    update public.verificacion_password set intentos = intentos + 1 where user_id = v_uid;
    return case when v_intentos + 1 >= 5 then 'bloqueado' else 'invalido' end;
  end if;

  return 'ok';
end;
$$;

revoke all on function public.verificar_codigo_password(text) from public, anon;
grant execute on function public.verificar_codigo_password(text) to authenticated;
