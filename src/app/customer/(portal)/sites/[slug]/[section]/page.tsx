import {readCurrentMaintenanceWindow} from '@/lib/service-ledger/maintenance-server';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireCustomerUser,getCustomerSite} from '@/lib/customer/server';
import {customerAccess,customerSitePath} from '@/lib/customer/access';
import {CustomerSiteEditor} from '@/components/customer/CustomerSiteEditor';
import {CustomerCommerceSection} from '@/components/customer/CustomerCommerceSection';
import {CustomerLedger} from '@/components/customer/CustomerLedger';
import {PaymentMaintenanceNotice} from '@/components/customer/PaymentMaintenanceNotice';
import {ServiceSupport} from '@/components/customer/ServiceSupport';
import {customerPublicationPreviewEnabled,ledgerPreviewEnabled,publishedVersionPreviewEnabled} from '@/lib/service-ledger/config';
import {CustomerTemporaryPublication} from '@/components/customer/CustomerTemporaryPublication';
import {CustomerDomainProgress} from '@/components/customer/CustomerDomainProgress';
import {productPublicationIssues} from '@/lib/stores/hp-product';
import {readStripeSandboxCardChangeConfig,readStripeSandboxCustomerPaymentConfig} from '@/lib/service-ledger/stripe-sandbox-config';
export default async function Page({params}:{params:Promise<{slug:string;section:string}>}){
 const user=await requireCustomerUser(),{slug,section}=await params,site=await getCustomerSite(user.id,slug),a=customerAccess(site);
 const canManagePublication=a.edit&&!a.paused&&customerPublicationPreviewEnabled(site.id);
 if(section==='edit'||section==='photos')return a.edit?<CustomerSiteEditor key={site.id+section} initial={site} versionedProductEditor={publishedVersionPreviewEnabled(site.id)} publicationPath={canManagePublication?customerSitePath(slug,'website')+'#publication':undefined} initialTab={section==='photos'?'photos':'basic'}/>:<><h1>ホームページ編集</h1><p role="alert">{site.editHeld?'運営側で編集を一時停止しています。':'契約終了後、または契約状態を確認できない場合は編集できません。'}</p></>;
 if(section==='website'){
  const canonical=ledgerPreviewEnabled();
  return <><h1>店舗・HP管理</h1><section className="admin-card"><h2>保存済み内容</h2>{a.edit&&<p><Link href={customerSitePath(slug,'edit')}>ホームページを編集</Link></p>}{a.preview?<Link href={customerSitePath(slug,'preview')} target="_blank" rel="noopener noreferrer">プレビューを開く</Link>:<p>契約終了後はプレビュー・公開できません。</p>}<h2>外部公開</h2>{a.external?<Link href={'/'+encodeURIComponent(slug)} target="_blank" rel="noopener noreferrer">公開URLを開く</Link>:<p>現在は外部公開されていません。</p>}<p>独自ドメインは取得・DNS・証明書設定の完了後に利用できます。</p></section>
  {canManagePublication&&<CustomerTemporaryPublication siteId={site.id} revision={site.revision} visible={a.external}
   versioned={publishedVersionPreviewEnabled(site.id)} reviewItems={productPublicationIssues(site.name,site.content)} editPath={customerSitePath(slug,'edit')}/>}
  {canonical&&a.preview&&<CustomerDomainProgress actor={user.id} site={site.id} slug={site.slug} published={a.external}/>}
  {a.edit&&!canonical&&<CustomerCommerceSection key={site.id} siteId={site.id} section="website"/>}</>;
 }
 if(section==='account')return <><h1>アカウント設定</h1><section className="admin-card"><p>ログイン情報は管理するすべての店舗で共通です。</p><Link href="/customer/password">パスワードを変更</Link>{ledgerPreviewEnabled()&&process.env.CUSTOMER_EMAIL_CHANGE_PREVIEW_ENABLED==='true'&&process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&<p><Link href="/customer/account/email">ログイン用メールアドレスを変更</Link></p>}<p>カード番号・セキュリティコードをお問い合わせに入力しないでください。</p></section></>;
 if(section==='help')return <><h1>ヘルプ</h1><p><Link href="/customer/help">操作マニュアルとよくあるご質問</Link></p>
  <Link href={customerSitePath(slug,'support')}>この店舗のお問い合わせ</Link></>;
 if(section==='support'&&ledgerPreviewEnabled())return <ServiceSupport key={site.id} siteId={site.id}/>;
 if((section==='contract'||section==='payments')&&ledgerPreviewEnabled()){
  const sandboxArrears=Boolean(readStripeSandboxCustomerPaymentConfig(site.id));
  const sandboxCardChange=Boolean(readStripeSandboxCardChangeConfig(site.id));
  return <>{section==='payments'&&sandboxArrears&&<PaymentMaintenanceNotice operation="新規支払い" maintenance={await readCurrentMaintenanceWindow()}/>}
   <CustomerLedger key={site.id+section} siteId={site.id} title={site.name} section={section} sandboxArrears={sandboxArrears} sandboxCardChange={sandboxCardChange}/></>;
 }
 if(section==='contract'||section==='payments'||section==='support')return <CustomerCommerceSection key={site.id+section} siteId={site.id} section={section}/>;
 notFound();
}
