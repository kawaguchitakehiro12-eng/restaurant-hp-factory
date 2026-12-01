import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ApplicationLinks} from '@/components/admin/operator/ApplicationLinks';
export default async function Page({params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return <main>申込管理は未有効です。</main>;
 const {siteId}=await params,{user,db,role}=await requireLedgerHpAccess(siteId);if(role!=='owner')return <main>この操作は運営オーナー専用です。</main>;
 const {data,error}=await db.rpc('sales_application_list_v3',{p_actor:user.id,p_site:siteId});if(error)return <main>申込URLの状態を取得できません。操作せず時間をおいて確認してください。</main>;
 return <ApplicationLinks siteId={siteId} initialLinks={data}/>;
}
