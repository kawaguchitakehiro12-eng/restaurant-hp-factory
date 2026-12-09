import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {CustomerAccessError,requireCustomerUser} from '@/lib/customer/server';
import {reserveConsentedSetupV5,type PreconsentInputV5} from '@/lib/service-ledger/application-preconsent-v5';
import {applicationPreconsentEnabled} from '@/lib/service-ledger/config';
import {isStripeApplicationFixture,STRIPE_SANDBOX_PREVIEW_BRANCH} from '@/lib/service-ledger/stripe-sandbox-config';
import {createAdminDbClient} from '@/lib/supabase/admin';

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const reply=(data:unknown,status:number)=>Response.json(data,{headers,status});
const fields=['token','requestId','offerId','draftRevision','signatureName','corporateAuthority','consents','reuseExistingCard'];

export async function POST(request:Request){
 if(!applicationPreconsentEnabled())return reply({error:'同意の送信は準備中です。'},503);
 try{
  const user=await requireCustomerUser();
  if(!user.email||!user.email_confirmed_at)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,5000);
  const {token,...input}=body;
  if(Object.keys(body).some(key=>!fields.includes(key))||typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)
   ||typeof input.requestId!=='string'||typeof input.offerId!=='string'
   ||(input.corporateAuthority!==null&&input.corporateAuthority!==true)
   ||!input.consents||typeof input.consents!=='object'||Array.isArray(input.consents)){
   throw new OperatorInputError('同意の入力内容を確認してください。');
  }
  const ip=request.headers.get('x-vercel-forwarded-for')??'';
  const userAgent=request.headers.get('user-agent')??'';
  if(!isIP(ip)||!userAgent.trim())return reply({error:'接続情報を確認できません。'},503);
  const result=await reserveConsentedSetupV5(createAdminDbClient(),{id:user.id,email:user.email},
   createHash('sha256').update(token).digest('hex'),input as PreconsentInputV5,{ip,userAgent},
   [STRIPE_SANDBOX_PREVIEW_BRANCH,'verify/integrated-service-20261206'].includes(process.env.VERCEL_GIT_COMMIT_REF??'')?isStripeApplicationFixture:undefined);
  if(result.outcome==='unknown')return reply({outcome:'unknown'},503);
  return reply({outcome:'saved',consentId:result.consentId},200);
 }catch(error){
  if(error instanceof OperatorInputError||error instanceof CustomerAccessError)return reply({error:'申込情報と認証状態を確認してください。'},error.status);
  const code=error instanceof Error?error.message:'';
  if(code==='APPLICATION_ACCESS_DENIED')return reply({error:'申込へのアクセス権を確認してください。'},403);
  if(['APPLICATION_OFFER_OR_DRAFT_CHANGED','APPLICATION_CONFLICT_RELOAD','APPLICATION_PRECONSENT_REQUEST_COLLISION'].includes(code)){
   return reply({error:'契約条件または下書きが変更されました。'},409);
  }
  if(['APPLICATION_PRECONSENT_INVALID','APPLICATION_CORPORATE_AUTHORITY_INVALID','APPLICATION_PRECONSENT_REJECTED'].includes(code)){
   return reply({error:'同意の入力内容を確認してください。'},400);
  }
  return reply({outcome:'unknown'},503);
 }
}
