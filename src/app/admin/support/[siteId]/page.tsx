import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ServiceSupport} from '@/components/customer/ServiceSupport';
export default async function Page({params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return <main>問い合わせ台帳は未有効です。</main>;
 const {siteId}=await params,{role}=await requireLedgerHpAccess(siteId);
 if(role!=='owner'&&role!=='staff')return <main>運営側の操作権限を確認してください。</main>;
 return <ServiceSupport key={siteId} siteId={siteId}/>;
}
