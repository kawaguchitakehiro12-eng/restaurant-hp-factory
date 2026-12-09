import {createHash} from 'node:crypto';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {readOperatorJson,OperatorInputError} from '@/lib/api/operator-input';
import {applicationPreconsentEnabled,ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {projectApplicationReviewV4} from '@/lib/service-ledger/application-review-v4';
import {isStripeApplicationFixture,readStripeSandboxApplicationConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {supportUuid} from '@/lib/service-ledger/support-v1';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export async function POST(request:Request){
 if(!ledgerPreviewEnabled())return Response.json({error:'申込機能は未有効です。'},{status:503,headers});
 try{const user=await requireCustomerUser();if(!user.email_confirmed_at||!user.email)throw new CustomerAccessError(403);
  const body=await readOperatorJson(request,1000);if(Object.keys(body).some(k=>k!=='token')||typeof body.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.token))throw new OperatorInputError('有効な申込URLから確認してください。');
  const applicationConfigured=Boolean(readStripeSandboxApplicationConfig());
  const {data,error}=await createAdminDbClient().rpc(applicationConfigured?'sales_application_context_v5':'sales_application_context_v4',{p_actor:user.id,p_hash:createHash('sha256').update(body.token).digest('hex'),p_request:null});
  if(error)throw new CustomerAccessError(error.code==='42501'?403:503);
  const applicationEnabled=applicationConfigured&&isStripeApplicationFixture(data?.siteId);
  const review=projectApplicationReviewV4(data),consent=data?.consent,document=consent?.document;
  const resumeConsentId=applicationEnabled&&review.offer&&supportUuid(consent?.id)&&document?.actorId===user.id
   &&document.applicationId===data.applicationId&&supportUuid(data.setup?.id)&&document.setupSessionId===data.setup.id
   &&document.offerId===review.offer.id&&document.draftRevision===review.draftRevision
   &&document.termsHash===review.offer.terms.sha256&&document.privacyHash===review.offer.privacy.sha256?consent.id:null;
  return Response.json({data:review,preconsentEnabled:applicationPreconsentEnabled()&&(process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||applicationEnabled),
   cardRegistrationEnabled:applicationEnabled,completionEnabled:applicationEnabled,resumeConsentId},{headers});
 }catch(error){const status=error instanceof CustomerAccessError?error.status:error instanceof OperatorInputError?error.status:503;return Response.json({error:status===403?'申込宛先・認証状態・URLの有効期限を確認してください。':'契約条件を確認できません。登録内容・契約状態は変更していません。'},{status,headers});}
}
