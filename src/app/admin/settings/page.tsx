import {Stage5BackupForm} from '@/components/admin/Stage5BackupForm';
import {stage5BackupEnabled} from '@/lib/service-ledger/stage5-backup-server';
import {PaymentMaintenanceForm} from '@/components/admin/PaymentMaintenanceForm';
import {ImageBackupControl} from '@/components/admin/ImageBackupControl';
import {ImageRetirementControl} from '@/components/admin/ImageRetirementControl';
import {isolatedEditingMediaEnabled} from '@/lib/media/isolated-editor-service';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {operatorDirectoryPreviewEnabled,providerIdentityPreviewEnabled} from '@/lib/service-ledger/config';
import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {readCurrentMaintenanceWindow} from '@/lib/service-ledger/maintenance-server';
import {ImageRecoveryStatus} from '@/components/admin/ImageRecoveryStatus';

const maintenanceLabels={disabled:'無効',invalid:'設定エラー・新規操作を停止',scheduled:'開始予定',active:'実施中',ended:'終了済み'};
const jstInput=(value:string)=>new Date(Date.parse(value)+32_400_000).toISOString().slice(0,16);
const jst=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'});

export default async function Page(){
 if(!operatorDirectoryPreviewEnabled())notFound();
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')notFound();
 const {data,error}=await createAdminDbClient().from('service_staff').select('role').eq('user_id',auth.user.id).eq('active',true).maybeSingle();
 if(error||data?.role!=='owner')notFound();
 const maintenance=await readCurrentMaintenanceWindow();
 return <section className="admin-card"><h1>運営設定</h1><ul>
  {providerIdentityPreviewEnabled()&&<li><Link href="/admin/settings/provider">サービス提供事業者</Link></li>}
  <li><Link href="/admin/security">二要素認証と再認証</Link></li>
  <li><Link href="/admin/operations/scheduler">定期処理の実行履歴と結果確認</Link></li>
  <li><Link href="/admin/sites">公開状態と検証サイト</Link></li>
 </ul><section>
  <h2>検証用の決済メンテナンス</h2>
  <p>新規カード登録・顧客支払い {maintenanceLabels[maintenance.state]}</p>
  {'start' in maintenance&&maintenance.start&&maintenance.end&&<p>
   <time dateTime={maintenance.start}>{jst.format(new Date(maintenance.start))}</time> ～ <time dateTime={maintenance.end}>{jst.format(new Date(maintenance.end))}</time>（日本時間）
  </p>}
  {maintenance.revision!==null&&<PaymentMaintenanceForm key={maintenance.revision} revision={maintenance.revision}
   start={'start' in maintenance&&maintenance.start?jstInput(maintenance.start):''}
   end={'end' in maintenance&&maintenance.end?jstInput(maintenance.end):''}/>}
 </section>{stage5BackupEnabled()&&<Stage5BackupForm/>}{process.env.SALES_IMAGE_RECOVERY_STATUS_ENABLED==='true'&&<ImageRecoveryStatus/>}{process.env.MEDIA_EDITOR_BACKUP_ENABLED==='true'&&isolatedEditingMediaEnabled()&&<ImageBackupControl/>}{process.env.MEDIA_EDITOR_RETIREMENT_ENABLED==='true'&&isolatedEditingMediaEnabled()&&<ImageRetirementControl/>}</section>;
}
