import 'server-only';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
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
