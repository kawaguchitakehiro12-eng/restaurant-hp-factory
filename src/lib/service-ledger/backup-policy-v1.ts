import {civilDate} from '@/lib/operations/model';
type Generation={id:string;kind:'daily'|'monthly';createdAt:string;verified:boolean;objects:readonly {key:string;bytes:number;sha256:string}[]};
const hash=/^[a-f0-9]{64}$/;
function safeKey(value:unknown):value is string{return typeof value==='string'&&value.length>0&&value.length<=1024&&!/[\\:\u0000-\u001f]/.test(value)&&!value.startsWith('/')&&value.split('/').every(s=>Boolean(s)&&s!=='.'&&s!=='..');}
function jstDate(instant:string){if(!/^20\d{2}-\d{2}-\d{2}T/.test(instant)||!Number.isFinite(Date.parse(instant)))throw Error('BACKUP_TIME_INVALID');return civilDate(new Date(Date.parse(instant)+9*3600000).toISOString().slice(0,10));}
/** Metadata planning only. Never deletes files, shortens retention or changes paid settings. */
export function backupRetentionPlanV1(generations:readonly Generation[],asOf:string,restoreVerified:boolean,freeStorageBytes:number){
 const today=jstDate(asOf),month=today.slice(0,7),dateMs=Date.parse(today+'T00:00:00Z'),earliestDay=new Date(dateMs-29*86400000).toISOString().slice(0,10),[year,m]=month.split('-').map(Number),earliestMonth=new Date(Date.UTC(year,m-12,1)).toISOString().slice(0,7);
 if(!Number.isSafeInteger(freeStorageBytes)||freeStorageBytes<1||typeof restoreVerified!=='boolean')throw Error('BACKUP_BUDGET_INVALID');
 const ids=new Set<string>(),objects=new Map<string,{bytes:number;sha256:string}>(),retained=new Set<string>(),eligible:string[]=[],daily=new Map<string,Generation>(),monthly=new Map<string,Generation>(),unverified:string[]=[];
 for(const g of generations){if(!g.id||ids.has(g.id)||!['daily','monthly'].includes(g.kind)||typeof g.verified!=='boolean'||Date.parse(g.createdAt)>Date.parse(asOf)||!Array.isArray(g.objects))throw Error('BACKUP_GENERATION_INVALID');ids.add(g.id);const day=jstDate(g.createdAt),period=g.kind==='daily'?day:day.slice(0,7),group=g.kind==='daily'?daily:monthly;
  for(const o of g.objects){if(!safeKey(o.key)||!hash.test(o.sha256)||!Number.isSafeInteger(o.bytes)||o.bytes<1)throw Error('BACKUP_OBJECT_INVALID');const prior=objects.get(o.key);if(prior&&(prior.bytes!==o.bytes||prior.sha256!==o.sha256))throw Error('BACKUP_OBJECT_CONFLICT');objects.set(o.key,{bytes:o.bytes,sha256:o.sha256});}
  if(!g.verified){unverified.push(g.id);retained.add(g.id);continue;}
  const prior=group.get(period);if(!prior||Date.parse(prior.createdAt)<Date.parse(g.createdAt))group.set(period,g);
 }
 for(const [day,g]of daily)if(day>=earliestDay)retained.add(g.id);
 for(const [period,g]of monthly)if(period>=earliestMonth)retained.add(g.id);
 for(const g of generations)if(!retained.has(g.id)){if(restoreVerified)eligible.push(g.id);else retained.add(g.id);}
 const uniqueBytes=[...objects.values()].reduce((sum,o)=>{const n=sum+o.bytes;if(!Number.isSafeInteger(n))throw Error('BACKUP_SIZE_OVERFLOW');return n;},0),missingDays:string[]=[];
 for(let n=0;n<30;n++){const day=new Date(dateMs-n*86400000).toISOString().slice(0,10);if(!daily.has(day))missingDays.push(day);}
 return{retainedIds:[...retained],policyEligibleReferenceIds:eligible,unverifiedIds:unverified,missingDailyDates:missingDays,uniqueStoredBytes:uniqueBytes,freeStorageBytes,usageRatio:uniqueBytes/freeStorageBytes,capacityAlert:uniqueBytes>=freeStorageBytes*0.8,exceedsFreeStorage:uniqueBytes>freeStorageBytes,physicalDeletionAuthorized:false as const,retentionReduced:false as const};
}
export type RestoreEntryV1={hpId:string|null;kind:'database'|'hp_content'|'image'|'financial_document';key:string;sha256:string};
/** Latest independently retained deletion ledger must be consulted, not merely the old DB snapshot. */
export function planRestoreEntriesV1(entries:readonly RestoreEntryV1[],context:{sourceProject:string;targetKind:'isolated-local';snapshotAt:string;tombstonesCheckedThrough:string;asOf:string;tombstones:readonly {hpId:string;deletedAt:string}[]}){
 if(context.sourceProject!=='mesexqltlpybptifwsox'||context.targetKind!=='isolated-local')throw Error('RESTORE_ENVIRONMENT_DENIED');
 jstDate(context.snapshotAt);jstDate(context.asOf);jstDate(context.tombstonesCheckedThrough);
 if(Date.parse(context.snapshotAt)>Date.parse(context.asOf)||Date.parse(context.tombstonesCheckedThrough)<Date.parse(context.asOf))throw Error('RESTORE_TOMBSTONE_LEDGER_STALE');
 const deleted=new Set<string>();for(const t of context.tombstones){if(!t.hpId||!Number.isFinite(Date.parse(t.deletedAt))||Date.parse(t.deletedAt)>Date.parse(context.asOf))throw Error('RESTORE_TOMBSTONE_INVALID');deleted.add(t.hpId);}
 const restore:RestoreEntryV1[]=[],excluded:RestoreEntryV1[]=[],keys=new Set<string>();
 for(const e of entries){if(!safeKey(e.key)||keys.has(e.key)||!hash.test(e.sha256)||!['database','hp_content','image','financial_document'].includes(e.kind)||(['hp_content','image'].includes(e.kind)&&!e.hpId))throw Error('RESTORE_ENTRY_INVALID');keys.add(e.key);(e.hpId&&deleted.has(e.hpId)&&['hp_content','image'].includes(e.kind)?excluded:restore).push(e);}
 return{restore,excluded,requiresDatabaseContentScrub:deleted.size>0&&restore.some(e=>e.kind==='database'),executionAuthorized:false as const};
}
