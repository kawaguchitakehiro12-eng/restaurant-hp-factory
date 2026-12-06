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
  verified.push({entry,bytes:new Uint8Array(bytes)});
 }
 await lab.stageAll(verified);
 return{verified:verified.length,excluded:plan.excluded.length,publicationAuthorized:false as const};
}
