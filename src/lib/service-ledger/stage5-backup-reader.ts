import 'server-only';
import postgres from 'postgres';

const project='mesexqltlpybptifwsox';
const login='sakupage_stage5_backup_login';

async function readFixture(connection:string,query:string){
 const url=new URL(connection);
 if(url.protocol!=='postgresql:'||url.pathname!=='/postgres'||url.search||url.hash||
  url.username!==login+'.'+project||!url.password||url.port!=='5432'||
  !/^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname)){
  throw Error('BACKUP_READER_CONFIGURATION');
 }
 const sql=postgres(connection,{ssl:'verify-full',max:1,connect_timeout:5,prepare:false});
 try{
  return await sql.begin('read only',async tx=>{
   await tx.unsafe('set local role sakupage_stage5_backup_reader');
   await tx.unsafe("set local statement_timeout = '10s'");
   const [row]=await tx.unsafe(query);
   if(!row?.snapshot)throw Error('BACKUP_READER_EMPTY');
   return row.snapshot;
  });
 }finally{
  await sql.end({timeout:2});
 }
}

export function readStage5BackupFixture(connection:string){
 return readFixture(connection,'select stage5_backup_reader.capture_fixture() as snapshot');
}

export function readStage5RestoreSafety(connection:string){
 return readFixture(connection,'select stage5_backup_reader.restore_safety() as snapshot');
}
