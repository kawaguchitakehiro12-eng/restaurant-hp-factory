import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerAccessError} from '@/lib/customer/server';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
/** Read-only masked metadata. No card proof supplied by a browser and no provider dispatch. */
export async function GET(_request:Request,{params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return Response.json({error:'未有効です。'},{status:503,headers});
 try{const {siteId}=await params,{user,db}=await requireLedgerHpAccess(siteId),{data,error}=await db.rpc('sales_card_display_v3',{p_actor:user.id,p_site:siteId});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);return Response.json({data},{headers});
 }catch(error){return Response.json({error:'登録済みカード情報を取得できません。'},{status:error instanceof CustomerAccessError?error.status:503,headers});}
}
