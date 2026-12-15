import 'server-only';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {encryptedDocumentBackupV1} from './document-backup-v1';
import {HttpStage5BackupObjects} from './http-document-objects-v1';
import {readStage5RestoreSafety} from './stage5-backup-reader';
import {stage5RestoreGeneration} from './stage5-backup-restore';

type RestoreContext=Parameters<typeof stage5RestoreGeneration>[2];
type BackupReader=Parameters<typeof stage5RestoreGeneration>[3];

/** Stage an immutable copy on the local machine. The receipt is written last. */
export async function restoreStage5ToLocalDirectory(
 generation:string,manifestSha256:string,context:RestoreContext,backup:BackupReader,
){
 const directory=await mkdtemp(join(tmpdir(),'sakupage-stage5-restore-'));
 const result=await stage5RestoreGeneration(generation,manifestSha256,context,backup,{
  kind:'isolated-fixture',
  async stageAll(items){
   const prefix='generations/'+generation+'/';
   for(const {entry,bytes} of items){
    const segments=entry.key.slice(prefix.length).split('/');
    if(!entry.key.startsWith(prefix)||segments.some(part=>!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(part))){
     throw Error('BACKUP_RESTORE_LOCAL_PATH');
    }
    const target=join(directory,'objects',...segments);
    await mkdir(dirname(target),{recursive:true,mode:0o700});
    await writeFile(target,bytes,{flag:'wx',mode:0o600});
    const staged=await readFile(target);
    if(staged.length!==bytes.length||createHash('sha256').update(staged).digest('hex')!==entry.sha256){
     throw Error('BACKUP_RESTORE_LOCAL_INTEGRITY');
    }
   }
   const receipt={generation,manifestSha256,items:items.map(({entry,bytes})=>({...entry,bytes:bytes.length}))};
   await writeFile(join(directory,'verified.json'),JSON.stringify(receipt),{flag:'wx',mode:0o600});
  },
 });
 return {...result,directory};
}

/** Read one approved generation and apply current deletion evidence before local staging. */
export async function restoreStage5HostedCopyLocally(generation:string,manifestSha256:string){
 const origin=process.env.SALES_DOCUMENT_ORIGINALS_ORIGIN??'';
 if(!/^qa-[a-z0-9-]{1,64}$/.test(generation)||!/^[a-f0-9]{64}$/.test(manifestSha256)||
  !/^https:\/\/sakupage-documents-stage3-qa\.[a-z0-9-]+\.workers\.dev$/.test(origin)){
  throw Error('BACKUP_RESTORE_SCOPE');
 }
 const daily=/^qa-daily-v2-20\d{2}-\d{2}-\d{2}$/.test(generation);
 const backup=encryptedDocumentBackupV1(
  new HttpStage5BackupObjects(origin,process.env[daily?'SALES_STAGE5_DAILY_STORAGE_SECRET':'SALES_DOCUMENT_BACKUP_CONTROL_SECRET']??''),
  process.env[daily?'SALES_STAGE5_DAILY_ENCRYPTION_KEY':'SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY']??'',
 );
 const bytes=await backup.get('generations/'+generation+'/manifest.json');
 if(!bytes||createHash('sha256').update(bytes).digest('hex')!==manifestSha256)throw Error('BACKUP_RESTORE_MANIFEST');
 const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const safety=await readStage5RestoreSafety(process.env.SALES_STAGE5_BACKUP_READER_URL??'');
 if(typeof safety.checkedThrough!=='string'||!Number.isFinite(Date.parse(safety.checkedThrough))||
  Math.abs(Date.now()-Date.parse(safety.checkedThrough))>90_000||!Array.isArray(safety.tombstones)||
  !Array.isArray(safety.retiredImageVariants)){
  throw Error('BACKUP_RESTORE_RETIREMENT_PROOF');
 }
 return restoreStage5ToLocalDirectory(generation,manifestSha256,{
  sourceProject:'mesexqltlpybptifwsox',targetKind:'isolated-local',snapshotAt:manifest.snapshotAt,
  asOf:safety.checkedThrough,tombstonesCheckedThrough:safety.checkedThrough,
  tombstones:safety.tombstones,retiredImageVariants:safety.retiredImageVariants,
 },backup);
}
