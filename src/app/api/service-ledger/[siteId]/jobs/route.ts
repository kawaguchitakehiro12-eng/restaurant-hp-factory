import {NextResponse} from 'next/server';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerAccessError} from '@/lib/customer/server';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {readHpJobsV1,runHpJobsV1} from '@/lib/service-ledger/hp-jobs-v1';
type Context={params:Promise<{siteId:string}>};
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const failure=(e:unknown)=>reply({error:'処理結果を確認できません。再実行せず台帳を照合してください。',outcome:'unknown'},e instanceof CustomerAccessError||e instanceof OperatorInputError?e.status:503);
export async function GET(_request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')return reply({error:'オーナー専用です。'},403);return reply({data:await readHpJobsV1(db,user.id,siteId),testOnly:true});}catch(e){return failure(e);}
}
export async function POST(request:Request,{params}:Context){
 if(!ledgerPreviewEnabled())return reply({error:'未有効です。'},503);
 try{const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')return reply({error:'オーナー専用です。'},403);
  const body=await readOperatorJson(request,1000);if(Object.keys(body).some(k=>k!=='maxSteps')||!Number.isSafeInteger(body.maxSteps)||Number(body.maxSteps)<1||Number(body.maxSteps)>5)return reply({error:'件数を確認してください。'},400);
  try{const fresh=await requireFreshLedgerOwner();if(fresh.user.id!==user.id)throw Error();}catch{return reply({error:'運営者の再認証が必要です。',code:'REAUTH_REQUIRED'},403);}
  return reply({data:await runHpJobsV1(db,user.id,siteId,Number(body.maxSteps)),testOnly:true});
 }catch(e){return failure(e);}
}
