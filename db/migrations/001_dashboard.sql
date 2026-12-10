begin;
create schema if not exists cms_private;
revoke all on schema cms_private from public;
create table public.cms_staff (
  user_id text primary key,
  role text not null check (role in ('admin','editor')),
  enabled boolean not null default true
);
create table public.cms_content (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pages','slides','programmes','projects','founders','partners','news','navigation','flags','settings','media')),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) between 1 and 300),
  visible boolean not null default false,
  publish_at timestamptz,
  position integer not null default 0,
  data jsonb not null default '{}' check (jsonb_typeof(data)='object'),
  updated_at timestamptz not null default clock_timestamp(),
  unique(kind,slug),
  check (kind <> 'pages' or (slug not in ('admin','assets','api','js','css','db','p','html') and jsonb_typeof(coalesce(data->'blocks','[]'))='array'))
);
create table public.cms_activity (
  id bigint generated always as identity primary key, at timestamptz default now(),
  actor text, action text not null, item text not null
);
create table cms_private.redirects (slug text primary key, page_id uuid references public.cms_content on delete cascade);
create function public.cms_role() returns text language sql stable security definer set search_path='' as $$
  select role from public.cms_staff where enabled and user_id=auth.user_id()::text
$$;
revoke all on function public.cms_role() from public;
grant execute on function public.cms_role() to authenticated;
alter table public.cms_staff enable row level security;
alter table public.cms_content enable row level security;
alter table public.cms_activity enable row level security;
revoke all on public.cms_staff, public.cms_content, public.cms_activity from public,anonymous,authenticated;
grant usage on schema public to anonymous,authenticated;
grant select,insert,update,delete on public.cms_content to authenticated;
grant select,insert,update on public.cms_staff to authenticated;
grant select on public.cms_activity to authenticated;
create policy staff_admin on public.cms_staff for all to authenticated using (public.cms_role()='admin') with check (public.cms_role()='admin');
create policy audit_admin on public.cms_activity for select to authenticated using (public.cms_role()='admin');
create policy content_read on public.cms_content for select to authenticated using (public.cms_role() in ('admin','editor'));
create policy content_write on public.cms_content for all to authenticated
  using (public.cms_role()='admin' or (public.cms_role()='editor' and kind not in ('settings','flags','navigation')))
  with check (public.cms_role()='admin' or (public.cms_role()='editor' and kind not in ('settings','flags','navigation')));
create function cms_private.guard_content() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op <> 'INSERT' and old.kind='pages' and old.slug='home' then
    if tg_op='DELETE' then raise exception 'Home cannot be deleted'; end if;
    if new.slug<>old.slug then raise exception 'Home must keep its URL'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  if tg_op='UPDATE' and (new.kind<>old.kind or new.id<>old.id) then raise exception 'Record identity is immutable'; end if;
  if new.kind='pages' then
    if exists(select from cms_private.redirects where slug=new.slug and page_id<>new.id) then raise exception 'URL already redirects to another page'; end if;
    if tg_op='UPDATE' and old.slug<>new.slug then
      delete from cms_private.redirects where slug=new.slug;
      insert into cms_private.redirects values(old.slug,new.id) on conflict(slug) do update set page_id=excluded.page_id;
    end if;
    if auth.user_id() is not null and public.cms_role()<>'admin' then
      if jsonb_path_exists(new.data,'$.blocks[*] ? (@.type == "embed")') then raise exception 'An admin must edit pages with embeds'; end if;
      if tg_op='UPDATE' and old.slug='home' and old.visible<>new.visible then raise exception 'Only admins may hide Home'; end if;
    end if;
  end if;
  new.updated_at=clock_timestamp();
  return new;
end $$;
create trigger guard_content before insert or update or delete on public.cms_content for each row execute function cms_private.guard_content();
create function cms_private.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
  item=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into public.cms_activity(actor,action,item) values(auth.user_id()::text,tg_op, coalesce(item->>'title',item->>'user_id'));
  return null;
end $$;
create trigger content_activity after insert or update or delete on public.cms_content for each row execute function cms_private.audit();
create trigger staff_activity after insert or update on public.cms_staff for each row execute function cms_private.audit();
create function cms_private.guard_staff() returns trigger language plpgsql set search_path='' as $$
begin
  if old.user_id<>new.user_id or (old.user_id=auth.user_id()::text and (not new.enabled or new.role<>'admin')) then
    raise exception 'Your own administrator access must remain enabled';
  end if;
  return new;
end $$;
create trigger guard_staff before update on public.cms_staff for each row execute function cms_private.guard_staff();
-- Only this projection is available anonymously. Hidden block data never leaves Postgres.
create function public.cms_published() returns jsonb language sql stable security definer set search_path='' as $$
 with live as (select * from public.cms_content where visible and (publish_at is null or publish_at<=now()) and kind<>'media')
 select jsonb_build_object('records',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'kind',kind,'slug',slug,'title',title,'position',position,'visible',true,'data',
   case when kind='pages' then jsonb_set(data,'{blocks}',coalesce((select jsonb_agg(b order by n) from jsonb_array_elements(data->'blocks') with ordinality as v(b,n) where b->'visible' is distinct from 'false'::jsonb),'[]')) else data end
 ) order by position,id) from live),'[]'), 'redirects',coalesce((select jsonb_object_agg(r.slug,c.slug) from cms_private.redirects r join live c on c.id=r.page_id),'{}'))
$$;
revoke all on function public.cms_published() from public;
grant execute on function public.cms_published() to anonymous,authenticated;
commit;
