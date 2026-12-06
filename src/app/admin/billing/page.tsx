import {BillingManager} from "@/components/admin/operator/BillingManager";
import {CashSummary} from "@/components/admin/operator/CashSummary";
import {ledgerPreviewEnabled} from "@/lib/service-ledger/config";
import {DocumentArchiveStatus} from "@/components/admin/operator/DocumentArchiveStatus";
import {documentArchivePreviewEnabled} from "@/lib/service-ledger/http-document-objects-v1";
export default function AdminBillingPage(){return <>{ledgerPreviewEnabled()&&<CashSummary/>}{documentArchivePreviewEnabled('synthetic-archive-jobs')&&<DocumentArchiveStatus/>}<BillingManager/></>;}
