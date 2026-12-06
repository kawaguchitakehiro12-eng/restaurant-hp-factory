import Link from 'next/link';
import {CommercePanel} from '@/components/operations/CommercePanel';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';

export default function Page(){
 return <>
  {ledgerPreviewEnabled()&&<Link href="/admin/operations/scheduler">オーナー向けジョブ実行記録</Link>}
  <CommercePanel operator/>
 </>;
}
