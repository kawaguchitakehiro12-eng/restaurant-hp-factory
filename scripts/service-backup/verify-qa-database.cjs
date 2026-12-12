'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const tables = [
 ['customers','customers'],['sites','demo_sites'],['storeContents','store_content'],
 ['publishedVersions','hp_published_versions'],['imageCatalogs','hp_product_image_catalog'],
 ['contracts','sales_contracts'],['contractEvidence','sales_contract_evidence'],
 ['invoices','sales_invoices'],['paymentAttempts','sales_payment_attempts'],
 ['paymentEvents','sales_payment_events'],['refunds','sales_refunds'],
 ['documents','sales_documents'],['documentFiles','sales_document_files'],
];
const issueTriggers = [
 ['sales_invoices','sales_invoice_document_v3'],
 ['sales_payment_events','sales_receipt_document_v3'],
 ['sales_contract_evidence','sales_confirmation_document_v3'],
];
const schemaFiles = [
 'tests/postgres/bootstrap.sql',
 'supabase/migrations/001_initial_schema.sql',
 ...['service-ledger-v2-preview','service-finance-v3-preview',
  'service-document-file-v1-preview','hp-product-image-catalog-v2.LOCAL',
 ].map(name => 'supabase/proposals/' + name + '.sql'),
];
const approvedSites = ['synthetic-hp-customer-qa-20261206','synthetic-stripe-notice-qa-20261207'];

function loadSnapshot(directory,digest){
 const receipt = JSON.parse(fs.readFileSync(path.join(directory,'verified.json'),'utf8'));
 if(!/^qa-[a-z0-9-]{1,64}$/.test(receipt.generation) || receipt.manifestSha256 !== digest){
  throw Error('RESTORE_RECEIPT_MISMATCH');
 }
 const database = receipt.items.filter(item => item.kind === 'database');
 const bytes = fs.readFileSync(path.join(directory,'objects','database.json'));
 if(database.length !== 1 || database[0].key !== 'generations/'+receipt.generation+'/database.json' ||
  database[0].bytes !== bytes.length ||
  createHash('sha256').update(bytes).digest('hex') !== database[0].sha256){
  throw Error('RESTORE_DATABASE_HASH_MISMATCH');
 }
 const snapshot = JSON.parse(bytes.toString('utf8'));
 if(tables.some(([field]) => !Array.isArray(snapshot[field])) ||
  JSON.stringify(snapshot.sites.map(site => site.id).sort()) !== JSON.stringify(approvedSites) ||
  snapshot.sites.some(site => Object.hasOwn(site,'initial_password')) ||
  snapshot.customers.some(customer => Object.hasOwn(customer,'auth_user_id'))){
  throw Error('RESTORE_SNAPSHOT_SCOPE');
 }
 return snapshot;
}

function verifyDatabase(snapshot,bin){
 const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(),'sakupage-stage5-native-')),'db');
 const run = (name,args,input) => spawnSync(path.join(bin,name+'.exe'),args,{
  input,encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:3000000,
 });
 if(run('initdb',['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--no-locale']).status !== 0){
  throw Error('RESTORE_INIT_FAILED');
 }
 // Single-user mode starts no database listener.
 function sql(label,query){
  const input=query.replace(/\r?\n[ \t]*\r?\n/g,'\n')+'\n\n';
  const r=run('postgres',['--single','-j','-D',data,'-c','log_error_verbosity=verbose','postgres'],input);
  const error=/ERROR:\s+([A-Z0-9]{5})/.exec(r.stderr??'');
  if(error||r.status!==0)throw Error(label+' '+(error?.[1]??'FAILED'));
  return r.stdout;
 }
 for(const file of schemaFiles)sql('RESTORE_SCHEMA',fs.readFileSync(path.join(root,file),'utf8'));
 const publication=fs.readFileSync(path.join(root,'supabase/proposals/service-publication-versions-v2-preview.sql'),'utf8');
 const end=publication.indexOf('-- Lock the write paths');
 if(end<0)throw Error('RESTORE_PUBLICATION_SCHEMA');
 sql('RESTORE_PUBLICATION_SCHEMA',publication.slice(0,end)+'\ncommit;');

 const actorIds=new Set([
  ...snapshot.sites.map(row=>row.current_staff_id),
  ...snapshot.contracts.map(row=>row.acquired_by),
  ...snapshot.refunds.map(row=>row.actor_id),
 ].filter(Boolean));
 const statements=['begin;'];
 for(const [table,trigger] of issueTriggers)statements.push('alter table public.'+table+' disable trigger '+trigger+';');
 for(const id of actorIds){
  if(!/^[a-f0-9-]{36}$/.test(id))throw Error('RESTORE_ACTOR_REFERENCE');
  statements.push("insert into auth.users(id) values('"+id+"'); insert into public.service_staff values('"+id+"','staff',false);");
 }
 for(const [field,table] of tables){
  const rows=Buffer.from(JSON.stringify(snapshot[field]),'utf8').toString('base64');
  const source='select * from jsonb_populate_recordset(null::public.'+table+
   ",convert_from(decode('"+rows+"','base64'),'UTF8')::jsonb)";
  statements.push('insert into public.'+table+' '+source+';');
  statements.push('do $$ begin if exists ((select * from public.'+table+') except all ('+source+
   ')) or (select count(*) from public.'+table+') <> '+snapshot[field].length+
   " then raise exception 'RESTORE_ROW_MISMATCH'; end if; end $$;");
 }
 for(const [table,trigger] of issueTriggers)statements.push('alter table public.'+table+' enable trigger '+trigger+';');
 statements.push('commit;');
 sql('RESTORE_APPLICATION_TABLES',statements.join('\n'));
 return {tables:tables.length,rows:tables.reduce((sum,[field])=>sum+snapshot[field].length,0),
  originals:snapshot.documentFiles.length,inactiveActorReferences:actorIds.size};
}

try{
 const [directory,digest,bin,...extra]=process.argv.slice(2);
 if(!directory||!/^[a-f0-9]{64}$/.test(digest??'')||!bin||extra.length){
  throw Error('Usage: node scripts/service-backup/verify-qa-database.cjs <restore directory> <manifest SHA-256> <local PG bin directory>');
 }
 console.log(JSON.stringify(verifyDatabase(loadSnapshot(directory,digest),path.resolve(bin))));
}catch(error){
 console.error(error.message);
 process.exitCode=1;
}
