begin;
insert into public.cms_content(kind,slug,title,visible,data) values
 ('pages','cms-policy-probe','Visible probe',true,'{"blocks":[{"title":"private-probe","visible":false}]}'),
 ('news','cms-scheduled-probe','Scheduled probe',false,'{}');
update public.cms_content set visible=true,publish_at=now()+interval '1 day' where slug='cms-scheduled-probe';
set local role anonymous;
do $$ begin
 if public.cms_published()::text like '%private-probe%' or public.cms_published()::text like '%Scheduled probe%' then raise exception 'Public projection disclosed unpublished data'; end if;
 if public.cms_published()::text not like '%Visible probe%' then raise exception 'Published page missing'; end if;
 if has_table_privilege(current_user,'public.cms_content','select') or has_table_privilege(current_user,'public.cms_content','insert') then raise exception 'Unexpected base table grant'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 if exists(select from public.cms_content) or exists(select from public.cms_staff) then raise exception 'Non-staff account has staff access'; end if;
end $$;
rollback;
