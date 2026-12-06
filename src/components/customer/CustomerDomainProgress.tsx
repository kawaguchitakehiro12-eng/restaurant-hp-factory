import 'server-only';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {previewComDomain,verifiedDomainRoute} from '@/lib/stores/domain-connection-preview';
import {domainResubmissionEnabled} from '@/lib/service-ledger/config';
import {DomainResubmission} from './DomainResubmission';

async function domainProgress(actor:string,site:string,slug:string,published:boolean){
 try{
  const {data,error}=await createAdminDbClient().rpc('sales_domain_read_v1',{p_actor:actor,p_site:site});
  if(error||data?.siteId!==site||data.role!=='customer')return {state:'unknown'} as const;
  const item=data.item;
  if(item===null)return {state:'none'} as const;
  if(item?.state==='requested'){
   if(domainResubmissionEnabled(site)){
    const {data:gate,error:gateError}=await createAdminDbClient().rpc('sales_domain_candidates_v1',{p_actor:actor,p_site:site});
    if(!gateError&&gate?.canResubmit===true&&Number.isSafeInteger(gate.revision)&&gate.revision===item.revision){
     return {state:'resubmit',revision:gate.revision as number} as const;
    }
   }
   return {state:'requested'} as const;
  }
  if(item?.state==='renewal_stopped')return {state:'stopped'} as const;
  if(item?.state!=='approved'||!previewComDomain(item.domain))return {state:'unknown'} as const;
  const connected=published?await verifiedDomainRoute({siteId:site}):null;
  if(connected&&connected.domain===item.domain&&connected.slug===slug)return {state:'connected',domain:connected.domain} as const;
  return {state:'pending'} as const;
 }catch{return {state:'unknown'} as const;}
}

const messages={unknown:'現在の状況を確認できません。',none:'独自ドメインの申請はまだありません。',
 requested:'希望ドメインを確認中です。',pending:'独自ドメインの設定を確認中です。',stopped:'独自ドメインの更新停止を受け付けました。'};
export async function CustomerDomainProgress({actor,site,slug,published}:{actor:string;site:string;slug:string;published:boolean}){
 const progress=await domainProgress(actor,site,slug,published);
 return <section className="admin-card">
  <h2>独自ドメイン</h2>
  {progress.state==='connected'?<p><a href={'https://'+progress.domain+'/'} target="_blank" rel="noopener noreferrer">{progress.domain}を開く</a></p>:
   progress.state==='resubmit'?<DomainResubmission site={site} key={progress.revision} revision={progress.revision}/>:
   <p>{messages[progress.state]}</p>}
 </section>;
}
