begin;
create function public.cms_remove_staff(target_id text) returns boolean
language plpgsql security definer set search_path='' as $$
declare caller text := auth.user_id()::text;
begin
  if public.cms_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if target_id = caller then raise exception 'You cannot remove your own access.'; end if;
  -- Lock both memberships in a stable order before checking the caller again.
  perform user_id from public.cms_staff where user_id in (caller,target_id) order by user_id for update;
  if not exists(select from public.cms_staff where user_id=caller and enabled and role='admin')
    then raise insufficient_privilege; end if;
  delete from public.cms_staff where user_id=target_id;
  return found;
end $$;
revoke all on function public.cms_remove_staff(text) from public;
grant execute on function public.cms_remove_staff(text) to authenticated;
create trigger staff_removal_activity after delete on public.cms_staff
for each row execute function cms_private.audit();
notify pgrst,'reload schema';
commit;
