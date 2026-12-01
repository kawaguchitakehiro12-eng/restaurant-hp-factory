-- Native signed-in support; Preview only. No legacy commerce writes or actual message delivery.
begin;
create table public.sales_support_tickets(
 id uuid primary key,site_id text not null references public.demo_sites(id),customer_id text not null references public.customers(id),created_by uuid not null,
 category text not null check(category in('system','appearance','login','contract','billing','security')),
 subject text not null check(length(btrim(subject))between 1 and 200),state text not null default 'open'check(state in('open','in_progress','waiting_customer','closed')),
 revision bigint not null default 1 check(revision>0),created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp()
);
create index sales_support_site_v1 on public.sales_support_tickets(site_id,created_at desc,id desc);
create table public.sales_support_messages(
 id uuid primary key,ticket_id uuid not null references public.sales_support_tickets(id),actor_id uuid not null,actor_role text not null check(actor_role in('customer','owner','staff')),
 body text not null check(length(body)between 1 and 4000),attachments jsonb not null default '[]'check(jsonb_typeof(attachments)='array'and jsonb_array_length(attachments)<=3),created_at timestamptz not null default clock_timestamp()
);
create index sales_support_messages_v1 on public.sales_support_messages(ticket_id,created_at desc,id desc);
alter table public.sales_support_tickets enable row level security;
alter table public.sales_support_messages enable row level security;
revoke all on public.sales_support_tickets,public.sales_support_messages from public,anon,authenticated;
grant select,insert,update on public.sales_support_tickets to service_role;
grant select,insert on public.sales_support_messages to service_role;
create trigger sales_support_messages_immutable_v1 before update or delete on public.sales_support_messages for each row execute function public.sales_append_only_v2();
create function public.sales_support_ticket_guard_v1()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if tg_op='DELETE'then raise sqlstate '42501';end if;
 if(old.id,old.site_id,old.customer_id,old.created_by,old.category,old.subject,old.created_at)is distinct from(new.id,new.site_id,new.customer_id,new.created_by,new.category,new.subject,new.created_at)or new.revision<>old.revision+1 then raise sqlstate 'PT409';end if;return new;
end;$$;
create trigger sales_support_ticket_guard_v1 before update or delete on public.sales_support_tickets for each row execute function public.sales_support_ticket_guard_v1();
create function public.sales_support_read_v1(p_actor uuid,p_site text,p_ticket uuid default null,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare role text;account text;t public.sales_support_tickets;rows jsonb;last_row jsonb;page_size integer;begin
 role:=public.sales_authorize_v2(p_actor,p_site);select customer_id into account from public.demo_sites where id=p_site;
 if(p_before is null)<>(p_before_id is null)then raise sqlstate '22023';end if;
 if p_ticket is null then
  page_size:=20;
  select coalesce(jsonb_agg(x order by "createdAt"desc,id desc),'[]')into rows from(select id,category,subject,state,revision,created_at as "createdAt",updated_at as "updatedAt"from public.sales_support_tickets where site_id=p_site and(role='owner'or customer_id=account)and(p_before is null or(created_at,id)<(p_before,p_before_id))order by created_at desc,id desc limit 21)x;
 else
  page_size:=50;select * into t from public.sales_support_tickets where id=p_ticket and site_id=p_site;
  if not found or(role<>'owner'and t.customer_id is distinct from account)then raise sqlstate '42501';end if;
  select coalesce(jsonb_agg(x order by "createdAt"desc,id desc),'[]')into rows from(select id,actor_role as role,body,created_at as "createdAt"from public.sales_support_messages where ticket_id=t.id and(p_before is null or(created_at,id)<(p_before,p_before_id))order by created_at desc,id desc limit 51)x;
 end if;
 if jsonb_array_length(rows)>page_size then last_row:=rows->(page_size-1);end if;
 return jsonb_build_object('siteId',p_site,'role',role,'ticket',case when t.id is not null then jsonb_build_object('id',t.id,'category',t.category,'subject',t.subject,'state',t.state,'revision',t.revision,'createdAt',t.created_at,'updatedAt',t.updated_at)else null end,'items',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(rows)with ordinality as a(value,ordinal)where ordinal<=page_size),'next',case when last_row is not null then jsonb_build_object('before',last_row->>'createdAt','id',last_row->>'id')else null end);
end;$$;
create function public.sales_support_write_v1(p_actor uuid,p_site text,p_action text,p_data jsonb,p_request uuid,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare role text;account text;t public.sales_support_tickets;prior public.sales_actions;h text;result jsonb;before_state text;begin
 role:=public.sales_authorize_v2(p_actor,p_site);
 if p_action is null or p_action not in('create','reply','state')or p_request is null or p_data is null or jsonb_typeof(p_data)<>'object'or octet_length(p_data::text)>20000 then raise sqlstate '22023';end if;
 perform 1 from public.demo_sites where id=p_site for update;
 role:=public.sales_authorize_v2(p_actor,p_site);select customer_id into account from public.demo_sites where id=p_site;
 if p_action='create'and role<>'customer'or p_action='state'and role='customer'then raise sqlstate '42501';end if;
 h:=encode(sha256(convert_to(jsonb_build_array('support_v1',p_actor,p_site,p_action,p_data,p_revision)::text,'UTF8')),'hex');
 select * into prior from public.sales_actions where id=p_request;
 if found then if prior.actor_id<>p_actor or prior.site_id<>p_site or prior.hash<>h then raise sqlstate 'PT409';end if;return prior.result||'{"replayed":true}';end if;
 if p_action='create'then
  if(p_data-array['category','subject','body'])<>'{}'or jsonb_typeof(p_data->'category')is distinct from'string'or p_data->>'category'not in('system','appearance','login','contract','billing','security')or jsonb_typeof(p_data->'subject')is distinct from'string'or length(btrim(p_data->>'subject'))not between 1 and 200 or length(p_data->>'subject')>200 or p_revision is not null then raise sqlstate '22023';end if;
 else
  if(p_data-(case when p_action='reply'then array['ticketId','body']else array['ticketId','state']end))<>'{}'or coalesce(p_data->>'ticketId','')!~'^[a-f0-9A-F]{8}(-[a-f0-9A-F]{4}){3}-[a-f0-9A-F]{12}$'then raise sqlstate '22023';end if;
  select * into t from public.sales_support_tickets where id=(p_data->>'ticketId')::uuid and site_id=p_site for update;
  if not found or(role<>'owner'and t.customer_id is distinct from account)then raise sqlstate '42501';end if;
  if p_revision is null or p_revision<>t.revision then raise sqlstate 'PT409';end if;before_state:=t.state;
 end if;
 if p_action in('create','reply')and(jsonb_typeof(p_data->'body')is distinct from'string'or length(btrim(p_data->>'body'))=0 or length(p_data->>'body')>4000)then raise sqlstate '22023';end if;
 if p_action='create'then
  insert into public.sales_support_tickets(id,site_id,customer_id,created_by,category,subject)values(p_request,p_site,account,p_actor,p_data->>'category',btrim(p_data->>'subject'))returning * into t;
 elsif p_action='reply'then
  update public.sales_support_tickets set state=case when role='customer'then'open'else'waiting_customer'end,revision=revision+1,updated_at=clock_timestamp()where id=t.id returning * into t;
 else
  if jsonb_typeof(p_data->'state')is distinct from'string'or p_data->>'state'not in('open','in_progress','waiting_customer','closed')then raise sqlstate '22023';end if;
  update public.sales_support_tickets set state=p_data->>'state',revision=revision+1,updated_at=clock_timestamp()where id=t.id returning * into t;
 end if;
 if p_action in('create','reply')then insert into public.sales_support_messages(id,ticket_id,actor_id,actor_role,body)values(p_request,t.id,p_actor,role,p_data->>'body');end if;
 if p_action='create'or(p_action='reply'and role<>'customer')then
  insert into public.sales_mail_outbox(site_id,kind,dedupe_key,payload)values(p_site,case when p_action='create'then'new_inquiry'else'support_reply'end,'support:'||p_request,jsonb_build_object('ticketId',t.id,'messageId',p_request,'testOnly',true));
 end if;
 result:=jsonb_build_object('saved',true,'requestId',p_request,'ticketId',t.id,'revision',t.revision,'replayed',false);
 insert into public.sales_actions(id,actor_id,site_id,hash,result)values(p_request,p_actor,p_site,h,result);
 insert into public.sales_audit(actor_id,site_id,action,details)values(p_actor,p_site,'support_'||p_action,jsonb_build_object('ticketId',t.id,'previousState',before_state,'state',t.state,'requestId',p_request));return result;
end;$$;
revoke all on function public.sales_support_ticket_guard_v1(),public.sales_support_read_v1(uuid,text,uuid,timestamptz,uuid),public.sales_support_write_v1(uuid,text,text,jsonb,uuid,bigint)from public,anon,authenticated;
grant execute on function public.sales_support_ticket_guard_v1(),public.sales_support_read_v1(uuid,text,uuid,timestamptz,uuid),public.sales_support_write_v1(uuid,text,text,jsonb,uuid,bigint)to service_role;
commit;
