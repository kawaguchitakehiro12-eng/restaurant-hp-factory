import type { DemoSiteContent } from "@/types/demo-content";

export type CustomerContent = Omit<DemoSiteContent, "importedPhotos">;
export type CustomerSite = {
  templateId?: import("@/types/demo").ContractTemplateId;
  id: string;
  slug: string;
  name: string;
  publishStatus: string;
  contractStatus?: string;
  editHeld?: boolean;
  monthlyFee: number | null;
  contractStartDate: string | null;
  minimumTermEndDate: string | null;
  nextBillingDate: string | null;
  billingStatus: string | null;
  content: CustomerContent;
  revision: string | null;
};
