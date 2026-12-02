import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {ServiceSupport} from '@/components/customer/ServiceSupport';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {notFound} from 'next/navigation';
export default async function Page({params,searchParams}:{params:Promise<{siteId:string}>;searchParams:Promise<{ticketId?:string}>}){
 if(!ledgerPreviewEnabled())return <main>問い合わせ台帳は未有効です。</main>;
 const {siteId}=await params,{role}=await requireLedgerHpAccess(siteId);
 if(role!=='owner'&&role!=='staff')return <main>運営側の操作権限を確認してください。</main>;
 const {ticketId}=await searchParams;if(ticketId&&!supportUuid(ticketId))notFound();
 return <ServiceSupport key={siteId+(ticketId??'')} siteId={siteId} initialTicketId={ticketId}/>;
}
