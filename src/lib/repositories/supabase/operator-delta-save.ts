import 'server-only';
import {createHash} from 'node:crypto';
import {compactSiteSave,sameSaveValue} from '@/lib/data/site-save-transport';
import {demoSiteToRow,type DemoSiteWithContentRow} from './mappers';
import type {DemoSite} from '@/types/demo';

/** Preview-only opt-in. Production always keeps the existing approved RPC. */
export function operatorDeltaEnabled(){
 return process.env.OPERATOR_DELTA_WRITES_ENABLED==='true'&&process.env.VERCEL_ENV==='preview'&&process.env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';
}
const editable=new Set('store_name store_slug business_type source_url address template_id template_type prospect_name contact_person_name phone email sales_status sales_memo site_contract_status is_newly_created last_updated_at'.split(' '));
export function operatorDeltaArguments(site:DemoSite,previous:DemoSite){
 const wire=compactSiteSave(site,previous) as {transport?:string;contentPatch?:unknown};
 if(wire.transport!=='site-delta-v1')throw Error('差分保存の基準を確認できません。再読み込みしてください。');
 const before=demoSiteToRow(previous),after=demoSiteToRow(site),patch:Record<string,unknown>={};
 for(const key of Object.keys(after) as (keyof typeof after)[]){
  if(sameSaveValue(before[key],after[key]))continue;
  if(!editable.has(key))throw Error('専用処理が必要な店舗情報が変更されています。');
  patch[key]=after[key];
 }
 return {p_id:site.id,p_expected_updated_at:previous.contentRevision,p_site_patch:patch,p_content_patch:wire.contentPatch};
}
/** Reconstruct only images whose persisted SHA-256 equals the submitted image at that path. */
export function operatorReceiptRow(raw:unknown,submitted:DemoSite):DemoSiteWithContentRow{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('保存後の照合結果を確認できません。');
 const data=raw as Record<string,unknown>,row=data.site as Record<string,unknown>;
 if(!row||row.id!==submitted.id||typeof data.revision!=='string'||!Number.isFinite(Date.parse(data.revision))||data.revision===submitted.contentRevision||!data.content||typeof data.content!=='object')throw Error('保存後の更新状態を確認できません。');
 function walk(value:unknown,expected:unknown,depth=0):unknown{
  if(depth>20)throw Error('保存結果の形式を確認できません。');
  if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.hasOwn(value,'$imageSha256')){
   const digest=(value as Record<string,unknown>).$imageSha256;
   if(Object.keys(value).length!==1||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)||typeof expected!=='string'||!/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(expected)||createHash('sha256').update(expected,'utf8').digest('hex')!==digest)throw Error('保存後の写真を照合できません。');
   return expected;
  }
  if(Array.isArray(value))return value.map((v,i)=>walk(v,Array.isArray(expected)?expected[i]:undefined,depth+1));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,v])=>{
   if(['__proto__','prototype','constructor'].includes(key))throw Error('保存結果の形式を確認できません。');
   return [key,walk(v,expected&&typeof expected==='object'?Object.getOwnPropertyDescriptor(expected,key)?.value:undefined,depth+1)];
  }));
  return value;
 }
 return {...row,store_content:{site_id:submitted.id,updated_at:data.revision,content:walk(data.content,submitted.content)}} as DemoSiteWithContentRow;
}
