import { AdminDashboardClient } from "@/components/admin/operator/AdminPagesClient";
import { ledgerPreviewEnabled } from "@/lib/service-ledger/config";

export default function AdminDashboardPage() {
  return <AdminDashboardClient ledgerMetricsEnabled={ledgerPreviewEnabled()} />;
}
