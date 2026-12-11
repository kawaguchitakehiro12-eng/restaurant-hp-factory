import Link from 'next/link';
import {LedgerDomainStatus} from '@/components/admin/LedgerDomainStatus';
import {LedgerMailQueue} from '@/components/customer/LedgerMailQueue';
import {arrearsOperationsPreviewEnabled,collectionPreviewEnabled,domainResubmissionEnabled,emergencyEditPreviewEnabled,ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {LedgerArrearsActions} from '@/components/admin/LedgerArrearsActions';
import {LedgerCollection} from '@/components/admin/LedgerCollection';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {CustomerLedger} from '@/components/customer/CustomerLedger';
export default async function Page({params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return <main>台帳は未有効です。</main>;
 const {siteId}=await params,{role,user,db}=await requireLedgerHpAccess(siteId);if(!['owner','staff'].includes(role))return <main>運営側の操作権限を確認してください。</main>;
 let domain:unknown=null,domainCandidates:unknown=null;
 try{
  const {data,error}=await db.rpc('sales_domain_read_v1',{p_actor:user.id,p_site:siteId});
  if(!error)domain=data;
  if(!error&&data?.item?.state==='requested'&&domainResubmissionEnabled(siteId)){
   const {data:candidates,error:candidateError}=await db.rpc('sales_domain_candidates_v1',{p_actor:user.id,p_site:siteId});
   if(!candidateError&&candidates?.revision===data.item.revision)domainCandidates=candidates;
  }
 }catch{
  // Keep the invoice and mail sections available when domain status cannot be read.
 }
 let arrears=null;
 if(role==='owner'&&arrearsOperationsPreviewEnabled(siteId)){
  const {data,error}=await db.rpc('sales_snapshot_v2',{p_actor:user.id,p_site:siteId});
  const contract=Array.isArray(data?.contracts)?data.contracts.at(-1):null;
  if(!error&&contract&&Array.isArray(data.notices)){
   const holdEnabled=emergencyEditPreviewEnabled(siteId);
   const hold=holdEnabled?await db.rpc('sales_customer_edit_held_v1',{p_actor:user.id,p_site:siteId}):null;
   const editHeld=!hold?.error&&typeof hold?.data==='boolean'?hold.data:null;
   const canManageArrears=['active','cancellation_requested'].includes(contract.state);
   if(canManageArrears||editHeld===true){
    arrears=<LedgerArrearsActions key={contract.id+canManageArrears} siteId={siteId} contractId={contract.id} revision={contract.revision}
     canManageEditHold={holdEnabled} editHeld={editHeld} releaseOnly={!canManageArrears}
     notices={data.notices.filter((notice:{contract_id:string})=>notice.contract_id===contract.id)}/>;
   }
  }
 }
 return <><Link href={'/admin/support/'+encodeURIComponent(siteId)}>この店舗のお問い合わせ</Link><p>担当店舗の請求・ドメイン・メール処理状況を確認できます。</p>{arrears}
  {collectionPreviewEnabled(siteId)&&<LedgerCollection siteId={siteId} canWrite={arrearsOperationsPreviewEnabled(siteId)}/>}
  <CustomerLedger siteId={siteId} title={siteId} section="payments"/><LedgerDomainStatus siteId={siteId} data={domain} candidates={domainCandidates} owner={role==='owner'}/>
  <div id="ledger-mail"><LedgerMailQueue key={siteId} siteId={siteId}/></div></>;
}
