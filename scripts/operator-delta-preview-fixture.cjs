// Emit SQL for one NEW synthetic Preview-only fixture. Does not connect, read env or execute SQL.
const id=process.argv[2];if(!/^codex-delta-qa-20261201-[a-f0-9]{8}$/.test(id??''))throw Error('SYNTHETIC_ID_REQUIRED');
function crc(b){let c=0xffffffff;for(const n of b){c^=n;for(let j=0;j<8;j++)c=(c>>>1)^(0xedb88320&-(c&1));}return(c^0xffffffff)>>>0;}
function chunk(type,data){const size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);const content=Buffer.concat([Buffer.from(type),data]);sum.writeUInt32BE(crc(content));return Buffer.concat([size,content,sum]);}
const pixels=Buffer.from([0,255,255]),png=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02','hex'),chunk('IDAT',require('node:zlib').deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
for(let offset=8;offset<png.length;){const size=png.readUInt32BE(offset);if(crc(png.subarray(offset+4,offset+8+size))!==png.readUInt32BE(offset+8+size))throw Error('SYNTHETIC_PNG_CRC');offset+=12+size;}
const payload=Buffer.from('SyntheticOnly\0'+'A'.repeat(400000)),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(payload.length);sum.writeUInt32BE(crc(Buffer.concat([Buffer.from('tEXt'),payload])));
const prefix=Buffer.concat([png.subarray(0,-12),size,Buffer.from('tEXt'),Buffer.from('SyntheticOnly\0')]).toString('hex'),suffix=Buffer.concat([sum,png.subarray(-12)]).toString('hex');
if(process.argv[3]==='--image-only-update'){
 console.log(`BEGIN;SET LOCAL statement_timeout='10s';SET LOCAL lock_timeout='2s';DO $$DECLARE image text;body jsonb;r timestamptz;BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.demo_sites WHERE id='${id}' AND store_slug='${id}' AND store_name='【架空・技術検証専用】差分保存' AND site_contract_status='demo' AND publish_status='draft' AND customer_id IS NULL) THEN RAISE EXCEPTION 'SYNTHETIC_SCOPE';END IF;
 SELECT content,updated_at INTO body,r FROM public.store_content WHERE site_id='${id}';IF body#>>'{syntheticPreserve,marker}' IS DISTINCT FROM 'DO_NOT_REMOVE' THEN RAISE EXCEPTION 'SYNTHETIC_MARKER';END IF;
 image:='data:image/png;base64,'||replace(encode(decode('${prefix}','hex')||convert_to(repeat('A',400000),'UTF8')||decode('${suffix}','hex'),'base64'),E'\\n','');
 PERFORM public.save_operator_demo_delta_v2('${id}',r,'{}',jsonb_build_object('photos',jsonb_build_object('value',(body->'photos')||jsonb_build_object('hero',image,'interior',image,'food',image)),'menus',jsonb_build_object('value',jsonb_set(body->'menus','{0,imageUrl}',to_jsonb(image)))));
 END;$$;SELECT 'SYNTHETIC_INLINE_PNG_CRC_CORRECTED' AS result;COMMIT;`);
}else{
if(process.argv[3]!==undefined)throw Error('UNKNOWN_MODE');
console.log(`BEGIN;SET LOCAL statement_timeout='10s';SET LOCAL lock_timeout='2s';
DO $$DECLARE image text;body jsonb;row public.demo_sites;BEGIN
 IF EXISTS(SELECT 1 FROM public.demo_sites WHERE id='${id}' OR store_slug='${id}') THEN RAISE EXCEPTION 'SYNTHETIC_FIXTURE_EXISTS_PRESERVE';END IF;
 image:='data:image/png;base64,'||replace(encode(decode('${prefix}','hex')||convert_to(repeat('A',400000),'UTF8')||decode('${suffix}','hex'),'base64'),E'\\n','');
 body:=jsonb_build_object('basicInfo',jsonb_build_object('nameEn','','catchCopy','架空差分保存検証','subCopy','','subCopyLines','[]'::jsonb,'concept','','address','架空テスト住所','phone','','businessHours','','weekdayHours','','weekendHours','','closedDays','','access','','mapEmbedUrl','','instagramUrl','','reservationUrl',''),'photos',jsonb_build_object('hero',image,'interior',image,'food',image,'exterior','','gallery','[]'::jsonb),'menus',jsonb_build_array(jsonb_build_object('id','synthetic-menu','name','架空メニュー','price','1200','description','架空説明','imageUrl',image,'visible',true,'sortOrder',0)),'topics','[]'::jsonb,'importedPhotos','[]'::jsonb,'syntheticPreserve',jsonb_build_object('marker','DO_NOT_REMOVE'));
 row:=jsonb_populate_record(null::public.demo_sites,jsonb_build_object('id','${id}','store_id','${id}','store_name','【架空・技術検証専用】差分保存','store_slug','${id}','business_type','cafe','source_url','','address','架空テスト住所','template_id','cafe','template_type','cafe','prospect_name','架空','contact_person_name','','phone','','email','synthetic@example.invalid','sales_status','considering','sales_memo','','site_contract_status','demo','publish_status','draft','is_newly_created',false,'created_at',current_date,'last_updated_at',current_date));
 PERFORM public.save_operator_demo_v1(to_jsonb(row),body,public.operator_photo_rows_v2('${id}',body),true,null);
END;$$;
SELECT jsonb_build_object('id',s.id,'contract',s.site_contract_status,'publication',s.publish_status,'revision',c.updated_at,'content_bytes',octet_length(c.content::text),'receipt_bytes',octet_length(public.read_operator_save_v2(s.id)::text),'image_sha256',encode(sha256(convert_to(c.content#>>'{photos,hero}','UTF8')),'hex')) AS synthetic_fixture FROM public.demo_sites s JOIN public.store_content c ON c.site_id=s.id WHERE s.id='${id}';COMMIT;`);
}
