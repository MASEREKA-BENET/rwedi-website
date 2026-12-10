begin;
create function public.cms_move(item_id uuid,direction integer) returns void language plpgsql set search_path='' as $$
declare category text; ids uuid[]; i integer; destination integer;
begin
 if direction not in (-1,1) then raise exception 'Invalid direction'; end if;
 select kind into strict category from public.cms_content where id=item_id;
 if public.cms_role()<>'admin' and category in ('settings','flags','navigation') then raise exception 'Administrator required'; end if;
 perform pg_advisory_xact_lock(hashtext('raanet-order-'||category));
 select array_agg(id order by position,id) into ids from public.cms_content where kind=category;
 i=array_position(ids,item_id);destination=i+direction;
 if destination<1 or destination>cardinality(ids) then return; end if;
 ids[i]=ids[destination];ids[destination]=item_id;
 update public.cms_content c set position=x.n*1024 from unnest(ids) with ordinality x(id,n)
 where c.id=x.id and c.position<>x.n*1024;
end $$;
revoke all on function public.cms_move(uuid,integer) from public;
grant execute on function public.cms_move(uuid,integer) to authenticated;
create function cms_private.guard_media() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.kind='media' and exists(select from public.cms_content c where c.id<>old.id and
 jsonb_path_exists(c.data,'$.** ? (@ == $image)',jsonb_build_object('image',old.data->'image'))) then
 raise exception 'This image is still used in site content';
 end if;
 return old;
end $$;
create trigger guard_media before delete on public.cms_content for each row execute function cms_private.guard_media();
insert into public.cms_content(kind,slug,title,visible,position,data) values
 ('navigation','partners','Our Partners',true,1000,'{"location":"header","url":"index.html#partners","source":"partners"}'),
 ('navigation','support','Support RAANET',true,1010,'{"location":"header","url":"html/contact.html#get-involved","source":"support"}')
on conflict(kind,slug) do nothing;
commit;
