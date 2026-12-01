import {createHash} from 'node:crypto';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {parseApplicationProfile,ApplicationInputError} from '@/lib/service-ledger/application-profile';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export async function POST(request:Request){
 if(!ledgerPreviewEnabled())return Response.json({error:'申込機能は未有効です。'},{status:503,headers});
 try{const user=await requireCustomerUser();if(!user.email||!user.email_confirmed_at)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,24000);
  if(Object.keys(body).some(k=>!['action','token','draft','revision'].includes(k))||!['read','save','validate'].includes(String(body.action))||typeof body.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.token))throw new ApplicationInputError('申込URLと入力形式を確認してください。');
  const writing=body.action!=='read';if(writing&&(!Number.isSafeInteger(body.revision)||Number(body.revision)<1))throw new ApplicationInputError('保存状態を再取得してください。');
  const profile=writing?parseApplicationProfile(body.draft,user.email,body.action==='validate'):null;
  const {data,error}=await createAdminDbClient().rpc('sales_application_resume_v3',{p_actor:user.id,p_hash:createHash('sha256').update(body.token).digest('hex'),p_draft:profile,p_revision:writing?body.revision:null});
  if(error){if(error.code==='42501')throw new CustomerAccessError(403);if(['PT409','23505'].includes(error.code))return Response.json({error:'申込状態が変更されました。入力を控えて再取得してください。',code:'APPLICATION_CONFLICT'},{status:409,headers});throw Error('APPLICATION_RESULT_UNKNOWN');}
  return Response.json({data,validated:body.action==='validate',contractEstablished:false},{headers});
 }catch(error){const status=error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:error instanceof ApplicationInputError?400:503;
  return Response.json({error:error instanceof ApplicationInputError||error instanceof OperatorInputError?error.message:status===401?'顧客ログインが必要です。':status===403?'認証済みメール・申込宛先・URLの有効期限を確認してください。':'保存結果を確認できません。入力を保持し、自動再送せず再取得してください。',...(status===503?{outcome:'unknown'}:{})},{status,headers});
 }
}
