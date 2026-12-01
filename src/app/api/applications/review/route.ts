import {createHash} from 'node:crypto';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {projectApplicationReviewV4} from '@/lib/service-ledger/application-review-v4';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export async function POST(request:Request){
 if(!ledgerPreviewEnabled())return Response.json({error:'申込機能は未有効です。'},{status:503,headers});
 try{const user=await requireCustomerUser();if(!user.email_confirmed_at||!user.email)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,1000);if(Object.keys(body).some(k=>k!=='token')||typeof body.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.token))throw new OperatorInputError('有効な申込URLから確認してください。');
  const {data,error}=await createAdminDbClient().rpc('sales_application_context_v4',{p_actor:user.id,p_hash:createHash('sha256').update(body.token).digest('hex'),p_request:null});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);
  return Response.json({data:projectApplicationReviewV4(data),cardRegistrationEnabled:false,completionEnabled:false},{headers});
 }catch(error){const status=error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:503;return Response.json({error:status===403?'申込宛先・認証状態・URLの有効期限を確認してください。':'契約条件を確認できません。登録内容・契約状態は変更していません。'},{status,headers});}
}
