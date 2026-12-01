// SQL generator only. Compare DB execution/JSON sizes; not Vercel HTTP latency.
const id=process.argv[2];if(!/^codex-delta-qa-20261201-[a-f0-9]{8}$/.test(id??''))throw Error('SYNTHETIC_ID_REQUIRED');
console.log(`BEGIN;SET LOCAL statement_timeout='15s';SET LOCAL lock_timeout='2s';
DO $$DECLARE method text;kind text;i integer;s public.demo_sites;c jsonb;r timestamptz;patch jsonb;receipt jsonb;started timestamptz;elapsed numeric;req_bytes integer;res_bytes integer;results jsonb:='[]';photo_before text;photo_after text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.demo_sites WHERE id='${id}' AND store_slug='${id}' AND store_name='【架空・技術検証専用】差分保存' AND site_contract_status='demo' AND publish_status='draft' AND customer_id IS NULL) THEN RAISE EXCEPTION 'SYNTHETIC_SCOPE';END IF;
 FOREACH kind IN ARRAY ARRAY['basicInfo','menus'] LOOP
  FOREACH method IN ARRAY ARRAY['existing_v1','delta_v2'] LOOP
   FOR i IN 1..3 LOOP
    SELECT * INTO s FROM public.demo_sites WHERE id='${id}';SELECT content,updated_at INTO c,r FROM public.store_content WHERE site_id=s.id;
    IF kind='basicInfo' THEN patch:=jsonb_build_object('basicInfo',jsonb_build_object('value',(c->'basicInfo')||jsonb_build_object('catchCopy','架空性能検証-'||method||'-'||i)));c:=jsonb_set(c,'{basicInfo}',patch#>'{basicInfo,value}');
    ELSE c:=jsonb_set(c,'{menus,0,description}',to_jsonb('架空メニュー検証-'||method||'-'||i));patch:=jsonb_build_object('menus',jsonb_build_object('value',jsonb_set(c->'menus','{0,imageUrl}','{"$savedImage":["content","menus","0","imageUrl"]}'::jsonb)));END IF;
    SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,xmin::text,created_at,updated_at) ORDER BY id)::text,'[]')) INTO photo_before FROM public.photos WHERE site_id=s.id;
    IF method='existing_v1' THEN
     req_bytes:=octet_length(jsonb_build_object('p_site',to_jsonb(s),'p_content',c,'p_photos',public.operator_photo_rows_v2(s.id,c),'p_create',false,'p_expected_updated_at',r)::text);
     started:=clock_timestamp();PERFORM public.save_operator_demo_v1(to_jsonb(s),c,public.operator_photo_rows_v2(s.id,c),false,r);
     SELECT to_jsonb(d)||jsonb_build_object('store_content',jsonb_build_array(to_jsonb(sc))) INTO receipt FROM public.demo_sites d JOIN public.store_content sc ON sc.site_id=d.id WHERE d.id=s.id;
    ELSE
     req_bytes:=octet_length(jsonb_build_object('p_id',s.id,'p_expected_updated_at',r,'p_site_patch','{}'::jsonb,'p_content_patch',patch)::text);
     started:=clock_timestamp();receipt:=public.save_operator_demo_delta_v2(s.id,r,'{}',patch);
    END IF;
    elapsed:=extract(epoch FROM clock_timestamp()-started)*1000;res_bytes:=octet_length(receipt::text);
    SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,xmin::text,created_at,updated_at) ORDER BY id)::text,'[]')) INTO photo_after FROM public.photos WHERE site_id=s.id;
    IF method='delta_v2' AND photo_before IS DISTINCT FROM photo_after THEN RAISE EXCEPTION 'UNEXPECTED_PHOTO_WRITE';END IF;
    IF (SELECT content#>>'{syntheticPreserve,marker}' FROM public.store_content WHERE site_id=s.id)<>'DO_NOT_REMOVE' THEN RAISE EXCEPTION 'UNTOUCHED_DATA_CHANGED';END IF;
    results:=results||jsonb_build_array(jsonb_build_object('kind',kind,'method',method,'sample',i,'db_execution_ms',elapsed,'request_json_bytes',req_bytes,'response_json_bytes',res_bytes,'photo_rows_unchanged',photo_before=photo_after));
   END LOOP;
  END LOOP;
 END LOOP;
 PERFORM set_config('sakupage.delta_benchmark',results::text,true);
END;$$;
SELECT jsonb_build_object('scope','dedicated synthetic Preview fixture; DB time and JSON sizes only; excludes API/auth/network','samples',current_setting('sakupage.delta_benchmark')::jsonb) AS benchmark;COMMIT;`);
