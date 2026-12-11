import {readCurrentMaintenanceWindow} from '@/lib/service-ledger/maintenance-server';
import type {Metadata} from 'next';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {ServiceApplication} from '@/components/customer/ServiceApplication';
import {PaymentMaintenanceNotice} from '@/components/customer/PaymentMaintenanceNotice';
import '@/app/admin/admin.css';
export const metadata:Metadata={title:'SAKUPAGE | 専用申込',robots:{index:false,follow:false},referrer:'no-referrer'};
export const dynamic='force-dynamic';
export default async function Page(){
 if(!ledgerPreviewEnabled())return <main>申込機能は現在準備中です。</main>;
 return <><PaymentMaintenanceNotice operation="新規カード登録" maintenance={await readCurrentMaintenanceWindow()}/><ServiceApplication/></>;
}
