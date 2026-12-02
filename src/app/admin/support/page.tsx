import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerOperator} from '@/lib/service-ledger/operator-server';
import {ServiceSupportInbox} from '@/components/admin/operator/ServiceSupportInbox';
export default async function Page(){
 if(!ledgerPreviewEnabled())return <main>問い合わせ台帳は未有効です。</main>;
 await requireLedgerOperator();return <ServiceSupportInbox/>;
}
