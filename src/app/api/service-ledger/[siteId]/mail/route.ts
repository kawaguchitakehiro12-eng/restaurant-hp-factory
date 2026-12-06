import {NextResponse} from 'next/server';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {CustomerAccessError} from '@/lib/customer/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {supportUuid} from '@/lib/service-ledger/support-v1';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const timestamp=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
/** Delivery metadata only. A queued item is not evidence of email delivery. */
export async function GET(request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner'&&role!=='staff')return reply({error:'運営側のみ参照できます。'},403);
  const q=new URL(request.url).searchParams,before=q.get('before'),id=q.get('id');
  if([...q.keys()].some(k=>!['before','id'].includes(k)||q.getAll(k).length!==1)
   ||(before===null)!==(id===null)||(id!==null&&!supportUuid(id))
   ||(before!==null&&(!timestamp.test(before)||!Number.isFinite(Date.parse(before)))))return reply({error:'取得条件を確認してください。'},400);
  let query=db.from('sales_mail_outbox').select('id,kind,state,created_at').eq('site_id',siteId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(51);
  if(before)query=query.or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${id})`);
  const {data,error}=await query;if(error||!Array.isArray(data))throw Error();const rows=data.slice(0,50),last=rows.at(-1);
  return reply({siteId,items:rows.map(r=>({id:r.id,kind:r.kind,state:r.state,createdAt:r.created_at})),next:data.length>50&&last?{before:last.created_at,id:last.id}:null});
 }catch(e){return reply({error:'メール送信待ちの記録を取得できません。'},e instanceof CustomerAccessError?e.status:503);}
}
