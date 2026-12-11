import {civilDate} from '@/lib/operations/model';
type Generation={id:string;kind:'daily'|'monthly';createdAt:string;verified:boolean;objects:readonly {key:string;bytes:number;sha256:string}[]};
const hash=/^[a-f0-9]{64}$/;
function safeKey(value:unknown):value is string{return typeof value==='string'&&value.length>0&&value.length<=1024&&!/[\\:\u0000-\u001f]/.test(value)&&!value.startsWith('/')&&value.split('/').every(s=>Boolean(s)&&s!=='.'&&s!=='..');}
function timestamp(instant:string){
 if(!/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(instant))throw Error('BACKUP_TIME_INVALID');
 civilDate(instant.slice(0,10));
 const parsed=Date.parse(instant);
 if(!Number.isFinite(parsed))throw Error('BACKUP_TIME_INVALID');
 return parsed;
}
function jstDate(instant:string){return civilDate(new Date(timestamp(instant)+9*3600000).toISOString().slice(0,10));}
function weekStart(day:string){
 const date=new Date(day+'T00:00:00Z');
 date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
 return date.toISOString().slice(0,10);
}
/** Metadata planning only. Never deletes files, shortens retention or changes paid settings. */
export function backupRetentionPlanV1(generations:readonly Generation[],asOf:string,restoreVerified:boolean,freeStorageBytes:number){
 const today=jstDate(asOf),month=today.slice(0,7),dateMs=Date.parse(today+'T00:00:00Z'),earliestDay=new Date(dateMs-6*86400000).toISOString().slice(0,10),earliestWeek=new Date(Date.parse(weekStart(today)+'T00:00:00Z')-21*86400000).toISOString().slice(0,10),[year,m]=month.split('-').map(Number),earliestMonth=new Date(Date.UTC(year,m-3,1)).toISOString().slice(0,7);
 if(!Number.isSafeInteger(freeStorageBytes)||freeStorageBytes<1||typeof restoreVerified!=='boolean')throw Error('BACKUP_BUDGET_INVALID');
 const ids=new Set<string>(),objects=new Map<string,{bytes:number;sha256:string}>(),retained=new Set<string>(),eligible:string[]=[],daily=new Map<string,Generation>(),monthly=new Map<string,Generation>(),weekly=new Map<string,Generation>(),unverified:string[]=[];
 for(const g of generations){if(!g.id||ids.has(g.id)||!['daily','monthly'].includes(g.kind)||typeof g.verified!=='boolean'||Date.parse(g.createdAt)>Date.parse(asOf)||!Array.isArray(g.objects)||(g.verified&&g.objects.length===0))throw Error('BACKUP_GENERATION_INVALID');ids.add(g.id);const day=jstDate(g.createdAt);
  for(const o of g.objects){if(!safeKey(o.key)||!hash.test(o.sha256)||!Number.isSafeInteger(o.bytes)||o.bytes<1)throw Error('BACKUP_OBJECT_INVALID');const prior=objects.get(o.key);if(prior&&(prior.bytes!==o.bytes||prior.sha256!==o.sha256))throw Error('BACKUP_OBJECT_CONFLICT');objects.set(o.key,{bytes:o.bytes,sha256:o.sha256});}
  if(!g.verified){unverified.push(g.id);retained.add(g.id);continue;}
  const keepLatest=(group:Map<string,Generation>,period:string)=>{
   const prior=group.get(period);
   if(!prior||Date.parse(prior.createdAt)<Date.parse(g.createdAt))group.set(period,g);
  };
  keepLatest(monthly,day.slice(0,7));
  if(g.kind==='daily'){
   keepLatest(daily,day);
   keepLatest(weekly,weekStart(day));
  }
 }
 for(const [day,g]of daily)if(day>=earliestDay)retained.add(g.id);
 for(const [week,g]of weekly)if(week>=earliestWeek)retained.add(g.id);
 for(const [period,g]of monthly)if(period>=earliestMonth)retained.add(g.id);
 for(const g of generations)if(!retained.has(g.id)){if(restoreVerified)eligible.push(g.id);else retained.add(g.id);}
 const uniqueBytes=[...objects.values()].reduce((sum,o)=>{const n=sum+o.bytes;if(!Number.isSafeInteger(n))throw Error('BACKUP_SIZE_OVERFLOW');return n;},0),missingDays:string[]=[];
 for(let n=0;n<7;n++){const day=new Date(dateMs-n*86400000).toISOString().slice(0,10);if(!daily.has(day))missingDays.push(day);}
 return{retainedIds:[...retained],policyEligibleReferenceIds:eligible,unverifiedIds:unverified,missingDailyDates:missingDays,uniqueStoredBytes:uniqueBytes,freeStorageBytes,usageRatio:uniqueBytes/freeStorageBytes,capacityAlert:uniqueBytes>=freeStorageBytes*0.8,exceedsFreeStorage:uniqueBytes>freeStorageBytes,physicalDeletionAuthorized:false as const,retentionReduced:false as const};
}
export type RestoreEntryV1={hpId:string|null;kind:'database'|'hp_content'|'hp_publication'|'image'|'financial_document';key:string;sha256:string};
/** Latest independently retained deletion ledger must be consulted, not merely the old DB snapshot. */
export function planRestoreEntriesV1(entries:readonly RestoreEntryV1[],context:{sourceProject:string;targetKind:'isolated-local';snapshotAt:string;tombstonesCheckedThrough:string;asOf:string;tombstones:readonly {hpId:string;deletedAt:string}[]}){
 if(context.sourceProject!=='mesexqltlpybptifwsox'||context.targetKind!=='isolated-local')throw Error('RESTORE_ENVIRONMENT_DENIED');
 const asOf=timestamp(context.asOf);
 if(timestamp(context.snapshotAt)>asOf||timestamp(context.tombstonesCheckedThrough)<asOf)throw Error('RESTORE_TOMBSTONE_LEDGER_STALE');
 const deleted=new Set<string>();for(const t of context.tombstones){if(!t.hpId||timestamp(t.deletedAt)>asOf)throw Error('RESTORE_TOMBSTONE_INVALID');deleted.add(t.hpId);}
 const restore:RestoreEntryV1[]=[],excluded:RestoreEntryV1[]=[],keys=new Set<string>();
 const removableKinds=new Set(['hp_content','hp_publication','image']);
 for(const entry of entries){
  const removable=removableKinds.has(entry.kind);
  if(!safeKey(entry.key)||keys.has(entry.key)||!hash.test(entry.sha256)||
   (!removable&&entry.kind!=='database'&&entry.kind!=='financial_document')||(removable&&!entry.hpId)){
   throw Error('RESTORE_ENTRY_INVALID');
  }
  keys.add(entry.key);
  (removable&&entry.hpId&&deleted.has(entry.hpId)?excluded:restore).push(entry);
 }
 return{restore,excluded,requiresDatabaseContentScrub:deleted.size>0&&restore.some(e=>e.kind==='database'),executionAuthorized:false as const};
}
