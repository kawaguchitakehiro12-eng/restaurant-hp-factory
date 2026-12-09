import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {createServerSupabaseClient} from '@/lib/supabase/server';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const email=(value:unknown):value is string=>typeof value==='string'&&value.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);

export async function POST(request:Request){
 const env=process.env;
 if(!ledgerPreviewEnabled()||env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||
  env.CUSTOMER_EMAIL_CHANGE_PREVIEW_ENABLED!=='true')return reply({state:'disabled'},503);
 try{
  const {action,requestId,nextEmail,password,...extra}=await readOperatorJson(request,2500);
  if(Object.keys(extra).length||!(action==='prepare'&&supportUuid(requestId)&&email(nextEmail)&&typeof password==='string'&&password.length>0&&password.length<=256||
   action==='complete'&&requestId===undefined&&nextEmail===undefined&&password===undefined))return reply({state:'invalid'},400);
  const auth=await createServerSupabaseClient();
  const {data,error}=await auth.auth.getUser();
  const user=data?.user;
  if(error||!user||user.id!==env.CUSTOMER_EMAIL_CHANGE_PREVIEW_USER_ID||!user.email_confirmed_at||
   !email(user.email)||!email(env.CUSTOMER_EMAIL_CHANGE_PREVIEW_OLD_EMAIL)||!email(env.CUSTOMER_EMAIL_CHANGE_PREVIEW_NEW_EMAIL))return reply({state:'denied'},403);
  const current=user.email.toLowerCase(),old=env.CUSTOMER_EMAIL_CHANGE_PREVIEW_OLD_EMAIL.toLowerCase(),
   allowedNext=env.CUSTOMER_EMAIL_CHANGE_PREVIEW_NEW_EMAIL.toLowerCase();
  if(old===allowedNext||![old,allowedNext].includes(current))return reply({state:'denied'},403);
  const origin=env.NEXT_PUBLIC_APP_URL;
  if(action==='prepare'&&(current!==old||String(nextEmail).toLowerCase()!==allowedNext||
   env.CUSTOMER_EMAIL_CHANGE_PREVIEW_SEND_ENABLED!=='true'||
   !origin||!/^https:\/\/restaurant-hp-factory-[a-z0-9-]+\.vercel\.app$/.test(origin)||
   origin!=='https://'+env.VERCEL_BRANCH_URL||new URL(request.url).origin!==origin))return reply({state:'disabled'},503);
  if(action==='prepare'){
   const verified=await auth.auth.signInWithPassword({email:current,password:password as string});
   if(verified.error||verified.data.user?.id!==user.id)return reply({state:'reauthentication_required'},403);
  }
  const result=await createAdminDbClient().rpc('customer_email_change_v1',{
   p_actor:user.id,p_request:requestId??null,p_action:action,p_verified:current,p_next:action==='prepare'?allowedNext:null,
  });
  if(result.error?.code==='PT409'||result.error?.code==='23505')return reply({state:'conflict'},409);
  if(result.error||!result.data)return reply({state:'unconfirmed'},503);
  if(action==='complete'){
   return ['complete','pending','none'].includes(result.data.state)?reply({state:result.data.state}):reply({state:'unconfirmed'},503);
  }
  if(result.data.state!=='pending'||typeof result.data.replayed!=='boolean')return reply({state:'unconfirmed'},503);
  if(result.data.replayed)return reply({state:'pending'});
  const sent=await auth.auth.updateUser({email:allowedNext},{emailRedirectTo:origin+'/customer/auth/callback?flow=email-change'});
  return sent.error?reply({state:'unconfirmed'},503):reply({state:'pending'});
 }catch(error){return reply({state:'unconfirmed'},error instanceof OperatorInputError?error.status:503);}
}
