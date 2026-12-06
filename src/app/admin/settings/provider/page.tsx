import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ProviderIdentityForm} from '@/components/admin/ProviderIdentityForm';
import {providerIdentityPreviewEnabled} from '@/lib/service-ledger/config';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

export default async function Page(){
 if(!providerIdentityPreviewEnabled())notFound();
 const auth=await requireFreshLedgerOwner().catch(()=>null);
 if(!auth)return <main className="admin-card"><p>発行事業者の設定にはオーナー再認証が必要です。</p>
  <Link href="/admin/security">二要素再認証へ</Link></main>;
 const {data,error}=await auth.db.rpc('sales_provider_identity_v1',{
  p_actor:auth.user.id,p_reauthenticated_at:auth.reauthenticatedAt,p_session:auth.sessionId,
 });
 return <main className="admin-card">
  <h1>サービス提供事業者</h1>
  <p>検証専用です。架空の事業者情報を入力してください。登録した情報は、以後に作成する新規契約の証憑に使われます。</p>
  {error||!Number.isSafeInteger(data?.revision)?<p role="alert">事業者情報を取得できません。</p>:
   <ProviderIdentityForm key={data.revision} revision={data.revision} profile={data.profile}/>}
 </main>;
}
