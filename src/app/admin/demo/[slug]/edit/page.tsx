import { DemoEditPageClient } from "@/components/admin/operator/DemoEditPageClient";

import { isolatedHpEditorEnabled, publishedVersionPreviewEnabled } from "@/lib/service-ledger/config";

type DemoEditPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function DemoEditPage({ params }: DemoEditPageProps) {
  const {slug}=await params;
  return <DemoEditPageClient isolatedProductEditor={isolatedHpEditorEnabled(slug)||publishedVersionPreviewEnabled(slug)?slug:undefined} />;
}
