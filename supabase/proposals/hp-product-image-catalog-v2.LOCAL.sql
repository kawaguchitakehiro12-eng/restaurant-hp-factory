-- B: LOCAL VALIDATION ONLY. Preview application requires a separate approval.
-- Depends on approved service-ledger-v2. No migration of old images; no physical delete.
begin;
create table public.hp_product_image_catalog(site_id text primary key references public.demo_sites(id),revision bigint not null default 0,document jsonb not null default '{"revision":0,"images":[]}');
alter table public.hp_product_image_catalog enable row level security;
revoke all on public.hp_product_image_catalog from public,anon,authenticated;
grant select,insert,update on public.hp_product_image_catalog to service_role;
create function public.hp_image_catalog_v2(p_actor uuid,p_site text,p_expected bigint default null,p_next jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare old public.hp_product_image_catalog;img jsonb;v jsonb;bytes bigint:=0;ids text[]:='{}';keys text[]:='{}';fingerprints text[]:='{}';prior jsonb;r text;contract public.sales_contracts;begin
 r:=public.sales_authorize_v2(p_actor,p_site);
 perform 1 from public.demo_sites where id=p_site for update;
 select * into old from public.hp_product_image_catalog where site_id=p_site for update;
 if p_next is null then return coalesce(old.document,'{"revision":0,"images":[]}');end if;
 if r='customer'then
  select * into contract from public.sales_contracts where site_id=p_site order by created_at desc limit 1;
  if contract.state in('pending','ended','cancelled')or(contract.ended_on is not null and clock_timestamp()>=(contract.ended_on+1)::timestamp at time zone'Asia/Tokyo')or not exists(select 1 from public.demo_sites where id=p_site and site_contract_status='contracted')then raise sqlstate '42501';end if;
 end if;
 if p_expected is null or coalesce(old.revision,0)<>p_expected then raise sqlstate 'PT409';end if;
 if p_site!~'^[a-zA-Z0-9_-]{1,100}$'or jsonb_typeof(p_next->'revision')is distinct from'number'or not(p_next ?& array['revision','images'])or jsonb_typeof(p_next)is distinct from'object'or(p_next-array['revision','images'])<>'{}'or jsonb_typeof(p_next->'images')is distinct from'array'or jsonb_array_length(p_next->'images')>500 or(p_next->>'revision')::bigint<>p_expected+1 then raise sqlstate '22023';end if;
 for img in select value from jsonb_array_elements(p_next->'images')loop
  if not(img ?& array['id','fingerprint','state','variants'])or img->>'id'is null or img->>'id'!~'^[a-zA-Z0-9_-]{1,100}$'or img->>'id'=any(ids)or img->>'fingerprint'is null or img->>'fingerprint'!~'^[a-f0-9]{64}$'or img->>'fingerprint'=any(fingerprints)or img->>'state'is null or img->>'state'not in('reserved','ready','review')or(img-array['id','fingerprint','state','variants'])<>'{}'or jsonb_typeof(img->'variants')is distinct from'array'or jsonb_array_length(img->'variants')<>3 then raise sqlstate '22023';end if;
  ids:=array_append(ids,img->>'id');fingerprints:=array_append(fingerprints,img->>'fingerprint');
  if(select count(distinct value->>'name')from jsonb_array_elements(img->'variants'))<>3 then raise sqlstate '22023';end if;
  for v in select value from jsonb_array_elements(img->'variants')loop
   if jsonb_typeof(v->'bytes')is distinct from'number'or jsonb_typeof(v->'width')is distinct from'number'or jsonb_typeof(v->'height')is distinct from'number'or not(v ?& array['name','id','key','hash','bytes','width','height'])or(v-array['name','id','key','hash','bytes','width','height'])<>'{}'or v->>'name'is null or v->>'name'not in('pc','mobile','thumb')or v->>'id'is null or v->>'id'!~'^[a-zA-Z0-9_-]{1,100}$'or v->>'key'is distinct from'sites/'||p_site||'/'||(v->>'id')||'.webp'or v->>'key'=any(keys)or v->>'hash'is null or v->>'hash'!~'^[a-f0-9]{64}$'or(v->>'bytes')::bigint not between 1 and 500000 or(v->>'width')::int not between 1 and (case v->>'name'when'pc'then 2560 when'mobile'then 1280 else 400 end) or(v->>'height')::int not between 1 and (case v->>'name'when'pc'then 2560 when'mobile'then 1280 else 400 end) then raise sqlstate '22023';end if;
   bytes:=bytes+(v->>'bytes')::bigint;keys:=array_append(keys,v->>'key');
  end loop;
  select value into prior from jsonb_array_elements(coalesce(old.document->'images','[]'))where value->>'id'=img->>'id';
  if prior is null and img->>'state'<>'reserved'then raise sqlstate 'PT409';end if;
  if prior is not null and((prior-'state')is distinct from(img-'state')or(prior->>'state'='ready'and img->>'state'<>'ready'))then raise sqlstate 'PT409';end if;
 end loop;
 if bytes>1000000000 or exists(select 1 from jsonb_array_elements(coalesce(old.document->'images','[]'))o where not(o->>'id'=any(ids)))then raise sqlstate 'PT409';end if;
 insert into public.hp_product_image_catalog(site_id,revision,document)values(p_site,p_expected+1,p_next)on conflict(site_id)do update set revision=excluded.revision,document=excluded.document;
 return p_next;
end;$$;
-- Protect product JSON from an old full-document client dropping it. Ordinary legacy saves with no product stay unchanged.
create function public.hp_product_legacy_guard_v2()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if old.content?'product'and not(new.content?'product')then raise sqlstate 'PT409'using message='Product-aware editor required';end if;return new;
end;$$;
create trigger hp_product_preserve_v2 before update on public.store_content for each row execute function public.hp_product_legacy_guard_v2();
revoke all on function public.hp_image_catalog_v2(uuid,text,bigint,jsonb),public.hp_product_legacy_guard_v2()from public,anon,authenticated;
grant execute on function public.hp_image_catalog_v2(uuid,text,bigint,jsonb),public.hp_product_legacy_guard_v2()to service_role;
create function public.save_hp_product_v2(p_actor uuid,p_site text,p_expected timestamptz,p_product jsonb)
returns timestamptz language plpgsql security invoker set search_path=''as $$
declare r text;current public.store_content;contract public.sales_contracts;stamp timestamptz;value text;parts text[];begin
 r:=public.sales_authorize_v2(p_actor,p_site);perform 1 from public.demo_sites where id=p_site for update;
 select * into contract from public.sales_contracts where site_id=p_site order by created_at desc limit 1;
 if r='customer'and(contract.state in('pending','ended','cancelled')or(contract.ended_on is not null and clock_timestamp()>=(contract.ended_on+1)::timestamp at time zone'Asia/Tokyo')or not exists(select 1 from public.demo_sites where id=p_site and site_contract_status='contracted'))then raise sqlstate '42501';end if;
 select * into current from public.store_content where site_id=p_site for update;
 if not found or p_expected is null or current.updated_at is distinct from p_expected then raise sqlstate 'PT409';end if;
 if p_product is null or jsonb_typeof(p_product)is distinct from'object'or p_product->>'version'is distinct from'1'or octet_length(p_product::text)>200000 or not(p_product ?& array['visibility','chef','categories','recommendedIds','menuDetails','newsDetails','heroPhotos','conceptPhotos','spacePhotos'])then raise sqlstate '22023';end if;
 if jsonb_array_length(p_product->'categories')>20 or jsonb_array_length(p_product->'recommendedIds')>6 or jsonb_array_length(p_product->'heroPhotos')>5 or jsonb_array_length(p_product->'conceptPhotos')>3 or jsonb_array_length(p_product->'spacePhotos')>10 or jsonb_array_length(coalesce(current.content->'menus','[]'))>200 or jsonb_array_length(coalesce(current.content->'topics','[]'))>100 then raise sqlstate '22023';end if;
 if exists(select 1 from jsonb_array_elements_text(p_product->'recommendedIds')id where not exists(select 1 from jsonb_array_elements(coalesce(current.content->'menus','[]'))m where m->>'id'=id))then raise sqlstate '22023';end if;
 -- Every managed Worker reference is owned by this HP and is ready; no R2 call is made.
 for value in select x#>>'{}'from jsonb_path_query(p_product,'$.** ? (@.type() == "string")')x loop
  parts:=regexp_match(value,'^https://[^/]+/v1/([a-zA-Z0-9_-]+)/([a-zA-Z0-9_-]+)\.webp$');
  if parts is not null and(parts[1]<>p_site or not exists(select 1 from public.hp_product_image_catalog cat,jsonb_array_elements(cat.document->'images')img,jsonb_array_elements(img->'variants')v where cat.site_id=p_site and img->>'state'='ready'and v->>'id'=parts[2]))then raise sqlstate '42501';end if;
 end loop;
 stamp:=greatest(clock_timestamp(),current.updated_at+interval'1 microsecond');
 update public.store_content set content=jsonb_set(content,'{product}',p_product),updated_at=stamp where site_id=p_site;
 return stamp;
end;$$;
revoke all on function public.save_hp_product_v2(uuid,text,timestamptz,jsonb)from public,anon,authenticated;
grant execute on function public.save_hp_product_v2(uuid,text,timestamptz,jsonb)to service_role;

commit;
