-- Owner-only bounded metadata source. No contractor, terms, content or image payloads.
begin;
create function public.sales_retention_source_v1(p_actor uuid,p_from date,p_until date)
returns jsonb language plpgsql security invoker set search_path='' as $$declare rows jsonb;begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')then raise sqlstate '42501';end if;
 if p_from is null or p_until is null or p_until<=p_from or p_until>p_from+3660 then raise sqlstate '22023';end if;
 select coalesce(jsonb_agg(x order by id),'[]')into rows from(
 select c.id,c.site_id as "hpId",c.state,c.start_on as "startOn",c.ended_on as "endOn",c.end_kind as "endKind",e.created_at as "establishedAt"
 from public.sales_contracts c left join public.sales_contract_evidence e on e.contract_id=c.id
 where c.state<>'pending'and c.start_on<p_until and(c.ended_on is null or c.ended_on>=p_from)
 order by c.id limit 10001)x;
 return jsonb_build_object('role','owner','complete',jsonb_array_length(rows)<=10000,'items',case when jsonb_array_length(rows)>10000 then '[]'::jsonb else rows end);
end;$$;
revoke all on function public.sales_retention_source_v1(uuid,date,date)from public,anon,authenticated;
grant execute on function public.sales_retention_source_v1(uuid,date,date)to service_role;
commit;
