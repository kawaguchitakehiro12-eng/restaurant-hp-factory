-- Preview rollout for atomic demo share regeneration.
begin;

create function public.regenerate_demo_share_v1(
  p_site text, p_share_id text, p_token text, p_expires_at timestamptz
)
returns public.demo_shares
language plpgsql
security invoker
set search_path = ''
as $$
declare
  issued_at timestamptz := clock_timestamp();
  new_share public.demo_shares;
begin
  perform 1 from public.demo_sites where id = p_site for update;
  if not found then
    raise sqlstate 'PT404';
  end if;
  if p_share_id is null or p_token is null or p_expires_at is null
     or p_expires_at <= issued_at then
    raise sqlstate '22023';
  end if;

  update public.demo_shares
  set is_active = false, updated_at = issued_at
  where demo_site_id = p_site and is_active;

  insert into public.demo_shares (
    id, demo_site_id, share_token, is_active, expires_at, created_at, updated_at
  ) values (
    p_share_id, p_site, p_token, true,
    least(p_expires_at, issued_at + interval '168 hours'), issued_at, issued_at
  )
  returning * into new_share;

  return new_share;
end;
$$;

revoke all on function public.regenerate_demo_share_v1(text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.regenerate_demo_share_v1(text, text, text, timestamptz)
  to service_role;

commit;
