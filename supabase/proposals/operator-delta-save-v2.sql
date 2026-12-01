-- Approved for mesexqltlpybptifwsox Preview only. Never automatically apply to Production.
-- Additive functions only; no existing RPC, table, policy or data migration changes.
begin;
create function public.operator_image_receipt_v2(p_value jsonb,p_depth integer default 0)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare result jsonb; item record;
begin
 if p_depth>20 then raise sqlstate '22023' using message='Receipt depth';end if;
 if jsonb_typeof(p_value)='string' and (p_value#>>'{}') ~ '^data:image/(png|jpeg|webp|gif);base64,' then
  return jsonb_build_object('$imageSha256',encode(sha256(convert_to(p_value#>>'{}','UTF8')),'hex'));
 elsif jsonb_typeof(p_value)='array' then
  result:='[]';for item in select value from jsonb_array_elements(p_value) loop result:=result||jsonb_build_array(public.operator_image_receipt_v2(item.value,p_depth+1));end loop;return result;
 elsif jsonb_typeof(p_value)='object' then
  result:='{}';for item in select key,value from jsonb_each(p_value) loop result:=result||jsonb_build_object(item.key,public.operator_image_receipt_v2(item.value,p_depth+1));end loop;return result;
 end if;
 return p_value;
end;$$;

create function public.operator_expand_images_v2(p_value jsonb,p_base jsonb,p_depth integer default 0)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare result jsonb; item record; path text[]; reference jsonb;
begin
 if p_depth>20 then raise sqlstate '22023' using message='Patch depth';end if;
 if jsonb_typeof(p_value)='object' then
  if p_value?'$savedImage' then
   if (select count(*) from jsonb_object_keys(p_value))<>1 or jsonb_typeof(p_value->'$savedImage') is distinct from 'array' then raise sqlstate '22023' using message='Invalid image reference';end if;
   if jsonb_array_length(p_value->'$savedImage') not between 3 and 7 or exists(select 1 from jsonb_array_elements(p_value->'$savedImage') v where jsonb_typeof(v)<>'string' or v#>>'{}' in('__proto__','prototype','constructor')) then raise sqlstate '22023' using message='Invalid image path';end if;
   select array_agg(value order by ordinality) into path from jsonb_array_elements_text(p_value->'$savedImage') with ordinality;
   if path[1]<>'content' then raise sqlstate '42501' using message='Image scope';end if;
   reference:=p_base#>path;
   if jsonb_typeof(reference) is distinct from 'string' or (reference#>>'{}') !~ '^data:image/(png|jpeg|webp|gif);base64,' then raise sqlstate '22023' using message='Missing scoped image';end if;
   return reference;
  end if;
  result:='{}';for item in select key,value from jsonb_each(p_value) loop
   if item.key in('__proto__','prototype','constructor','$imageSha256') then raise sqlstate '22023' using message='Invalid patch key';end if;
   result:=result||jsonb_build_object(item.key,public.operator_expand_images_v2(item.value,p_base,p_depth+1));
  end loop;
 elsif jsonb_typeof(p_value)='array' then
  result:='[]';for item in select value from jsonb_array_elements(p_value) loop result:=result||jsonb_build_array(public.operator_expand_images_v2(item.value,p_base,p_depth+1));end loop;
 else result:=p_value;
 end if;
 if octet_length(result::text)>8000000 then raise sqlstate '22023' using message='Expanded patch limit';end if;
 return result;
end;$$;

-- Same legacy reference ledger as photo-sync.ts. No object-storage deletion.
create function public.operator_photo_rows_v2(p_id text,p_content jsonb)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare result jsonb:='[]'; slot text; item jsonb; photo_id text; url text;
begin
 foreach slot in array array['hero','interior','food','exterior'] loop
  url:=p_content#>>array['photos',slot];if coalesce(url,'')<>'' then result:=result||jsonb_build_array(jsonb_build_object('id',p_id||'-'||slot,'site_id',p_id,'slot',slot,'url',url,'storage_path',null,'alt','','caption','','sort_order',0,'menu_item_id',null));end if;
 end loop;
 for item in select value from jsonb_array_elements(coalesce(p_content#>'{photos,gallery}','[]')) loop
  if coalesce(item->>'url','')='' then continue;end if;
  photo_id:=coalesce(nullif(item->>'id',''),p_id||'-gallery-'||coalesce(item->>'sortOrder','0'));
  result:=result||jsonb_build_array(jsonb_build_object('id',photo_id,'site_id',p_id,'slot','gallery','url',item->>'url','storage_path',null,'alt',coalesce(item->>'alt',''),'caption',coalesce(item->>'caption',''),'sort_order',coalesce((item->>'sortOrder')::integer,0),'menu_item_id',null));
 end loop;
 for item in select value from jsonb_array_elements(coalesce(p_content->'menus','[]')) loop
  if coalesce(item->>'imageUrl','')='' then continue;end if;
  result:=result||jsonb_build_array(jsonb_build_object('id',p_id||'-menu-'||(item->>'id'),'site_id',p_id,'slot','menu','url',item->>'imageUrl','storage_path',null,'alt',coalesce(item->>'name',''),'caption',coalesce(item->>'description',''),'sort_order',coalesce((item->>'sortOrder')::integer,0),'menu_item_id',item->>'id'));
 end loop;
 return result;
end;$$;

create function public.read_operator_save_v2(p_id text)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select jsonb_build_object('site',to_jsonb(s)-'initial_password','content',public.operator_image_receipt_v2(c.content),'revision',c.updated_at)
 from public.demo_sites s join public.store_content c on c.site_id=s.id where s.id=p_id
$$;

create function public.save_operator_demo_delta_v2(p_id text,p_expected_updated_at timestamptz,p_site_patch jsonb,p_content_patch jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare old public.demo_sites; candidate public.demo_sites; body jsonb; original jsonb; revision timestamptz; item record; expanded jsonb; setters text; before_photos jsonb; after_photos jsonb; new_photo jsonb; old_photo jsonb;
begin
 if p_id is null or length(p_id) not between 1 and 200 or p_expected_updated_at is null or jsonb_typeof(p_site_patch) is distinct from 'object' or jsonb_typeof(p_content_patch) is distinct from 'object' or octet_length(p_site_patch::text)>100000 or octet_length(p_content_patch::text)>4000000 then raise sqlstate '22023' using message='Invalid delta';end if;
 if exists(select 1 from jsonb_object_keys(p_site_patch) k where k not in('store_name','store_slug','business_type','source_url','address','template_id','template_type','prospect_name','contact_person_name','phone','email','sales_status','sales_memo','site_contract_status','is_newly_created','last_updated_at')) then raise sqlstate '42501' using message='Protected site field';end if;
 select * into old from public.demo_sites where id=p_id for update;
 if not found then raise sqlstate 'PT409' using message='Site not found';end if;
 select content,updated_at into original,revision from public.store_content where site_id=p_id for update;
 if not found or revision is distinct from p_expected_updated_at then raise sqlstate 'PT409' using message='Concurrent save';end if;
 candidate:=jsonb_populate_record(old,p_site_patch);
 if (candidate.site_contract_status is distinct from old.site_contract_status and not(old.site_contract_status='demo' and candidate.site_contract_status='lost')) or(old.site_contract_status in('contracted','suspended') and candidate.sales_status is distinct from old.sales_status) then raise sqlstate 'PT409' using message='Contract state changed';end if;
 body:=original;
 for item in select key,value from jsonb_each(p_content_patch) loop
  if item.key not in('basicInfo','photos','menus','topics','importedPhotos','product') or jsonb_typeof(item.value) is distinct from 'object' or (select count(*) from jsonb_object_keys(item.value))<>1 then raise sqlstate '22023' using message='Invalid content group';end if;
  if item.value='{"remove":true}'::jsonb and item.key='importedPhotos' then body:=body-item.key;
  elsif item.value?'value' then expanded:=public.operator_expand_images_v2(item.value->'value',jsonb_build_object('content',original));body:=jsonb_set(body,array[item.key],expanded,true);
  else raise sqlstate '22023' using message='Invalid content action';end if;
 end loop;
 if octet_length(body::text)>8000000 or jsonb_typeof(body->'basicInfo') is distinct from 'object' or jsonb_typeof(body->'photos') is distinct from 'object' or jsonb_typeof(body->'menus') is distinct from 'array' or jsonb_typeof(body->'topics') is distinct from 'array' then raise sqlstate '22023' using message='Invalid expanded content';end if;
 -- Only edited metadata columns are included in the SQL SET list.
 select string_agg(format('%I=v.%I',key,key),',' order by key) into setters from jsonb_object_keys(p_site_patch) key;
 if setters is not null then execute 'update public.demo_sites s set '||setters||' from jsonb_populate_record(null::public.demo_sites,$1) v where s.id=$2' using to_jsonb(candidate),p_id;end if;
 if p_content_patch?'photos' or p_content_patch?'menus' then
  before_photos:=public.operator_photo_rows_v2(p_id,original);after_photos:=public.operator_photo_rows_v2(p_id,body);
  if (select count(*) from jsonb_array_elements(after_photos))<>(select count(distinct v->>'id') from jsonb_array_elements(after_photos) v) then raise sqlstate '22023' using message='Duplicate photo reference';end if;
  for new_photo in select v from jsonb_array_elements(after_photos) v loop
   select v into old_photo from jsonb_array_elements(before_photos) v where v->>'id'=new_photo->>'id';
   -- Text-only edits must not re-register existing photographs or transmit them.
   if (old_photo-'alt'-'caption') is not distinct from (new_photo-'alt'-'caption') then continue;end if;
   if exists(select 1 from public.photos where id=new_photo->>'id' and site_id<>p_id) then raise sqlstate '42501' using message='Photo owner mismatch';end if;
   insert into public.photos(id,site_id,slot,url,storage_path,alt,caption,sort_order,menu_item_id)
    select id,site_id,slot,url,storage_path,alt,caption,sort_order,menu_item_id from jsonb_populate_record(null::public.photos,new_photo)
    on conflict(id)do update set slot=excluded.slot,url=excluded.url,storage_path=excluded.storage_path,alt=excluded.alt,caption=excluded.caption,sort_order=excluded.sort_order,menu_item_id=excluded.menu_item_id where public.photos.site_id=p_id;
   if not found then raise sqlstate '42501' using message='Photo owner changed';end if;
  end loop;
  delete from public.photos p where p.site_id=p_id and exists(select 1 from jsonb_array_elements(before_photos) v where v->>'id'=p.id) and not exists(select 1 from jsonb_array_elements(after_photos) v where v->>'id'=p.id);
 end if;
 -- Preserve JSON keys not edited; monotonically advance even for metadata-only saves.
 if body is distinct from original then update public.store_content set content=body,updated_at=greatest(clock_timestamp(),revision+interval '1 microsecond') where site_id=p_id;
 else update public.store_content set updated_at=greatest(clock_timestamp(),revision+interval '1 microsecond') where site_id=p_id;end if;
 return public.read_operator_save_v2(p_id);
end;$$;

revoke all on function public.operator_image_receipt_v2(jsonb,integer),public.operator_expand_images_v2(jsonb,jsonb,integer),public.operator_photo_rows_v2(text,jsonb),public.read_operator_save_v2(text),public.save_operator_demo_delta_v2(text,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.operator_image_receipt_v2(jsonb,integer),public.operator_expand_images_v2(jsonb,jsonb,integer),public.operator_photo_rows_v2(text,jsonb),public.read_operator_save_v2(text),public.save_operator_demo_delta_v2(text,timestamptz,jsonb,jsonb) to service_role;
commit;
