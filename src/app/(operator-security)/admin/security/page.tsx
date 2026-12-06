import {redirect} from 'next/navigation';
import Link from 'next/link';
import {getOperatorAuth} from '@/lib/auth/operator';
import {OperatorMfa} from '@/components/admin/operator/OperatorMfa';
import {readStripeInboxImportConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {StripeInboxImportControl} from '@/components/admin/operator/StripeInboxImportControl';
import '@/app/admin/admin.css';
/** Separate route group deliberately avoids the MFA-protected business-data layout. */
export default async function Page(){
 const auth=await getOperatorAuth();if(auth.status==='unauthenticated'||auth.status==='forbidden')redirect('/login');
 if(auth.status==='unavailable')return <main role="alert">認証サービスに接続できません。</main>;
 const staff=readStripeInboxImportConfig()?await createAdminDbClient().from('service_staff')
  .select('role').eq('user_id',auth.user.id).eq('active',true).maybeSingle():null;
 const canImport=!staff?.error&&staff?.data?.role==='owner';
 const build=process.env.VERCEL_ENV==='preview'?(process.env.VERCEL_GIT_COMMIT_SHA??'preview').slice(0,7):'local';
 return <main className="admin-root" style={{padding:24}}><OperatorMfa build={build} stayOnPage={canImport}/>
  {canImport&&<StripeInboxImportControl/>}<Link href="/admin">運営管理画面へ戻る</Link></main>;
}
