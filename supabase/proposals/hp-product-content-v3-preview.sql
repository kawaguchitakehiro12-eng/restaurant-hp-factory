-- New actor-authorized wrapper. Existing SQL007 / save v1/v2 are not replaced.
begin;
create function public.hp_content_validate_v3(p_site text,p_body jsonb)
returns void language plpgsql security invoker set search_path=''as $$declare p jsonb:=p_body->'product';value text;parts text[];ready_ids text[];begin
 if jsonb_typeof(p_body->'basicInfo')is distinct from'object'or jsonb_typeof(p_body->'photos')is distinct from'object'or jsonb_typeof(p_body->'menus')is distinct from'array'or jsonb_typeof(p_body->'topics')is distinct from'array'or jsonb_array_length(p_body->'menus')>200 or jsonb_array_length(p_body->'topics')>100 then raise sqlstate '22023';end if;
 if p is not null then
  if jsonb_typeof(p)is distinct from'object'or p->>'version'is distinct from'1'or not(p ?& array['visibility','chef','categories','recommendedIds','menuDetails','newsDetails','heroPhotos','conceptPhotos','spacePhotos'])or(p-array['version','visibility','chef','categories','recommendedIds','menuDetails','newsDetails','heroPhotos','conceptPhotos','spacePhotos'])<>'{}'then raise sqlstate '22023';end if;
  if jsonb_array_length(p->'categories')>20 or jsonb_array_length(p->'recommendedIds')>6 or jsonb_array_length(p->'heroPhotos')>5 or jsonb_array_length(p->'conceptPhotos')>3 or jsonb_array_length(p->'spacePhotos')>10 then raise sqlstate '22023';end if;
  if exists(select 1 from jsonb_array_elements_text(p->'recommendedIds')id where not exists(select 1 from jsonb_array_elements(p_body->'menus')m where m->>'id'=id))then raise sqlstate '22023';end if;
 end if;
 select coalesce(array_agg(v->>'id'),'{}')into ready_ids from public.hp_product_image_catalog c,jsonb_array_elements(c.document->'images')img,jsonb_array_elements(img->'variants')v where c.site_id=p_site and img->>'state'='ready';
 for value in select x#>>'{}'from jsonb_path_query(p_body,'$.** ? (@.type() == "string")')x loop
  if value~'^https?://[^/]+/v1/'then
   parts:=regexp_match(value,'^https://[^/]+/v1/([a-zA-Z0-9_-]+)/([a-zA-Z0-9_-]+)\.webp$');
   if parts is null or parts[1]<>p_site or not(parts[2]=any(ready_ids))then raise sqlstate '42501'using message='Managed image owner/readiness mismatch';end if;
  end if;
 end loop;
end;$$;
create function public.save_hp_content_delta_v3(p_actor uuid,p_id text,p_expected_updated_at timestamptz,p_site_patch jsonb,p_content_patch jsonb)
returns jsonb language plpgsql security invoker set search_path=''as $$
declare r text;site public.demo_sites;c public.sales_contracts;original jsonb;body jsonb;item record;revision timestamptz;begin
 select * into site from public.demo_sites where id=p_id for update;
 r:=public.sales_authorize_v2(p_actor,p_id);
 if jsonb_typeof(p_site_patch)is distinct from'object'or jsonb_typeof(p_content_patch)is distinct from'object'then raise sqlstate '22023';end if;
 if r='customer'then
  if p_site_patch<>'{}'or site.site_contract_status<>'contracted'or site.publish_status='suspended'or p_content_patch?'importedPhotos'then raise sqlstate '42501';end if;
  -- Keep the existing suspended-save restriction. Its business-policy change is a separate release item.
  select * into c from public.sales_contracts where site_id=p_id order by created_at desc limit 1;
  if c.state in('pending','ended','cancelled')or(c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone'Asia/Tokyo')then raise sqlstate '42501';end if;
 elsif r='staff'and(p_site_patch-array['store_name','address','phone','email','contact_person_name','sales_memo','last_updated_at'])<>'{}'then raise sqlstate '42501';end if;
 select content,updated_at into original,revision from public.store_content where site_id=p_id for update;
 if not found or p_expected_updated_at is null or revision is distinct from p_expected_updated_at then raise sqlstate 'PT409';end if;
 body:=original;
 for item in select key,value from jsonb_each(p_content_patch)loop
  if item.key not in('basicInfo','photos','menus','topics','importedPhotos','product')or jsonb_typeof(item.value)is distinct from'object'then raise sqlstate '22023';end if;
  if item.value='{"remove":true}'::jsonb and item.key='importedPhotos'then body:=body-item.key;
  elsif item.value?'value'and(select count(*)from jsonb_object_keys(item.value))=1 then body:=jsonb_set(body,array[item.key],public.operator_expand_images_v2(item.value->'value',jsonb_build_object('content',original)),true);
  else raise sqlstate '22023';end if;
 end loop;
 perform public.hp_content_validate_v3(p_id,body);
 -- Reuse atomic, photo-differential saving + lightweight image-hashed receipt, in this transaction.
 body:=public.save_operator_demo_delta_v2(p_id,p_expected_updated_at,p_site_patch,p_content_patch);
 if r='customer'and c.ended_on is not null and clock_timestamp()>=(c.ended_on+1)::timestamp at time zone'Asia/Tokyo'then raise sqlstate '42501';end if;
 return body;
end;$$;
create function public.hp_content_guard_v3()returns trigger language plpgsql security invoker set search_path=''as $$begin
 if new.content?'product'then perform public.hp_content_validate_v3(new.site_id,new.content);end if;return new;
end;$$;
create trigger hp_content_validated_v3 before insert or update of content on public.store_content for each row execute function public.hp_content_guard_v3();
revoke all on function public.hp_content_validate_v3(text,jsonb),public.save_hp_content_delta_v3(uuid,text,timestamptz,jsonb,jsonb)from public,anon,authenticated;
grant execute on function public.hp_content_validate_v3(text,jsonb),public.save_hp_content_delta_v3(uuid,text,timestamptz,jsonb,jsonb)to service_role;
revoke all on function public.hp_content_guard_v3()from public,anon,authenticated;
grant execute on function public.hp_content_guard_v3()to service_role;
commit;
