import {NextResponse} from "next/server";
import {createServerSupabaseClient} from "@/lib/supabase/server";
import {stage5QaDomainOrigin} from '@/lib/stores/domain-connection-preview';

const privateHeaders={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
const recoveryToken=/^(?:pkce_)?[a-f0-9]{56,64}$/i;

function callbackOrigin(request:Request) {
 const host=request.headers.get("host");
 const qa=stage5QaDomainOrigin(host);
 if(qa)return qa;
 try {
  const configured=new URL(process.env.NEXT_PUBLIC_APP_URL??"");
  if(["http:","https:"].includes(configured.protocol)&&!configured.username&&!configured.password&&host===configured.host)return configured.origin;
 }catch{/* Development can omit the canonical URL. */}
 return new URL(request.url).origin;
}

function redirect(origin:string,path:string,status=307) {
 return NextResponse.redirect(new URL(path,origin),{status,headers:privateHeaders});
}

function recoveryError(origin:string,reason:string,status=307) {
 return redirect(origin,"/customer/recover?error="+reason,status);
}

function failureReason(status:number|undefined) {
 return !status||status>=500||status===429?"unavailable":"expired";
}

export async function GET(request:Request) {
 const origin=callbackOrigin(request);
 const params=new URL(request.url).searchParams;
 const emailChange=params.get("flow")==="email-change";
 const hash=params.get("token_hash");
 if(hash!==null){
  if(emailChange||params.has("code")||!recoveryToken.test(hash))return recoveryError(origin,"expired");
  // A link preview can load this page without consuming the recovery token.
  return new Response(`<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>パスワードの再設定</title>
<main><h1>パスワードの再設定</h1><form method="post" action="/customer/auth/callback">
<input type="hidden" name="token_hash" value="${hash}">
<button type="submit">パスワードの設定に進む</button></form></main></html>`,{
   // Keep the site's origin on the form POST without sending the token in Referer.
   headers:{...privateHeaders,"Referrer-Policy":"strict-origin","Content-Type":"text/html; charset=utf-8",
    "X-Robots-Tag":"noindex, nofollow","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"},
  });
 }
 const code=params.get("code");
 if(!code)return recoveryError(origin,"expired");
 try{
  const client=await createServerSupabaseClient();
  const {error}=await client.auth.exchangeCodeForSession(code);
  return error?recoveryError(origin,failureReason(error.status)):
   redirect(origin,emailChange?"/customer/account/email":"/customer/password");
 }catch{return recoveryError(origin,"unavailable");}
}

export async function POST(request:Request) {
 const origin=callbackOrigin(request);
 if(request.headers.get("origin")!==origin)return recoveryError(origin,"expired",303);
 try{
  const hash=(await request.formData()).get("token_hash");
  if(typeof hash!=="string"||!recoveryToken.test(hash))return recoveryError(origin,"expired",303);
  const client=await createServerSupabaseClient();
  const {error}=await client.auth.verifyOtp({token_hash:hash,type:"recovery"});
  return error?recoveryError(origin,failureReason(error.status),303):redirect(origin,"/customer/password",303);
 }catch{return recoveryError(origin,"unavailable",303);}
}
