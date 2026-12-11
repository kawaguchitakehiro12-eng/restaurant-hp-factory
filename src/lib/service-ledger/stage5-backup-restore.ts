import 'server-only';
import {createHash} from 'node:crypto';
import {planRestoreEntriesV1} from './backup-policy-v1';
import {stageVerifiedFixtureRestoreV1} from './isolated-restore-v1';
import {planStage5Backup,verifyStage5BackupReadback} from './stage5-backup-manifest';

type Context=Parameters<typeof stageVerifiedFixtureRestoreV1>[1]&{
 retiredImageVariants:readonly {siteId:string;variantIds:readonly string[]}[];
};
type Lab=Omit<Parameters<typeof stageVerifiedFixtureRestoreV1>[2],'readFixture'>;
type Reader=Pick<ReturnType<typeof import('./document-backup-v1').encryptedDocumentBackupV1>,'kind'|'get'>;
const sha256=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const decode=(bytes:Uint8Array)=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));

/** Restore preparation writes only to an isolated staging target. */
export async function stage5RestoreGeneration(
 generation:string,manifestSha256:string,context:Context,backup:Reader,lab:Lab,
){
 if(!/^qa-[a-z0-9-]{1,64}$/.test(generation)||!/^[a-f0-9]{64}$/.test(manifestSha256)||
  context.sourceProject!=='mesexqltlpybptifwsox'||context.targetKind!=='isolated-local'||
  backup.kind!=='encrypted-document-backup'||lab.kind!=='isolated-fixture'){
  throw Error('BACKUP_RESTORE_SCOPE');
 }
 const prefix='generations/'+generation+'/';
 const manifestBytes=await backup.get(prefix+'manifest.json');
 if(!manifestBytes||sha256(manifestBytes)!==manifestSha256)throw Error('BACKUP_RESTORE_MANIFEST');
 const manifest=decode(manifestBytes);
 if(!manifest||manifest.generation!==generation||manifest.snapshotAt!==context.snapshotAt||
  !Array.isArray(manifest.entries)||manifest.entries.length>100)throw Error('BACKUP_RESTORE_MANIFEST');
 const database=await backup.get(prefix+'database.json');
 if(!database)throw Error('BACKUP_RESTORE_DATABASE');
 const snapshot=decode(database);
 const plan=planStage5Backup(generation,snapshot);
 if(plan.snapshotAt!==context.snapshotAt||plan.blobs[0].entry.sha256!==sha256(database)){
  throw Error('BACKUP_RESTORE_DATABASE');
 }
 const checked=verifyStage5BackupReadback(plan,manifest.entries);
 const restorePlan=planRestoreEntriesV1(checked.entries,context);
 const reserved=new Set(context.retiredImageVariants.flatMap(receipt=>{
  if(receipt.siteId!=='synthetic-hp-customer-qa-20261206'||!Array.isArray(receipt.variantIds)||
   receipt.variantIds.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('BACKUP_RESTORE_RETIREMENT_PROOF');
  return receipt.variantIds.map(id=>prefix+'sites/'+receipt.siteId+'/'+id+'.webp');
 }));
 if(restorePlan.restore.some(entry=>entry.kind==='image'&&reserved.has(entry.key))){
  throw Error('BACKUP_RESTORE_RETIRED_IMAGE');
 }
 const databaseEntry=plan.blobs[0].entry;
 let scrubbed:Uint8Array|null=null;
 if(restorePlan.requiresDatabaseContentScrub){
  const deleted=new Set(context.tombstones.map(item=>item.hpId));
  const retained=Object.fromEntries(
   ['contracts','contractEvidence','invoices','paymentEvents','paymentAttempts','refunds','documentFiles'].map(key=>{
    if(!Array.isArray(snapshot[key]))throw Error('BACKUP_RESTORE_FINANCIAL_SNAPSHOT');
    return [key,snapshot[key]];
   }),
  );
  scrubbed=new TextEncoder().encode(JSON.stringify({
   snapshotAt:snapshot.snapshotAt,
   sites:planStageSites(snapshot.sites,deleted),
   storeContents:planStageSites(snapshot.storeContents??[],deleted),
   publishedVersions:planStageSites(snapshot.publishedVersions,deleted),
   imageCatalogs:planStageSites(snapshot.imageCatalogs,deleted),
   ...retained,
  }));
 }
 const entries=scrubbed?checked.entries.filter(entry=>entry.kind!=='database'):checked.entries;
 const result=await stageVerifiedFixtureRestoreV1(entries,context,{
  ...lab,
  async readFixture(entry){
   const bytes=entry.kind==='database'?database:await backup.get(entry.key);
   if(!bytes)throw Error('BACKUP_RESTORE_OBJECT_MISSING');
   return bytes;
  },
  async stageAll(items){
   if(!scrubbed){await lab.stageAll(items);return;}
   const bytes=scrubbed;
   if(items.reduce((total,item)=>total+item.bytes.length,bytes.length)>32*1024*1024)throw Error('BACKUP_RESTORE_SIZE');
   await lab.stageAll([...items,{entry:{...databaseEntry,sha256:sha256(bytes)},bytes}]);
  },
 });
 return {...result,verified:result.verified+(scrubbed?1:0),scrubbedDatabase:scrubbed!==null};
}

function planStageSites<T extends {id?:string;site_id?:string}>(rows:readonly T[],deleted:ReadonlySet<string>){
 return rows.filter(row=>{
  const id=row.site_id??row.id;
  if(typeof id!=='string')throw Error('BACKUP_RESTORE_SITE_BINDING');
  return !deleted.has(id);
 });
}
