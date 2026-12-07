import {productImageRestoreEntries,productImageGenerationKey} from '@/lib/media/product-restore-entries';
import type {ProductLibraryState} from '@/lib/media/product-library';
import 'server-only';
import {createHash} from 'node:crypto';
import {planRestoreEntriesV1,type RestoreEntryV1} from './backup-policy-v1';

type Context=Parameters<typeof planRestoreEntriesV1>[1];
type Lab={
 kind:'isolated-fixture';
 readFixture(entry:RestoreEntryV1):Promise<Uint8Array>;
 stageAll(entries:readonly {entry:RestoreEntryV1;bytes:Uint8Array}[]):Promise<void>;
};
const byteLimit=32*1024*1024;

/** Verify an isolated fixture restore before staging any files. Publication/DB import stay separate. */
export async function stageVerifiedFixtureRestoreV1(entries:readonly RestoreEntryV1[],context:Context,lab:Lab){
 if(lab.kind!=='isolated-fixture'||entries.length>100)throw Error('RESTORE_FIXTURE_REQUIRED');
 const plan=planRestoreEntriesV1(entries,context);
 if(plan.requiresDatabaseContentScrub)throw Error('RESTORE_DATABASE_SCRUB_REQUIRED');
 const verified:{entry:RestoreEntryV1;bytes:Uint8Array}[]=[];
 let totalBytes=0;
 for(const entry of plan.restore){
  const bytes=await lab.readFixture(entry);
  totalBytes+=bytes.length;
  if(totalBytes>byteLimit||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('RESTORE_FIXTURE_INTEGRITY');
  if(entry.kind==='hp_publication'){
   let version:unknown;
   try{version=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
   catch{throw Error('RESTORE_PUBLICATION_INVALID');}
   if(!version||typeof version!=='object'||Array.isArray(version)||
    !('site_id' in version)||version.site_id!==entry.hpId){
    throw Error('RESTORE_PUBLICATION_SITE_MISMATCH');
   }
  }
  verified.push({entry,bytes:new Uint8Array(bytes)});
 }
 await lab.stageAll(verified);
 return{verified:verified.length,excluded:plan.excluded.length,publicationAuthorized:false as const};
}

/** Stage the three verified objects for each ready original and keep the deletion ledger authoritative. */
export async function stageVerifiedProductRestoreV1(
 entries:readonly RestoreEntryV1[],
 catalogs:readonly {siteId:string;library:ProductLibraryState}[],
 context:Context,
 lab:Lab,
){
 const objects=catalogs.flatMap(({siteId,library})=>productImageRestoreEntries(siteId,library));
 return stageVerifiedFixtureRestoreV1([...entries,...objects],context,lab);
}

type GenerationTarget=Omit<Lab,'stageAll'>&{
 stageObjectsAndCatalogs(input:{
  objects:readonly {entry:RestoreEntryV1;bytes:Uint8Array}[];
  catalogs:readonly {siteId:string;library:ProductLibraryState}[];
 }):Promise<void>;
};

/** A target must stage bytes and replacement catalog together, and can never publish during restore. */
export async function stageImageBackupGenerationV1(
 generation:string,catalogs:readonly {siteId:string;library:ProductLibraryState}[],context:Context,target:GenerationTarget,
){
 const sites=new Set<string>();
 const objects:RestoreEntryV1[]=[];
 for(const {siteId,library} of catalogs){
  if(sites.has(siteId)||!/^synthetic-[a-z0-9-]{1,90}$/.test(siteId))throw Error('RESTORE_PRODUCT_CATALOG_SCOPE');
  sites.add(siteId);
  objects.push(...productImageRestoreEntries(siteId,library).map(entry=>({
   ...entry,key:productImageGenerationKey(generation,entry.key),
  })));
 }
 return stageVerifiedFixtureRestoreV1(objects,context,{
  kind:target.kind,readFixture:entry=>target.readFixture(entry),
  stageAll:async verified=>{
   const deleted=new Set(context.tombstones.map(tombstone=>tombstone.hpId));
   const surviving=catalogs.filter(({siteId})=>!deleted.has(siteId)).map(({siteId,library})=>({
    siteId,library:{revision:library.revision,images:library.images.filter(image=>image.state==='ready')},
   }));
   await target.stageObjectsAndCatalogs({objects:verified,catalogs:surviving});
  },
 });
}

type PagedImageTarget=Omit<Lab,'stageAll'>&{
 /** Pages remain private, and a replay may only confirm the same content hashes. */
 stagePage(input:{generation:string;siteId:string;offset:number;objects:readonly {entry:RestoreEntryV1;bytes:Uint8Array}[]}):Promise<void>;
 /** The sink checks all expected staged objects and atomically installs an isolated DB catalog. */
 finish(input:{generation:string;siteId:string;expected:readonly RestoreEntryV1[];library:ProductLibraryState}):Promise<void>;
};

function imageBackupRestorePlan(generation:string,siteId:string,library:ProductLibraryState,context:Context,target:PagedImageTarget){
 if(target.kind!=='isolated-fixture'||!/^synthetic-[a-z0-9-]{1,90}$/.test(siteId)||
  !/^qa-[a-z0-9-]{1,64}$/.test(generation)||library.images.length>500)throw Error('RESTORE_PRODUCT_CATALOG_SCOPE');
 const original=structuredClone(library);
 const entries=productImageRestoreEntries(siteId,original).map(entry=>({
  ...entry,key:productImageGenerationKey(generation,entry.key),
 }));
 const plan=planRestoreEntriesV1(entries,context);
 return {entries,plan,original};
}

/** Stage one bounded page. The caller can persist the returned cursor between invocations. */
export async function stageImageBackupRestorePageV1(
 generation:string,siteId:string,library:ProductLibraryState,context:Context,target:PagedImageTarget,
 cursor:{offset:number;manifestSha256:string}|null,
){
 const {entries,plan,original}=imageBackupRestorePlan(generation,siteId,library,context,target);
 const manifestSha256=createHash('sha256').update(JSON.stringify({generation,siteId,entries,original})).digest('hex');
 if(context.tombstones.some(tombstone=>tombstone.hpId===siteId)){
  return {next:null,manifestSha256,verified:0,excluded:plan.excluded.length};
 }
 const offset=cursor?.offset??0;
 if(!Number.isSafeInteger(offset)||offset<0||offset%16!==0||
  (cursor!==null&&(cursor.manifestSha256!==manifestSha256||offset>=plan.restore.length)))throw Error('RESTORE_PRODUCT_CURSOR');
 const page=plan.restore.slice(offset,offset+16);
 if(page.length)await stageVerifiedFixtureRestoreV1(page,context,{
  kind:target.kind,readFixture:entry=>target.readFixture(entry),
  stageAll:objects=>target.stagePage({generation,siteId,offset,objects}),
 });
 const next=offset+page.length<plan.restore.length?{offset:offset+page.length,manifestSha256}:null;
 return {next,manifestSha256,verified:page.length,excluded:0};
}

export async function stageFullImageBackupGenerationV1(
 generation:string,siteId:string,library:ProductLibraryState,context:Context,target:PagedImageTarget,
 latestDeletionLedger:()=>Promise<Pick<Context,'asOf'|'tombstones'|'tombstonesCheckedThrough'>>,
){
 const {plan,original}=imageBackupRestorePlan(generation,siteId,library,context,target);
 if(context.tombstones.some(tombstone=>tombstone.hpId===siteId)){
  return {verified:0,excluded:plan.excluded.length,publicationAuthorized:false as const};
 }
 for(let offset=0;offset<plan.restore.length;offset+=16){
  await stageVerifiedFixtureRestoreV1(plan.restore.slice(offset,offset+16),context,{
   kind:target.kind,readFixture:entry=>target.readFixture(entry),
   stageAll:objects=>target.stagePage({generation,siteId,offset,objects}),
  });
 }
 return finishImageBackupRestoreV1(generation,siteId,original,context,target,latestDeletionLedger);
}

/** The destination verifies every expected object before installing its private catalog. */
export async function finishImageBackupRestoreV1(
 generation:string,siteId:string,library:ProductLibraryState,context:Context,target:PagedImageTarget,
 latestDeletionLedger:()=>Promise<Pick<Context,'asOf'|'tombstones'|'tombstonesCheckedThrough'>>,
){
 const {entries,plan,original}=imageBackupRestorePlan(generation,siteId,library,context,target);
 if(plan.excluded.length||context.tombstones.some(tombstone=>tombstone.hpId===siteId))throw Error('RESTORE_DELETION_LEDGER_CHANGED');
 const latest={...context,...await latestDeletionLedger()};
 if(Date.parse(latest.asOf)<Date.parse(context.asOf)||
    latest.tombstones.some(tombstone=>tombstone.hpId===siteId)||
    planRestoreEntriesV1(entries,latest).excluded.length){
  throw Error('RESTORE_DELETION_LEDGER_CHANGED');
 }
 await target.finish({generation,siteId,expected:plan.restore,
  library:{revision:original.revision,images:original.images.filter(image=>image.state==='ready')}});
 return {verified:plan.restore.length,excluded:0,publicationAuthorized:false as const};
}
