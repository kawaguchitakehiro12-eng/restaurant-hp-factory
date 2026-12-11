import {readMaintenanceWindow} from '@/lib/service-ledger/maintenance-v1';

const jst=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'});

export function PaymentMaintenanceNotice({operation,maintenance}:{operation:string;maintenance?:ReturnType<typeof readMaintenanceWindow>}){
 const window=maintenance??readMaintenanceWindow();
 if(window.state==='disabled'||window.state==='ended')return null;
 if(window.state==='invalid')return <p role="alert">現在、{operation}を一時停止しています。</p>;
 const period=<><time dateTime={window.start}>{jst.format(new Date(window.start))}</time>
  {' ～ '}<time dateTime={window.end}>{jst.format(new Date(window.end))}</time>（日本時間）</>;
 return <p role={window.state==='active'?'alert':undefined}>
  {window.state==='active'?<>メンテナンス中のため、{operation}を一時停止しています。</>
   :<>メンテナンス予定時間中は、{operation}を一時停止します。</>}
  {' '}{period}
 </p>;
}
