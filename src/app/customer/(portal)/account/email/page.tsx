import {notFound} from 'next/navigation';
import {CustomerEmailChange} from '@/components/customer/CustomerEmailChange';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';

export default function Page(){
 if(!ledgerPreviewEnabled()||process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206'||
  process.env.CUSTOMER_EMAIL_CHANGE_PREVIEW_ENABLED!=='true')notFound();
 return <CustomerEmailChange/>;
}
