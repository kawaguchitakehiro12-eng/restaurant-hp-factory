-- Apply after demo-share-regenerate-v1-preview.sql.
begin;

create function public.create_or_reuse_demo_share_v1(
  p_site text, p_share_id text, p_token text, p_expires_at timestamptz
)
returns public.demo_shares
language plpgsql
security invoker
set search_path = ''
as $$
declare
  issued_at timestamptz;
  share public.demo_shares;
begin
  -- Use the same site lock as explicit regeneration.
  perform 1 from public.demo_sites where id = p_site for update;
  if not found then
    raise sqlstate 'PT404';
  end if;
  issued_at := clock_timestamp();

  select * into share from public.demo_shares
  where demo_site_id = p_site and is_active
    and least(expires_at, created_at + interval '168 hours') > issued_at
  order by created_at desc, id desc
  limit 1;
  if found then
    return share;
  end if;

  if p_share_id is null or p_token is null or p_expires_at is null
     or p_expires_at <= issued_at then
    raise sqlstate '22023';
  end if;
  insert into public.demo_shares (
    id, demo_site_id, share_token, is_active, expires_at, created_at, updated_at
  ) values (
    p_share_id, p_site, p_token, true,
    least(p_expires_at, issued_at + interval '168 hours'), issued_at, issued_at
  )
  returning * into share;
  return share;
end;
$$;

revoke all on function public.create_or_reuse_demo_share_v1(text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.create_or_reuse_demo_share_v1(text, text, text, timestamptz)
  to service_role;

commit;
