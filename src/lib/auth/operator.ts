import {isAuthUnavailable} from "@/lib/auth/service-error";
import {operatorMfaRequired,operatorMfaSatisfied} from '@/lib/auth/operator-mfa';
import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isOperatorUser } from "@/lib/auth/operator-role";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {createAdminDbClient} from '@/lib/supabase/admin';
import {operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';

export type OperatorAuthResult =
  | { status: "ok"; user: User }
  | { status: "unauthenticated" }
  | { status: "unavailable" }
  | { status: "forbidden"; user: User };

/** サーバー専用。getUser() で Auth サーバーに照会し、Cookie の内容をそのまま信用しない */
async function readAuthUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    if(isAuthUnavailable(error))throw new Error("Auth unavailable");
    if (error || !data.user) return null;
    return data.user;
  } catch {
    throw new Error("Auth unavailable");
  }
}

export async function getAuthUser():Promise<User|null>{try{return await readAuthUser()}catch{return null}}

export async function getOperatorAuth(): Promise<OperatorAuthResult> {
  let user;try{user=await readAuthUser()}catch{return {status:"unavailable"}}
  if (!user) return { status: "unauthenticated" };
  if (!isOperatorUser(user)) return { status: "forbidden", user };
  return { status: "ok", user };
}
/** One verified Auth read for routes that must pin the actor passed to a scoped RPC. */
export async function getOperatorApiIdentity(){
 const auth=await getOperatorAuth();
 if(auth.status==='ok'){if(operatorMfaRequired()&&!await operatorMfaSatisfied(auth.user))return {user:null,denied:NextResponse.json({error:'認証アプリで二要素認証してください。',code:'MFA_REQUIRED',reauthUrl:'/admin/security'},{status:403,headers:{'Cache-Control':'private, no-store'}})};return {user:auth.user,denied:null};}
 const status=auth.status==='unavailable'?503:auth.status==='unauthenticated'?401:403;
 return {user:null,denied:NextResponse.json({error:status===503?'認証サービスに接続できません。':status===401?'Unauthorized':'Forbidden'},{status,headers:{'Cache-Control':'private, no-store'}})};
}

export async function legacyOperatorDenial(userId:string){
 if(!operatorDirectoryPreviewEnabled())return null;
 const headers={'Cache-Control':'private, no-store'};
 try{
  const {data,error}=await createAdminDbClient().from('service_staff').select('role').eq('user_id',userId).eq('active',true).maybeSingle();
  if(error)throw Error();
  if(data?.role==='owner')return null;
  return NextResponse.json({error:'対象店舗の権限付き画面から操作してください。'},{status:403,headers});
 }catch{return NextResponse.json({error:'運営権限を確認できません。'},{status:503,headers});}
}

/** Route Handler 用。認可済みなら null、そうでなければ返すべきレスポンス */
export async function requireOperatorApi(): Promise<NextResponse | null> {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  }
  const auth = await getOperatorAuth();
  if(auth.status==="unavailable")return NextResponse.json({error:"認証サービスに接続できません。入力を保持して時間をおいて再試行してください。"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  if (auth.status === "unauthenticated") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.status === "forbidden") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if(operatorMfaRequired()&&!await operatorMfaSatisfied(auth.user))return NextResponse.json({error:'認証アプリで二要素認証してください。',code:'MFA_REQUIRED',reauthUrl:'/admin/security'},{status:403,headers:{'Cache-Control':'private, no-store'}});
  return legacyOperatorDenial(auth.user.id);
}

/**
 * 顧客ダッシュボード（/dashboard/demo/{slug}）用 API の認可。
 * 顧客ログイン実装までは運営者のみ許可する。
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 顧客ログイン実装時に所有者判定で使う
export async function requireDemoSiteEditorApi(slug: string): Promise<NextResponse | null> {
  return requireOperatorApi();
}
