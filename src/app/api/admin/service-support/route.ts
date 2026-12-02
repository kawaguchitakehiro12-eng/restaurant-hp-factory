import {NextResponse} from 'next/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerOperator} from '@/lib/service-ledger/operator-server';
import {CustomerAccessError} from '@/lib/customer/server';
import {supportStates,supportUuid,supportIndexMetadataV2} from '@/lib/service-ledger/support-v1';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {user,db,role}=await requireLedgerOperator(),q=new URL(request.url).searchParams,state=q.get('state'),before=q.get('before'),id=q.get('id');
  if([...q.keys()].some(k=>!['state','before','id'].includes(k))||(state&&!Object.hasOwn(supportStates,state))||Boolean(before)!==Boolean(id)||(id&&!supportUuid(id))||(before&&(before.length>40||!Number.isFinite(Date.parse(before)))))return reply({error:'取得条件を確認してください。'},400);
  const {data,error}=await db.rpc('sales_support_index_v2',{p_actor:user.id,p_state:state||null,p_before:before||null,p_before_id:id||null});
  if(error)return reply({error:'問い合わせ一覧を取得できません。'},error.code==='42501'?403:error.code==='22023'?400:503);return reply({data:supportIndexMetadataV2(data,role)});
 }catch(e){return reply({error:'問い合わせ一覧を取得できません。'},e instanceof CustomerAccessError?e.status:503);}
}
