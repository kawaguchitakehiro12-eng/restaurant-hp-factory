import Link from 'next/link';
import {LedgerMailQueue} from '@/components/customer/LedgerMailQueue';
import {ledgerPreviewEnabled} from '@/lib/service-ledger/config';
import {requireLedgerHpAccess} from '@/lib/service-ledger/server';
import {CustomerLedger} from '@/components/customer/CustomerLedger';
export default async function Page({params}:{params:Promise<{siteId:string}>}){
 if(!ledgerPreviewEnabled())return <main>台帳は未有効です。</main>;
 const {siteId}=await params,{role}=await requireLedgerHpAccess(siteId);if(!['owner','staff'].includes(role))return <main>運営側の操作権限を確認してください。</main>;
 return <><Link href={'/admin/support/'+encodeURIComponent(siteId)}>この店舗のお問い合わせ</Link><p>運営向け閲覧用・担当範囲のみ。返金や請求訂正の実行画面ではありません。</p><CustomerLedger siteId={siteId} title={siteId} section="payments"/><LedgerMailQueue key={siteId} siteId={siteId}/></>;
}
