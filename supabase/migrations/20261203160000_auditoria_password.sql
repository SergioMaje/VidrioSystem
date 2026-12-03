-- Cambio de contraseña de un superadmin → queda en la auditoría de la plataforma.
-- El trigger va en auth.users porque el cambio lo hace Supabase Auth (desde la app, el
-- enlace de recuperación o el dashboard), no una función nuestra. El aviso por correo lo
-- manda Auth (config.toml: auth.email.notification.password_changed).

create or replace function public.trg_auditar_password_admin()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and exists (select 1 from public.plataforma_admins where user_id = new.id) then
    insert into public.plataforma_auditoria (actor_id, actor_email, accion, empresa_id, detalle, ip)
    values (new.id, new.email, 'password', null,
            case when new.recovery_sent_at is not null and new.recovery_sent_at > now() - interval '1 hour'
                 then 'Cambió su contraseña con el enlace de recuperación'
                 else 'Cambió su contraseña' end,
            public.plataforma_ip_peticion());
  end if;
  return new;
end;
$$;
revoke execute on function public.trg_auditar_password_admin() from public, anon, authenticated;

drop trigger if exists auditar_password_admin on auth.users;
create trigger auditar_password_admin
  after update of encrypted_password on auth.users
  for each row execute function public.trg_auditar_password_admin();
