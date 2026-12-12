import {backupRetentionPlanV1} from '@/lib/service-ledger/backup-policy-v1';
import Link from 'next/link';
import {CustomerAccessError} from '@/lib/customer/server';
import {ledgerPreviewEnabled,schedulerRecoveryEnabled} from '@/lib/service-ledger/config';
import {ReviewRunForm} from './review-run-form';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {readStage5DatabaseBytes} from '@/lib/service-ledger/stage5-backup-reader';

const dateFormat=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'medium'});

function schedulerCompletionAlert(completed:Date|null){
 const configured=process.env.SALES_LEDGER_MONITOR_MAX_AGE_MINUTES;
 if(configured===undefined||configured==='')return null;
 const minutes=Number(configured);
 if(!/^\d{1,5}$/.test(configured)||minutes<1||minutes>10080)return '台帳ジョブの監視間隔の設定を確認してください。';
 if(!completed)return '監視が有効ですが、台帳ジョブ最終ページの完了記録がありません。';
 if(Date.now()-completed.getTime()>=minutes*60_000)return '台帳ジョブの完了記録が監視間隔を超えています。定期起動と実行記録を確認してください。';
 return null;
}

async function BackupStatus(){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206')return null;
 const report=await (async()=>{
  const {db,user}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_stage5_backup_status_v1',{p_actor:user.id});
  if(error||!data||!Number.isSafeInteger(data.verifiedBytes)||!Number.isSafeInteger(data.pendingCount)||
   !Array.isArray(data.recent))throw Error('BACKUP_STATUS_UNAVAILABLE');
  const capacity=10_000_000_000;
  const plan=backupRetentionPlanV1(data.recent.map((row:{id:string;verifiedAt:string;bytes:number;sha256:string})=>({
   id:row.id,kind:row.id.startsWith('qa-daily-')?'daily':'monthly',createdAt:row.verifiedAt,
   verified:true,objects:[{key:row.id,bytes:row.bytes,sha256:row.sha256}],
  })),new Date().toISOString(),true,capacity);
  return {data,plan,capacity};
 })().catch(()=>null);
 if(!report)return <p role="status">バックアップの保管状況を確認するには、オーナーの二要素再認証と専用台帳への接続が必要です。</p>;
 const {data,plan,capacity}=report;
 const candidates=plan.retainedIds.length;
 const databaseLimit=500_000_000;
 const databaseBytes=await readStage5DatabaseBytes(process.env.SALES_STAGE5_BACKUP_READER_URL??'').catch(()=>null);
 return <section>
   <h2>バックアップの保管状況</h2>
   <p>日次7・週次4・月次3の保持対象 {candidates}世代。重複する世代は1件と数えます。</p>
   {plan.missingDailyDates.length>0&&<p>直近7日の日次バックアップ未確認 {plan.missingDailyDates.length}日</p>}
   {data.pendingCount>0&&<p role="alert">検証が完了していないバックアップ {data.pendingCount}世代</p>}
   <p>検証済み世代の暗号化データ {data.verifiedBytes.toLocaleString('ja-JP')} B。R2アカウント全体の使用量はCloudflareで確認してください。</p>
   {data.verifiedBytes>=capacity*0.8&&<p role="alert">検証済み世代の容量が、標準ストレージ無料枠10 GBの80％に達しました。</p>}
   {databaseBytes===null?<p role="status">検証用DBの容量を取得できませんでした。</p>:
    <p>検証用DBの容量 {databaseBytes.toLocaleString('ja-JP')} B / 500 MB</p>}
   {databaseBytes!==null&&databaseBytes>=databaseLimit*0.8&&<p role="alert">検証用DBの容量が無料枠の80％に達しました。</p>}
 </section>;
}
const healthLabels:Record<string,string>={
 healthy:'正常',missing:'実行記録なし',stale:'実行遅延',unresolved:'結果不明',unavailable:'監視対象に接続できません',
};

async function HealthHistory(){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='verify/integrated-service-20261206')return null;
 const entries=await (async()=>{
  const {db,user}=await requireFreshLedgerOwner();
  const {data,error}=await db.rpc('sales_scheduler_health_history_v1',{p_owner:user.id});
  if(error||!Array.isArray(data))throw Error('HEALTH_HISTORY_UNAVAILABLE');
  return data.map((entry,index)=>{
   if(typeof entry?.state!=='string'||!Object.hasOwn(healthLabels,entry.state)||
    typeof entry.observedAt!=='string'||!Number.isFinite(Date.parse(entry.observedAt)))throw Error('HEALTH_HISTORY_INVALID');
   const recovered=entry.state==='healthy'&&data[index+1]&&data[index+1].state!=='healthy';
   return {time:entry.observedAt as string,label:recovered?'復旧':healthLabels[entry.state]};
  });
 })().catch(()=>null);
 if(!entries)return <p role="status">監視履歴の確認にはオーナーの二要素再認証と専用台帳への接続が必要です。</p>;
 return <section>
   <h2>監視状態の変化</h2>
   {entries.length===0?<p>監視の記録はまだありません。</p>:<ul>
    {entries.map(({time,label})=><li key={time}>
     <time dateTime={time}>{dateFormat.format(new Date(time))}</time>{' '}{label}
    </li>)}
   </ul>}
 </section>;
}

async function readUnresolvedRun(){
 try{
  const {db,user}=await requireFreshLedgerOwner();
  const {data,error}=schedulerRecoveryEnabled()
   ?await db.rpc('sales_unresolved_runs_v2',{p_actor:user.id})
   :await db.from('sales_job_runs')
   .select('id,state,started_at,finished_at')
   .in('state',['running','unknown'])
   .limit(2);
  if(error||!Array.isArray(data)||data.length>1)throw Error('SCHEDULER_STATUS_UNAVAILABLE');
  const run=data[0];
  if(run){
   if(typeof run.started_at!=='string'||(run.finished_at!==null&&typeof run.finished_at!=='string')){
    throw Error('SCHEDULER_STATUS_UNAVAILABLE');
   }
   const started=new Date(run.started_at);
   const finished=run.finished_at===null?null:new Date(run.finished_at);
   if(!supportUuid(run.id)||!Number.isFinite(started.getTime())
    ||(run.state==='running'?finished!==null:
      run.state!=='unknown'||!finished||!Number.isFinite(finished.getTime())||finished<started)){
    throw Error('SCHEDULER_STATUS_UNAVAILABLE');
   }
   return {status:'unresolved',id:run.id,state:run.state,started,finished} as const;
  }
  const latest=await db.from('sales_job_runs').select('finished_at').eq('state','completed').is('next_after',null)
   .order('finished_at',{ascending:false}).limit(1);
  if(latest.error||!Array.isArray(latest.data)||latest.data.length>1)throw Error('SCHEDULER_STATUS_UNAVAILABLE');
  const completed=latest.data[0]?.finished_at;
  if(latest.data.length&&(typeof completed!=='string'||!Number.isFinite(Date.parse(completed))||Date.parse(completed)>Date.now())){
   throw Error('SCHEDULER_STATUS_UNAVAILABLE');
  }
  return {status:'empty',completed:completed?new Date(completed):null} as const;
 }catch(error){
  const denied=error instanceof CustomerAccessError&&(error.status===401||error.status===403);
  return {status:denied?'denied':'unavailable'} as const;
 }
}

export default async function Page(){
 if(!ledgerPreviewEnabled())return <main>ジョブ実行記録は未有効です。</main>;
 const run=await readUnresolvedRun();
 const completionAlert=run.status==='empty'?schedulerCompletionAlert(run.completed):null;
 return <main className="admin-card">
  <h1>台帳ジョブの実行記録</h1>
  {run.status==='unresolved'&&<>
    <p role="status">自動処理が保留されています。同じ実行を再送する前に台帳を照合してください。</p>
    <dl>
     <dt>実行ID</dt><dd><code>{run.id}</code></dd>
     <dt>状態</dt><dd>{run.state==='running'?'開始済み・終了未確認':'結果不明'}</dd>
     <dt>開始（日本時間）</dt><dd><time dateTime={run.started.toISOString()}>{dateFormat.format(run.started)}</time></dd>
     {run.finished&&<><dt>結果不明を記録した時刻（日本時間）</dt><dd><time dateTime={run.finished.toISOString()}>{dateFormat.format(run.finished)}</time></dd></>}
    </dl>
    <p>照合対象は契約終了、解約案内の送信待ち、対象月の請求記録です。</p>
    {run.state==='unknown'&&schedulerRecoveryEnabled()&&<ReviewRunForm runId={run.id}/>}
  </>}
  {run.status==='empty'&&<>
   <p role="status">確認が必要な実行記録はありません。</p>
   {run.completed?<p>前回の台帳ジョブ最終ページ完了（日本時間） <time dateTime={run.completed.toISOString()}>{dateFormat.format(run.completed)}</time></p>:
    <p>最終ページの完了記録はまだありません。</p>}
   {completionAlert&&<p role="alert">{completionAlert}</p>}
  </>}
  {run.status==='denied'&&<p role="alert">閲覧には直近5分以内のオーナーの二要素再認証が必要です。<Link href="/admin/security">二要素再認証へ</Link></p>}
  {run.status==='unavailable'&&<p role="alert">実行記録を確認できません。状態を確認できるまで再実行しないでください。</p>}
  <HealthHistory/>
  <BackupStatus/>
  <Link href="/admin/operations">業務運用へ戻る</Link>
 </main>;
}
