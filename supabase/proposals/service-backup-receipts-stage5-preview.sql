begin;
create table saku_ledger_private.stage5_backup_receipts_v1(
 generation text primary key references saku_ledger_private.stage5_backup_snapshots_v1(generation),
 manifest_sha256 text not null check(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 object_count integer not null check(object_count between 2 and 101),
 ciphertext_bytes integer not null check(ciphertext_bytes between 1 and 34000000),
 verified_at timestamptz not null default statement_timestamp()
);
alter table saku_ledger_private.stage5_backup_receipts_v1 enable row level security;
revoke all on saku_ledger_private.stage5_backup_receipts_v1 from public,anon,authenticated,service_role;
grant select,insert on saku_ledger_private.stage5_backup_receipts_v1 to service_role;

create function public.sales_stage5_backup_receipt_v1(
 p_actor uuid,p_generation text,p_sha256 text,p_object_count integer,p_ciphertext_bytes integer
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.service_staff where user_id=p_actor and active and role='owner')
 then raise sqlstate '42501';end if;
 insert into saku_ledger_private.stage5_backup_receipts_v1(generation,manifest_sha256,object_count,ciphertext_bytes)
 values(p_generation,p_sha256,p_object_count,p_ciphertext_bytes)
 on conflict(generation) do nothing;
 return exists(select 1 from saku_ledger_private.stage5_backup_receipts_v1 where generation=p_generation
  and (manifest_sha256,object_count,ciphertext_bytes)=(p_sha256,p_object_count,p_ciphertext_bytes));
end;
$$;
revoke all on function public.sales_stage5_backup_receipt_v1(uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.sales_stage5_backup_receipt_v1(uuid,text,text,integer,integer) to service_role;
commit;
