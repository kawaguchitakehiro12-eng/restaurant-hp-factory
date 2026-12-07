import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminOperatorLayout } from "@/components/admin/operator/AdminOperatorLayout";
import { BRAND } from "@/lib/admin/brand";
import { ADMIN_FAVICON_ICONS } from "@/lib/admin/tokens";
import { getOperatorAuth } from "@/lib/auth/operator";
import {operatorMfaRequired,operatorMfaSatisfied} from '@/lib/auth/operator-mfa';
import {arrearsOperationsPreviewEnabled,ledgerPreviewEnabled,operatorDirectoryPreviewEnabled} from '@/lib/service-ledger/config';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {AdminShell,type NavItem} from '@/components/admin/AdminShell';
import {OperatorAccountMenu} from '@/components/auth/OperatorAccountMenu';
import "./admin.css";

export const dynamic = "force-dynamic";

const adminNav = [
  { href: "/admin/operations", label: "解約・請求・月次運用", icon: "billing" as const },
  { href: "/admin", label: "ダッシュボード", exact: true, icon: "dashboard" as const },
  { href: "/admin/customers", label: "顧客一覧", icon: "customers" as const },
  { href: "/admin/stores", label: "デモ・契約管理", icon: "stores" as const },
  { href: "/admin/billing", label: "契約・請求管理", icon: "billing" as const },
  { href: "/admin/sites", label: "サイト管理", icon: "sites" as const },
];

export const metadata: Metadata = {
  title: `${BRAND.name} | ${BRAND.operatorPanelTitle}`,
  icons: ADMIN_FAVICON_ICONS,
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const auth = await getOperatorAuth();
  if(auth.status==="unavailable")return <main role="alert"><h1>認証サービスに接続できません</h1><p>時間をおいてページを再読み込みしてください。</p></main>;
  if (auth.status === "unauthenticated") redirect("/login");
  if (auth.status === "forbidden") redirect("/login?error=forbidden");
  const mfaRequired=operatorMfaRequired();
  if(mfaRequired&&!await operatorMfaSatisfied(auth.user))redirect('/admin/security');
  const securityNav:NavItem[] = mfaRequired?[{href:'/admin/security',label:'セキュリティ',icon:'sites'}]:[];
  const directory=operatorDirectoryPreviewEnabled();
  const staff=directory?await createAdminDbClient().from('service_staff').select('role').eq('user_id',auth.user.id).eq('active',true).maybeSingle():null;
  const role=staff?.data?.role;
  const canonicalNav:NavItem[]=[
   {href:'/admin',label:'ダッシュボード',icon:'dashboard',exact:true},
   ...(role==='owner'?[{href:'/admin/stores',label:'デモ',icon:'stores' as const}]:[]),
   {href:'/admin/worklists/applications',label:'申込',icon:'stores'},
   {href:'/admin/worklists/contracts',label:'顧客・契約',icon:'customers'},
   ...(role==='owner'?[{href:'/admin/billing',label:'請求・決済',icon:'billing' as const}]:[]),
   ...(arrearsOperationsPreviewEnabled()?[{href:'/admin/arrears',label:'未収',icon:'billing' as const}]:[]),
   ...(role==='owner'?[{href:'/admin/worklists/domains',label:'ドメイン',icon:'sites' as const}]:[]),
   {href:'/admin/support',label:'サポート',icon:'topics'},
   ...(role==='owner'?[{href:'/admin/worklists/mail',label:'メール履歴',icon:'topics' as const},
    {href:'/admin/settings',label:'設定',icon:'sites' as const},{href:'/admin/financial-report',label:'売上・原価',icon:'billing' as const}]:[]),
  ];
  if(directory&&role!=='owner'){
   if(role!=='staff')return <main role="alert">台帳の運営権限を確認できません。</main>;
   return <AdminShell variant="operator" title={BRAND.name} subtitle={BRAND.operatorPanelTitle} navItems={canonicalNav}
    headerRight={<OperatorAccountMenu email={auth.user.email??null}/>} >{children}</AdminShell>;
  }

  return (
    <AdminOperatorLayout
      title={BRAND.name}
      subtitle={BRAND.operatorPanelTitle}
      navItems={directory?[...canonicalNav,...securityNav]:[...adminNav,...securityNav,
        ...(arrearsOperationsPreviewEnabled()?[{href:'/admin/arrears',label:'未収管理',icon:'billing' as const}]:[]),
        ...(ledgerPreviewEnabled()?[{href:'/admin/support',label:'お問い合わせ',icon:'topics' as const}]:[])]}
      operatorEmail={auth.user.email ?? null}
    >
      {children}
    </AdminOperatorLayout>
  );
}
