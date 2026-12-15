'use strict';

const {load}=require('../../tests/load-ts.cjs');

async function main(){
 const [generation,digest,...extra]=process.argv.slice(2);
 if(extra.length||!/^qa-[a-z0-9-]{1,64}$/.test(generation??'')||!/^[a-f0-9]{64}$/.test(digest??'')){
  console.error('Usage: node scripts/service-backup/restore-qa.cjs <qa-generation> <manifest-sha256>');
  process.exitCode=2;
  return;
 }
 const daily=/^qa-daily-v2-20\d{2}-\d{2}-\d{2}$/.test(generation);
 const required=['SALES_STAGE5_BACKUP_READER_URL','SALES_DOCUMENT_ORIGINALS_ORIGIN',
  ...(daily?['SALES_STAGE5_DAILY_STORAGE_SECRET','SALES_STAGE5_DAILY_ENCRYPTION_KEY']:
   ['SALES_DOCUMENT_BACKUP_CONTROL_SECRET','SALES_DOCUMENT_BACKUP_ENCRYPTION_KEY'])];
 if(required.some(key=>!process.env[key])){
  console.error('Restore stopped: required QA connection settings are missing.');
  process.exitCode=2;
  return;
 }
 const {restoreStage5HostedCopyLocally}=load('src/lib/service-ledger/stage5-backup-restore-local.ts');
 const result=await restoreStage5HostedCopyLocally(generation,digest);
 console.log(JSON.stringify({directory:result.directory,verified:result.verified,excluded:result.excluded,
  scrubbedDatabase:result.scrubbedDatabase,publicationAuthorized:result.publicationAuthorized}));
}

main().catch(()=>{
 console.error('Restore stopped before a successful receipt. Check the generation, environment and current deletion evidence.');
 process.exitCode=1;
});
