-- Scoped operator support inbox; additive read RPC only, no ticket/content changes.
begin;
create function public.sales_support_index_v2(p_actor uuid,p_state text default null,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security invoker set search_path=''as $$declare r text;rows jsonb;last_row jsonb;begin
 select role into r from public.service_staff where user_id=p_actor and active;
 if r is null or r not in('owner','staff')then raise sqlstate '42501';end if;
 if(p_before is null)<>(p_before_id is null)or(p_state is not null and p_state not in('open','in_progress','waiting_customer','closed'))then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x order by "createdAt"desc,id desc),'[]')into rows from(
  select t.id,t.site_id as "siteId",d.store_name as "storeName",t.subject,t.category,t.state,t.revision,t.created_at as "createdAt",t.updated_at as "updatedAt"
  from public.sales_support_tickets t join public.demo_sites d on d.id=t.site_id
  where(r='owner'or(d.current_staff_id=p_actor and t.customer_id=d.customer_id))and(p_state is null or t.state=p_state)and(p_before is null or(t.created_at,t.id)<(p_before,p_before_id))
  order by t.created_at desc,t.id desc limit 21
 )x;
 if jsonb_array_length(rows)>20 then last_row:=rows->19;end if;
 return jsonb_build_object('role',r,'items',(select coalesce(jsonb_agg(value order by ordinal),'[]')from jsonb_array_elements(rows)with ordinality a(value,ordinal)where ordinal<=20),'next',case when last_row is not null then jsonb_build_object('before',last_row->>'createdAt','id',last_row->>'id')else null end);
end;$$;
revoke all on function public.sales_support_index_v2(uuid,text,timestamptz,uuid)from public,anon,authenticated;
grant execute on function public.sales_support_index_v2(uuid,text,timestamptz,uuid)to service_role;
commit;
