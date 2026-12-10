-- The caller must lock the HP before any restore write and recheck these conditions.
begin;
create function saku_ledger_private.recontract_restore_eligibility_v1(
 p_actor uuid,p_site text,p_reauthenticated_at timestamptz,p_session uuid
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.demo_sites; current_contract public.sales_contracts; previous_contract public.sales_contracts; draft_revision timestamptz;
begin
 perform public.sales_fresh_owner_v3(p_actor,p_site,p_reauthenticated_at,p_session);
 select * into s from public.demo_sites where id=p_site;
 if s.id is null or s.site_contract_status<>'contracted' or s.publish_status<>'draft' or s.customer_id is null
    or exists(select from saku_ledger_private.content_retention_tombstones_v1 where site_id=p_site) then
  return jsonb_build_object('eligible',false);
 end if;

 select * into current_contract from public.sales_contracts where site_id=p_site order by created_at desc,id desc limit 1;
 if current_contract.id is null or current_contract.state<>'active' or current_contract.start_on is null
    or current_contract.customer_id is distinct from s.customer_id then
  return jsonb_build_object('eligible',false);
 end if;

 select * into previous_contract from public.sales_contracts where site_id=p_site and id<>current_contract.id order by created_at desc,id desc limit 1;
 if previous_contract.id is null or previous_contract.state<>'ended' or previous_contract.ended_on is null
    or previous_contract.customer_id is distinct from current_contract.customer_id
    or current_contract.start_on<=previous_contract.ended_on
    or current_contract.start_on>=previous_contract.ended_on+91
    or exists(select from public.sales_invoices i where i.site_id=p_site and saku_ledger_private.sales_balance_v2(i.id)>0) then
  return jsonb_build_object('eligible',false);
 end if;

 select updated_at into draft_revision from public.store_content where site_id=p_site;
 if draft_revision is null then return jsonb_build_object('eligible',false);end if;
 return jsonb_build_object('eligible',true,'contractId',current_contract.id,'previousContractId',previous_contract.id,'draftRevision',draft_revision);
end
$$;
revoke all on function saku_ledger_private.recontract_restore_eligibility_v1(uuid,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function saku_ledger_private.recontract_restore_eligibility_v1(uuid,text,timestamptz,uuid) to service_role;
commit;
