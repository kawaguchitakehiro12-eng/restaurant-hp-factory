begin;
create table public.customer_email_change_v1(
 id uuid primary key, actor_id uuid not null, customer_id text not null references public.customers(id),
 previous_email text not null, next_email text not null,
 state text not null default 'pending' check(state in ('pending','complete')),
 requested_at timestamptz not null default clock_timestamp(), confirmed_at timestamptz
);
create unique index customer_email_change_pending_v1 on public.customer_email_change_v1(actor_id) where state='pending';
alter table public.customer_email_change_v1 enable row level security;
revoke all on public.customer_email_change_v1 from public,anon,authenticated;
grant select,insert,update on public.customer_email_change_v1 to service_role;
create function public.customer_email_change_v1(p_actor uuid,p_request uuid,p_action text,p_verified text,p_next text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.customers; r public.customer_email_change_v1;
begin
 if p_actor is null or p_action is null or p_action not in ('prepare','complete') or
    p_verified is null or length(p_verified)>254 or p_verified !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise sqlstate '22023';end if;
 select * into c from public.customers where auth_user_id=p_actor for update;
 if not found then raise sqlstate '42501';end if;
 if p_action='prepare' then
  if p_request is null or p_next is null or length(p_next)>254 or p_next !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or lower(p_next)=lower(p_verified) or lower(c.contact_email)<>lower(p_verified) then raise sqlstate '22023';end if;
  select * into r from public.customer_email_change_v1 where id=p_request;
  if found then
   if r.actor_id<>p_actor or r.next_email<>lower(p_next) then raise sqlstate 'PT409';end if;
   return jsonb_build_object('state',r.state,'replayed',true);
  end if;
  if exists(select 1 from public.customer_email_change_v1 where actor_id=p_actor and state='pending') or
     exists(select 1 from public.customers where lower(contact_email)=lower(p_next)) then raise sqlstate 'PT409';end if;
  insert into public.customer_email_change_v1(id,actor_id,customer_id,previous_email,next_email)
   values(p_request,p_actor,c.id,lower(p_verified),lower(p_next));
  return jsonb_build_object('state','pending','replayed',false);
 end if;
 select * into r from public.customer_email_change_v1 where actor_id=p_actor and customer_id=c.id and state='pending' for update;
 if not found then return jsonb_build_object('state','none');end if;
 if r.next_email<>lower(p_verified) then return jsonb_build_object('state','pending');end if;
 if lower(c.contact_email)<>r.previous_email then raise sqlstate 'PT409';end if;
 update public.customers set contact_email=r.next_email where id=c.id;
 update public.customer_email_change_v1 set state='complete',confirmed_at=clock_timestamp() where id=r.id;
 return jsonb_build_object('state','complete');
end;$$;
revoke all on function public.customer_email_change_v1(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.customer_email_change_v1(uuid,uuid,text,text,text) to service_role;
commit;
