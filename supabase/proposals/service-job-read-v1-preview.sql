-- Owner-only bounded reminder dedupe metadata for canonical HP job planning. No row writes.
begin;
create function public.sales_job_reminders_v1(p_actor uuid,p_site text)returns jsonb language plpgsql security invoker set search_path=''as $$declare result jsonb;begin
 perform public.sales_authorize_v2(p_actor,p_site,true);
 select coalesce(jsonb_agg(m.dedupe_key),'[]')into result from public.sales_mail_outbox m join public.sales_contracts c on c.site_id=m.site_id and m.dedupe_key='contract:'||c.id||':reminder:'||c.reminder_on where c.site_id=p_site and c.state='active'and c.reminder_on is not null;
 return result;
end;$$;
revoke all on function public.sales_job_reminders_v1(uuid,text)from public,anon,authenticated;
grant execute on function public.sales_job_reminders_v1(uuid,text)to service_role;
commit;
