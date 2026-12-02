'use client';
import {useEffect,useState} from 'react';
type Metric={status:string;cohortHpCount?:number|null;retainedHpCount?:number|null;ratePercent:number|null};
export function CohortRetentionCard(){
 const [month,setMonth]=useState(()=>new Date(Date.now()+9*3600000).toISOString().slice(0,7)),[data,setData]=useState<Metric|null>(null),[state,setState]=useState('loading');
 useEffect(()=>{const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);let active=true;
  async function read(){setState('loading');setData(null);try{const response=await fetch('/api/admin/service-retention?month='+encodeURIComponent(month),{cache:'no-store',signal:controller.signal});if(!active)return;if(response.status===403){setState('hidden');return;}if(!response.ok)throw Error('READ');const body=await response.json();if(!active)return;const metric=body.data as Metric;if(!metric||!['final','provisional','no_cohort','not_started','incomplete_data'].includes(metric.status))throw Error('DATA');setData(metric);setState('ready');}catch{if(active)setState('error');}finally{clearTimeout(timeout);}}
  void read();return()=>{active=false;clearTimeout(timeout);controller.abort();};
 },[month]);
 if(state==='hidden')return null;
 return <section className="admin-card mb-6 p-4" aria-labelledby="retention-title"><div className="flex flex-wrap items-center justify-between gap-3"><h2 id="retention-title" className="font-semibold">期間別の契約継続率</h2><label className="text-sm">対象月 <input aria-label="継続率の対象月" type="month" min="2000-01" max="2099-12" value={month} onChange={e=>setMonth(e.target.value)} className="rounded border px-2 py-1"/></label></div><p className="mt-2 text-sm">月初に契約中だったHPのうち、月末まで継続したHPの割合です。月中の新規契約は含みません。</p><div className="mt-3" aria-live="polite">{state==='loading'?'集計しています…':state==='error'?'集計を取得できませんでした。店舗情報は変更されていません。':data?.status==='incomplete_data'?'契約成立日時または契約取消の記録を確認する必要があるため、継続率を表示できません。':data?.status==='not_started'?'対象期間はまだ開始していません。':data?.status==='no_cohort'?'月初に契約中のHPがないため、継続率は算出しません。':data?<><strong className="text-2xl">{data.ratePercent}%</strong><span className="ml-3 text-sm">{data.retainedHpCount} / {data.cohortHpCount} HP{data.status==='provisional'?'（当月途中の暫定値）':''}</span></>:null}</div></section>;
}
