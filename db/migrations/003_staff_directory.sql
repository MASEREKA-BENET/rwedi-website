begin;
alter table public.cms_staff add column email text;
update public.cms_staff s set email=u.email from neon_auth."user" u where u.id::text=s.user_id;
create function public.cms_identity(staff_email text) returns text language plpgsql stable security definer set search_path='' as $$
begin
 if public.cms_role() is distinct from 'admin' then raise insufficient_privilege; end if;
 return (select id::text from neon_auth."user" where lower(email)=lower(staff_email));
end $$;
revoke all on function public.cms_identity(text) from public;
grant execute on function public.cms_identity(text) to authenticated;
commit;
