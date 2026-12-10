import {StripeInboxImportControl} from '@/components/admin/operator/StripeInboxImportControl';
import {Stage4StripeControls} from '@/components/admin/operator/Stage4StripeControls';
import {readStripeInboxImportConfig,readStripeSandboxOwnerDispatchConfig} from '@/lib/service-ledger/stripe-sandbox-config';
import {BillingManager} from "@/components/admin/operator/BillingManager";
import {CashSummary} from "@/components/admin/operator/CashSummary";
import {ledgerPreviewEnabled} from "@/lib/service-ledger/config";
import {DocumentArchiveStatus} from "@/components/admin/operator/DocumentArchiveStatus";
import {documentArchivePreviewEnabled} from "@/lib/service-ledger/http-document-objects-v1";
export default function AdminBillingPage(){
 const stage4=process.env.STRIPE_SANDBOX_STAGE4_ENABLED==='true'&&
  process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206';
 const scopedArchive=stage4&&documentArchivePreviewEnabled('synthetic-stripe-notice-qa-20261207');
 return <>{ledgerPreviewEnabled()&&<CashSummary/>}
  {scopedArchive?<DocumentArchiveStatus scopedRun/>:documentArchivePreviewEnabled('synthetic-archive-jobs')&&<DocumentArchiveStatus/>}
  {stage4&&readStripeInboxImportConfig()&&<StripeInboxImportControl paged/>}
  {stage4&&readStripeSandboxOwnerDispatchConfig()&&<Stage4StripeControls/>}
  <BillingManager/></>;
}
