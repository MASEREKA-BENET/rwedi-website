begin;
insert into public.cms_content(kind,slug,title,data) values
('activities','workspace-policy-probe','Private field visit','{"status":"Planned","date":"2099-01-01"}');
do $$ begin
  begin
    update public.cms_content set visible=true where slug='workspace-policy-probe';
    raise exception 'Community activity could be published';
  exception when check_violation then null; end;
end $$;
set local role anonymous;
select public.cms_send_inquiry('Probe','probe@example.invalid','Partnership','Private inquiry probe');
do $$ begin
  if public.cms_published()::text like '%Private field visit%' or
     public.cms_published()::text like '%Private inquiry probe%' then raise exception 'Public projection includes private data'; end if;
  if has_table_privilege(current_user,'public.cms_inquiries','select') or
     has_table_privilege(current_user,'public.cms_inquiries','insert') then raise exception 'Unexpected public inbox privilege'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
  if exists(select from public.cms_inquiries) then raise exception 'Non-staff inbox access'; end if;
  if has_column_privilege(current_user,'public.cms_inquiries','message','update') then raise exception 'Message can be rewritten'; end if;
end $$;
rollback;
