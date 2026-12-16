begin;
alter table public.cms_content drop constraint cms_content_kind_check;
alter table public.cms_content add constraint cms_content_kind_check check
  (kind in ('pages','slides','programmes','projects','founders','partners','news','navigation','flags','settings','media','activities'));
alter table public.cms_content add constraint activities_internal check (kind <> 'activities' or not visible);

alter table public.cms_activity add column kind text;
alter table public.cms_activity add column event text;
create or replace function cms_private.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; category text; event_name text;
begin
  item = case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  category = coalesce(item->>'kind','staff');
  event_name = case tg_op when 'INSERT' then 'Created' when 'UPDATE' then 'Updated' else 'Deleted' end;
  if category='media' and tg_op='INSERT' then event_name='Photograph added'; end if;
  if category='news' and tg_op<>'DELETE' and (item->>'visible')::boolean then
    if tg_op='INSERT' or not coalesce((to_jsonb(old)->>'visible')::boolean,false) then
      event_name=case when (item->>'publish_at')::timestamptz>now() then 'Scheduled' else 'Published' end;
    end if;
  end if;
  insert into public.cms_activity(actor,action,item,kind,event)
  values(auth.user_id()::text,tg_op,coalesce(item->>'title',item->>'user_id'),category,event_name);
  return null;
end $$;
-- Keep the first known publication date even when an article is edited later.
alter table public.cms_content add column first_published_at timestamptz;
create function cms_private.publication_date() returns trigger language plpgsql set search_path='' as $$
begin
  new.first_published_at = case when tg_op='UPDATE' then old.first_published_at end;
  if new.kind='news' and new.visible and
     (new.first_published_at is null or new.first_published_at>now()) then
    if tg_op='INSERT' or not old.visible or old.publish_at is distinct from new.publish_at then
      new.first_published_at=coalesce(new.publish_at,now());
    end if;
  elsif not new.visible and new.first_published_at>now() then new.first_published_at=null;
  end if;
  return new;
end $$;
create trigger publication_date before insert or update on public.cms_content for each row execute function cms_private.publication_date();

create function public.cms_update_months() returns table(month text,total bigint)
language sql stable security invoker set search_path='' as $$
  select to_char(at at time zone 'Africa/Kampala','YYYY-MM'),count(*)
  from public.cms_activity where kind is not null and kind<>'staff'
  group by 1 order by 1
$$;
revoke all on function public.cms_update_months() from public;
grant execute on function public.cms_update_months() to authenticated;

create table public.cms_inquiries (
  id uuid primary key default gen_random_uuid(), received_at timestamptz not null default now(),
  name text not null check(length(trim(name)) between 1 and 150),
  email text not null check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  subject text not null check(length(trim(subject)) between 1 and 120),
  message text not null check(length(trim(message)) between 1 and 5000),
  reviewed boolean not null default false
);
alter table public.cms_inquiries enable row level security;
revoke all on public.cms_inquiries from public,anonymous,authenticated;
grant select,update(reviewed) on public.cms_inquiries to authenticated;
create policy inbox_admin on public.cms_inquiries for all to authenticated using(public.cms_role()='admin') with check(public.cms_role()='admin');
create function public.cms_send_inquiry(sender_name text,sender_email text,reason text,body_text text)
returns boolean language sql security definer set search_path='' as $$
  insert into public.cms_inquiries(name,email,subject,message)
  values(trim(sender_name),trim(sender_email),trim(reason),trim(body_text));
  select true
$$;
revoke all on function public.cms_send_inquiry(text,text,text,text) from public;
grant execute on function public.cms_send_inquiry(text,text,text,text) to anonymous,authenticated;
notify pgrst,'reload schema';
commit;
