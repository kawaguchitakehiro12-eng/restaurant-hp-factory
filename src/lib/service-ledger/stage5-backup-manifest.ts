import 'server-only';
import {createHash} from 'node:crypto';
import {productImageRestoreEntries,productImageGenerationKey} from '@/lib/media/product-restore-entries';
import type {ProductLibraryState} from '@/lib/media/product-library';
import type {RestoreEntryV1} from './backup-policy-v1';

type Snapshot = {
 snapshotAt:string;
 sites:readonly {id:string}[];
 storeContents?:readonly {site_id:string}[];
 publishedVersions:readonly {site_id:string}[];
 imageCatalogs:readonly {site_id:string;document:ProductLibraryState}[];
 documentFiles:readonly {site_id:string;object_key:string;pdf_sha:string;byte_size:number}[];
};
type Receipt=RestoreEntryV1&{bytes:number};
const fixtureSites=['synthetic-hp-customer-qa-20261206','synthetic-stripe-notice-qa-20261207'];
const sha256=(value:Uint8Array)=>createHash('sha256').update(value).digest('hex');

/** Plan the exact inventory before any backup writes. */
export function planStage5Backup(generation:string,snapshot:Snapshot){
 if(!/^qa-[a-z0-9-]{1,64}$/.test(generation)||
  !Number.isFinite(Date.parse(snapshot.snapshotAt))||
  JSON.stringify(snapshot.sites.map(site=>site.id).sort())!==JSON.stringify(fixtureSites)){
  throw Error('BACKUP_GENERATION_SCOPE');
 }
 const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value));
 const prefix='generations/'+generation+'/';
 const database=encode(snapshot);
 const blobs=[{bytes:database,entry:{hpId:null,kind:'database',key:prefix+'database.json',sha256:sha256(database),bytes:database.length} as Receipt}];
 const draftSites=snapshot.storeContents?.map(draft=>draft.site_id)??[];
 if(draftSites.some(site=>!fixtureSites.includes(site))||new Set(draftSites).size!==draftSites.length){
  throw Error('BACKUP_DRAFT_SCOPE');
 }
 const published=new Set<string>();
 for(const version of snapshot.publishedVersions){
  if(!fixtureSites.includes(version.site_id)||published.has(version.site_id))throw Error('BACKUP_PUBLICATION_SCOPE');
  published.add(version.site_id);
  const bytes=encode(version);
  blobs.push({bytes,entry:{hpId:version.site_id,kind:'hp_publication',key:prefix+'published/'+version.site_id+'.json',sha256:sha256(bytes),bytes:bytes.length}});
 }
 const catalogSites=new Set(snapshot.imageCatalogs.map(catalog=>catalog.site_id));
 if(catalogSites.size!==snapshot.imageCatalogs.length||[...catalogSites].some(site=>!fixtureSites.includes(site)))throw Error('BACKUP_IMAGE_SCOPE');
 const imageInventory=snapshot.imageCatalogs.flatMap(({site_id,document})=>{
  const sizes=new Map(document.images.flatMap(image=>image.variants.map(variant=>[variant.key,variant.bytes] as const)));
  return productImageRestoreEntries(site_id,document).map(entry=>({
   ...entry,key:productImageGenerationKey(generation,entry.key),bytes:sizes.get(entry.key)??0,
  }));
 });
 const documents:Receipt[]=snapshot.documentFiles.map(file=>{
  if(!fixtureSites.includes(file.site_id)||!file.object_key.startsWith('private-documents/'))throw Error('BACKUP_DOCUMENT_SCOPE');
  return {hpId:file.site_id,kind:'financial_document',key:prefix+file.object_key,sha256:file.pdf_sha,bytes:file.byte_size};
 });
 const expected=[...blobs.map(blob=>blob.entry),...imageInventory,...documents];
 return {generation,snapshotAt:snapshot.snapshotAt,entries:expected,blobs};
}

export function verifyStage5BackupReadback(plan:ReturnType<typeof planStage5Backup>,readback:readonly Receipt[]){
 const expected=plan.entries;
 const actual=new Map(readback.map(item=>[item.key,item]));
 if(actual.size!==readback.length||expected.length!==actual.size||new Set(expected.map(item=>item.key)).size!==expected.length||
  expected.some(item=>{
   const saved=actual.get(item.key);
   return !saved||!Number.isSafeInteger(item.bytes)||item.bytes<=0||!/^[a-f0-9]{64}$/.test(item.sha256)||
    saved.hpId!==item.hpId||saved.kind!==item.kind||saved.bytes!==item.bytes||saved.sha256!==item.sha256;
  })){
  throw Error('BACKUP_GENERATION_INCOMPLETE');
 }
 return {generation:plan.generation,snapshotAt:plan.snapshotAt,entries:expected};
}

type EncryptedStore = ReturnType<typeof import('./document-backup-v1').encryptedDocumentBackupV1>;
type SourceReader = (entry:Receipt,sourceKey:string)=>Promise<Uint8Array|null>;

/** Save the manifest last. A retry can reuse only byte-identical objects. */
export async function saveStage5BackupGeneration(
 plan:ReturnType<typeof planStage5Backup>,
 readSource:SourceReader,
 backup:EncryptedStore,
){
 if(backup.kind!=='encrypted-document-backup'||plan.entries.length>100)throw Error('BACKUP_GENERATION_STORE');
 const manifest=verifyStage5BackupReadback(plan,plan.entries);
 const prefix='generations/'+manifest.generation+'/';
 const blobs=new Map(plan.blobs.map(blob=>[blob.entry.key,blob.bytes]));
 const manifestKey=prefix+'manifest.json';
 const manifestBytes=new TextEncoder().encode(JSON.stringify(manifest));
 const currentManifest=await backup.get(manifestKey);
 if(currentManifest&&sha256(currentManifest)!==sha256(manifestBytes))throw Error('BACKUP_GENERATION_CONFLICT');
 let total=0;
 for(const entry of manifest.entries){
  total+=entry.bytes;
  if(total>32*1024*1024||!entry.key.startsWith(prefix))throw Error('BACKUP_GENERATION_SIZE_OR_SCOPE');
  const matches=(bytes:Uint8Array|null)=>bytes?.length===entry.bytes&&sha256(bytes)===entry.sha256;
  let verified=await backup.get(entry.key);
  if(!verified&&!currentManifest){
   const source=blobs.get(entry.key)??await readSource(entry,entry.key.slice(prefix.length));
   if(!source||!matches(source))throw Error('BACKUP_GENERATION_SOURCE');
   await backup.putIfAbsent(entry.key,source);
   verified=await backup.get(entry.key);
  }
  if(!matches(verified))throw Error('BACKUP_GENERATION_READBACK');
 }
 if(!currentManifest)await backup.putIfAbsent(manifestKey,manifestBytes);
 const stored=await backup.get(manifestKey);
 if(!stored||sha256(stored)!==sha256(manifestBytes))throw Error('BACKUP_GENERATION_CONFLICT');
 return {generation:manifest.generation,verifiedCount:manifest.entries.length,manifestSha256:sha256(stored),
  ciphertextBytes:total+stored.length+28*(manifest.entries.length+1)};
}
