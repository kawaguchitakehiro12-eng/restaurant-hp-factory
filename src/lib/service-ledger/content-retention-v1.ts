import {civilDate} from '@/lib/operations/model';

type Instant=string;
type Facts={
 now:Instant;
 latestContentWrite:Instant;
 application:{state:'active'|'revoked'|'consumed';expiresAt:Instant}|null;
 formation:'none'|'processing'|'unknown';
 contract:
  |{state:'never_contracted'}
  |{state:'pending'|'active'|'cancellation_requested'|'cancelled'}
  |{state:'ended';endedOn:string;notice:{portalAt:Instant;emailAt:Instant}|null};
};
const dayMs=86400000;
const jstOffset=9*3600000;

function instant(value:Instant){
 if(!/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value))){
  throw Error('RETENTION_TIMESTAMP_INVALID');
 }
 civilDate(value.slice(0,10));
 return Date.parse(value);
}

/** Candidate discovery only. Execution must recheck current state under the HP write lock. */
export function planContentRetentionV1(facts:Facts){
 const now=instant(facts.now);
 const lastWrite=instant(facts.latestContentWrite);
 if(lastWrite>now)throw Error('RETENTION_TIMESTAMP_INVALID');
 const preserve=(reason:string)=>({state:'preserve' as const,reason});
 if(facts.formation!=='none'||facts.contract.state==='pending')return preserve('formation_unresolved');
 if(facts.contract.state==='active'||facts.contract.state==='cancellation_requested')return preserve('contract_active');
 if(facts.contract.state==='cancelled')return preserve('exceptional_end_review');
 if(facts.application?.state==='active'&&instant(facts.application.expiresAt)>now){
  return preserve('application_active');
 }
 if(facts.contract.state==='never_contracted'){
  const due=lastWrite+90*dayMs;
  return now<due?preserve('retention_running'):{
   state:'demo_review' as const,eligibleAt:new Date(due).toISOString(),deletionAuthorized:false as const,
  };
 }
 if(facts.contract.state!=='ended')throw Error('RETENTION_CONTRACT_INVALID');
 const endedAt=Date.parse(civilDate(facts.contract.endedOn)+'T00:00:00Z')-jstOffset+dayMs;
 if(endedAt>now)return preserve('contract_not_ended');
 const due=endedAt+90*dayMs;
 const noticeAt=due-7*dayMs;
 const schedule={eligibleAt:new Date(due).toISOString(),noticeDueAt:new Date(noticeAt).toISOString()};
 if(now<noticeAt)return preserve('retention_running');
 const notice=facts.contract.notice;
 if(!notice)return{state:'notice_due' as const,...schedule,deletionAuthorized:false as const};
 const portal=instant(notice.portalAt),email=instant(notice.emailAt);
 if(portal<endedAt||email<endedAt||portal>now||email>now)throw Error('RETENTION_NOTICE_INVALID');
 const protectedUntil=Math.max(due,Math.max(portal,email)+7*dayMs);
 if(now<protectedUntil)return preserve('notice_grace');
 return{
  state:'content_review' as const,
  ...schedule,
  eligibleAt:new Date(protectedUntil).toISOString(),
  scope:['hp_content','image'] as const,
  requiresTombstone:true as const,
  deletionAuthorized:false as const,
 };
}
