begin;
create table saku_ledger_private.guest_support_v1(
 id uuid primary key,
 email text not null,
 subject text not null,
 body text not null,
 pictures text[] not null,
 fingerprint bytea not null,
 created_at timestamptz not null default statement_timestamp()
);
create index guest_support_recent_v1 on saku_ledger_private.guest_support_v1(created_at desc,id desc);
alter table saku_ledger_private.guest_support_v1 enable row level security;
revoke all on saku_ledger_private.guest_support_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.guest_support_v1 to service_role;
create trigger guest_support_immutable_v1 before update or delete on saku_ledger_private.guest_support_v1
 for each row execute function public.sales_append_only_v2();

create function public.sales_guest_support_submit_v1(p_id uuid,p_email text,p_subject text,p_body text,p_pictures text[])
returns boolean language plpgsql security invoker set search_path='' as $$
declare prior bytea; fingerprint bytea;
begin
 if p_id is null or p_email is null or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.]invalid$'
  or length(btrim(coalesce(p_subject,''))) not between 1 and 200 or length(btrim(coalesce(p_body,''))) not between 1 and 4000
  or p_pictures is null or cardinality(p_pictures)>3 or coalesce(array_ndims(p_pictures),1)<>1
  or exists(select 1 from unnest(p_pictures) as a(v) where v is null or length(v)>200000
   or v !~ '^UklGR[A-Za-z0-9+/]+={0,2}$' or substring(decode(v,'base64') from 9 for 4)<>convert_to('WEBP','UTF8'))
 then raise sqlstate '22023';end if;
 fingerprint:=sha256(convert_to(jsonb_build_array(p_email,p_subject,p_body,p_pictures)::text,'UTF8'));
 perform pg_advisory_xact_lock(732619,1);
 select g.fingerprint into prior from saku_ledger_private.guest_support_v1 g where g.id=p_id;
 if found then
  if prior<>fingerprint then raise sqlstate 'PT409';end if;
  return true;
 end if;
 if (select count(*) from saku_ledger_private.guest_support_v1)>=40
  or (select count(*) from saku_ledger_private.guest_support_v1 where created_at>statement_timestamp()-interval'1 hour')>=12
  or (select count(*) from saku_ledger_private.guest_support_v1 where email=p_email and created_at>statement_timestamp()-interval'1 hour')>=3
 then raise sqlstate 'PT429';end if;
 insert into saku_ledger_private.guest_support_v1(id,email,subject,body,pictures,fingerprint)
 values(p_id,p_email,p_subject,p_body,p_pictures,fingerprint);
 return true;
end;$$;

create function public.sales_guest_support_owner_v1(p_actor uuid,p_id uuid default null,p_picture integer default null,
 p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and role='owner' and active) then raise sqlstate '42501';end if;
 if (p_before is null)<>(p_before_id is null) or (p_id is not null and p_before is not null)
  or (p_picture is not null and (p_id is null or p_picture not between 1 and 3)) then raise sqlstate '22023';end if;
 if p_picture is not null then
  return (select to_jsonb(pictures[p_picture]) from saku_ledger_private.guest_support_v1 where id=p_id);
 elsif p_id is not null then
  return (select jsonb_build_object('id',id,'email',email,'subject',subject,'body',body,'createdAt',created_at,
   'pictureCount',cardinality(pictures)) from saku_ledger_private.guest_support_v1 where id=p_id);
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(list) order by "createdAt" desc,id desc),'[]'::jsonb) from (
  select id,subject,created_at "createdAt" from saku_ledger_private.guest_support_v1
  where p_before is null or (created_at,id)<(p_before,p_before_id) order by created_at desc,id desc limit 20
 ) list);
end;$$;

revoke all on function public.sales_guest_support_submit_v1(uuid,text,text,text,text[]),
 public.sales_guest_support_owner_v1(uuid,uuid,integer,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.sales_guest_support_submit_v1(uuid,text,text,text,text[]),
 public.sales_guest_support_owner_v1(uuid,uuid,integer,timestamptz,uuid) to service_role;
commit;
