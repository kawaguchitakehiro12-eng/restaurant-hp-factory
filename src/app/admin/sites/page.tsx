import { PageHeader } from "@/components/admin/PageHeader";
import { SiteVisibilityManager } from "@/components/admin/operator/SiteVisibilityManager";


import {publishedVersionPreviewEnabled} from '@/lib/service-ledger/config';

export default function AdminSitesPage() {
  return (
    <>
      <PageHeader
        title="サイト運用管理"
        description="公開・停止の操作とサイト確認"
      />

      <SiteVisibilityManager restoreSiteId={publishedVersionPreviewEnabled('synthetic-stripe-notice-qa-20261207') ? 'synthetic-stripe-notice-qa-20261207' : undefined} />
    </>
  );
}
