import type {Metadata} from 'next';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {ServiceApplication} from '@/components/customer/ServiceApplication';
import '@/app/admin/admin.css';
export const metadata:Metadata={title:'SAKUPAGE | 専用申込',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function Page(){if(!ledgerPreviewEnabled())return <main>申込機能は現在準備中です。</main>;return <ServiceApplication/>;}
