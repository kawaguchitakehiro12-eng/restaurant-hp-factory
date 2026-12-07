const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{load}=require('./load-ts.cjs');
const {stageVerifiedFixtureRestoreV1:stage}=load('src/lib/service-ledger/isolated-restore-v1.ts');
const content=Buffer.from('fictional backup'),sha256=createHash('sha256').update(content).digest('hex');
const context={sourceProject:'mesexqltlpybptifwsox',targetKind:'isolated-local',snapshotAt:'2026-11-01T00:00:00Z',
 tombstonesCheckedThrough:'2026-12-02T00:00:00Z',asOf:'2026-12-02T00:00:00Z',
 tombstones:[{hpId:'synthetic-deleted',deletedAt:'2026-12-01T00:00:00Z'}]};
const photo={key:'fixture/photo',sha256,kind:'image',hpId:'synthetic-deleted'};
const financial={key:'fixture/financial',sha256,kind:'financial_document',hpId:'synthetic-deleted'};
test('restore excludes deleted images before fetch and retains exact verified financial bytes',async()=>{
 const reads=[],writes=[];
 const lab={kind:'isolated-fixture',async readFixture(entry){reads.push(entry.key);return content;},async stageAll(items){writes.push(...items);}};
 assert.deepEqual(await stage([photo,financial],context,lab),{verified:1,excluded:1,publicationAuthorized:false});
 assert.deepEqual(reads,['fixture/financial']);
 assert.deepEqual(writes.map(x=>x.entry.key),['fixture/financial']);
});
test('corrupt bytes and database backups requiring scrub cannot reach staging',async()=>{
 let writes=0;
 const lab={kind:'isolated-fixture',async readFixture(){return Buffer.from('corrupt');},async stageAll(){writes++;}};
 await assert.rejects(stage([financial],context,lab),/INTEGRITY/);
 await assert.rejects(stage([{...financial,kind:'database',hpId:null}],context,lab),/SCRUB_REQUIRED/);
 assert.equal(writes,0);
});

test('a published backup is scoped to the same storefront before staging',async()=>{
 const reads=[],writes=[];
 const bytes=Buffer.from(JSON.stringify({site_id:'synthetic-deleted',content:{}}));
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const lab={kind:'isolated-fixture',async readFixture(entry){reads.push(entry.key);return bytes;},async stageAll(items){writes.push(...items);}};
 const deleted={key:'fixture/deleted-publication',sha256,kind:'hp_publication',hpId:'synthetic-deleted'};
 await assert.rejects(stage([{...deleted,key:'fixture/other-publication',hpId:'synthetic-other'}],context,lab),/SITE_MISMATCH/);
 assert.deepEqual(writes,[]);
 assert.deepEqual(await stage([deleted],context,lab),{verified:0,excluded:1,publicationAuthorized:false});
 assert.deepEqual(reads,['fixture/other-publication']);
 assert.deepEqual(await stage([deleted],{...context,tombstones:[]},lab),{verified:1,excluded:0,publicationAuthorized:false});
});

test('a deleted storefront removes all three catalog variants from a staged restore',async()=>{
 const {stageVerifiedProductRestoreV1}=load('src/lib/service-ledger/isolated-restore-v1.ts');
 const catalog={siteId:'synthetic-deleted',library:{revision:1,images:[{state:'ready',variants:['pc','mobile','thumb'].map(name=>({
  id:name,name,hash:sha256,key:'sites/synthetic-deleted/'+name+'.webp',
 }))}]}};
 const reads=[];
 const lab={kind:'isolated-fixture',async readFixture(entry){reads.push(entry.key);return content;},async stageAll(items){assert.equal(items.length,1);}};
 assert.deepEqual(await stageVerifiedProductRestoreV1([financial],[catalog],context,lab),{verified:1,excluded:3,publicationAuthorized:false});
 assert.deepEqual(reads,[financial.key]);
});

test('isolated image generation stages verified objects and the matching surviving DB catalog together',async()=>{
 const {collectProductImageBackupPage}=load('src/lib/media/product-image-backup.ts');
 const {stageImageBackupGenerationV1}=load('src/lib/service-ledger/isolated-restore-v1.ts');
 const siteId='synthetic-live',generation='qa-20261206';
 const library={revision:2,images:[{id:'one',state:'ready',variants:['pc','mobile','thumb'].map(name=>({
  id:name,name,hash:sha256,bytes:content.length,key:'sites/'+siteId+'/'+name+'.webp',
 }))}]};
 const stored=new Map();
 const backup={kind:'isolated-image-backup',get:async key=>stored.get(key)??null,putIfAbsent:async(key,bytes)=>{if(stored.has(key))return false;stored.set(key,bytes);return true;}};
 const page=await collectProductImageBackupPage(generation,siteId,library,{get:async()=>content},backup);
 assert.equal(page.entries.length,3);
 assert.equal(page.nextAfter,null);
 const target={kind:'isolated-fixture',readFixture:entry=>backup.get(entry.key),async stageObjectsAndCatalogs(result){
  this.result=result;
 }};
 assert.deepEqual(await stageImageBackupGenerationV1(generation,[{siteId,library}],context,target),{verified:3,excluded:0,publicationAuthorized:false});
 assert.equal(target.result.objects.length,3);
 assert.deepEqual(target.result.catalogs,[{siteId,library}]);
 const deleted={...context,tombstones:[{hpId:siteId,deletedAt:context.asOf}]};
 assert.deepEqual(await stageImageBackupGenerationV1(generation,[{siteId,library}],deleted,target),{verified:0,excluded:3,publicationAuthorized:false});
 assert.deepEqual(target.result.catalogs,[]);
});

test('500 originals restore as 1500 bounded objects and recheck tombstones before catalog installation',async()=>{
 const {stageFullImageBackupGenerationV1}=load('src/lib/service-ledger/isolated-restore-v1.ts');
 const siteId='synthetic-live',generation='qa-20261206';
 const library={revision:1,images:Array.from({length:500},(_,i)=>({
  state:'ready',variants:['pc','mobile','thumb'].map(name=>({id:i+'-'+name,name,hash:sha256,key:'sites/'+siteId+'/'+i+'-'+name+'.webp'})),
 }))};
 let checked=0,finished=0;
 const target={kind:'isolated-fixture',readFixture:async()=>content,
  async stagePage({offset,objects}){assert.equal(offset,checked);assert.ok(objects.length<=16);checked+=objects.length;},
  async finish({expected,library}){assert.equal(expected.length,1500);assert.equal(library.images.length,500);finished++;}
 };
 assert.equal((await stageFullImageBackupGenerationV1(generation,siteId,library,context,target,async()=>context)).verified,1500);
 assert.equal(finished,1);
 checked=0;
 await assert.rejects(stageFullImageBackupGenerationV1(generation,siteId,library,context,target,async()=>({
  ...context,tombstones:[{hpId:siteId,deletedAt:context.asOf}],
 })),/DELETION_LEDGER_CHANGED/);
 assert.equal(finished,1);
});

test('backup replay reads an object committed before the write acknowledgement was lost',async()=>{
 const {collectProductImageBackupPage}=load('src/lib/media/product-image-backup.ts');
 const site='synthetic-live';
 const library={revision:1,images:[{state:'ready',variants:['pc','mobile','thumb'].map(name=>({
  id:name,name,key:'sites/'+site+'/'+name+'.webp',bytes:content.length,hash:sha256,
 }))}]};
 const stored=new Map();
 let writes=0;
 const backup={kind:'isolated-image-backup',get:async key=>stored.get(key)??null,
  async putIfAbsent(key,bytes){
   assert.equal(stored.has(key),false);
   stored.set(key,bytes);
   if(++writes===1)throw Error('connection lost after commit');
   return true;
  }};
 const collect=()=>collectProductImageBackupPage('qa-interrupted',site,library,{get:async()=>content},backup);
 await assert.rejects(collect,/connection lost/);
 assert.equal(stored.size,1);
 const receipt=await collect();
 assert.equal(receipt.entries.length,3);
 assert.equal(receipt.nextAfter,null);
 assert.deepEqual(await collect(),receipt);
 assert.equal(writes,3);
});

test('500 images complete collection and cursor-based staging after replaying a verified page',async()=>{
 const {collectProductImageBackupPage}=load('src/lib/media/product-image-backup.ts');
 const {stageImageBackupRestorePageV1,finishImageBackupRestoreV1}=load('src/lib/service-ledger/isolated-restore-v1.ts');
 const siteId='synthetic-live',generation='qa-maximum';
 const library={revision:1,images:Array.from({length:500},(_,i)=>({state:'ready',
  variants:['pc','mobile','thumb'].map(name=>({
   id:i+'-'+name,name,hash:sha256,bytes:content.length,key:'sites/'+siteId+'/'+i+'-'+name+'.webp',
  })),
 }))};
 const stored=new Map(), staged=new Map();
 let writes=0,installed=0;
 const backup={kind:'isolated-image-backup',get:async key=>stored.get(key)??null,
  async putIfAbsent(key,bytes){assert(!stored.has(key));stored.set(key,bytes);writes++;return true;}};
 const collect=after=>collectProductImageBackupPage(generation,siteId,library,{get:async()=>content},backup,after);
 let after=null, collected=0, pages=0;
 do{
  const page=await collect(after);
  if(pages===46)assert.deepEqual(await collect(after),page);
  pages++;
  collected+=page.entries.length;
  assert(page.entries.length<=16);
  after=page.nextAfter;
 }while(after!==null);
 assert.equal(pages,94);
 assert.equal(collected,1500);
 assert.equal(writes,1500);
 const target={kind:'isolated-fixture',readFixture:async entry=>stored.get(entry.key),
  async stagePage({offset,objects}){
   const keys=objects.map(({entry})=>entry.key);
   if(staged.has(offset))assert.deepEqual(staged.get(offset),keys);
   staged.set(offset,keys);
  },
  async finish({expected,library}){
   assert.equal(library.images.length,500);
   assert.deepEqual([...staged.values()].flat(),expected.map(entry=>entry.key));
   installed++;
  },
 };
 const stagePage=cursor=>stageImageBackupRestorePageV1(generation,siteId,library,context,target,cursor);
 let cursor=null;
 do{
  const page=await stagePage(cursor);
  if(cursor?.offset===736)assert.deepEqual(await stagePage(cursor),page);
  cursor=page.next;
 }while(cursor!==null);
 assert.equal(staged.size,94);
 assert.equal(installed,0);
 const receipt=await finishImageBackupRestoreV1(generation,siteId,library,context,target,async()=>context);
 assert.deepEqual(receipt,{verified:1500,excluded:0,publicationAuthorized:false});
 assert.equal(installed,1);
});

test('image restore resumes at a bounded private page and refuses a changed catalog',async()=>{
 const {stageImageBackupRestorePageV1,finishImageBackupRestoreV1}=load('src/lib/service-ledger/isolated-restore-v1.ts');
 const siteId='synthetic-live',generation='qa-resume';
 const library={revision:1,images:Array.from({length:6},(_,i)=>({state:'ready',variants:['pc','mobile','thumb'].map(name=>({
  id:i+'-'+name,name,hash:sha256,key:'sites/'+siteId+'/'+i+'-'+name+'.webp',
 }))}))};
 const pages=[];let installed=0;
 const target={kind:'isolated-fixture',readFixture:async()=>content,async stagePage({offset,objects}){pages.push([offset,objects.length]);},
  async finish({expected}){assert.equal(expected.length,18);installed++;}};
 const first=await stageImageBackupRestorePageV1(generation,siteId,library,context,target,null);
 assert.equal(first.next.offset,16);
 await assert.rejects(stageImageBackupRestorePageV1(generation,siteId,{...library,revision:2},context,target,first.next),/RESTORE_PRODUCT_CURSOR/);
 const last=await stageImageBackupRestorePageV1(generation,siteId,library,context,target,first.next);
 assert.equal(last.next,null);
 assert.deepEqual(pages,[[0,16],[16,2]]);
 assert.equal(installed,0);
 await finishImageBackupRestoreV1(generation,siteId,library,context,target,async()=>context);
 assert.equal(installed,1);
});

test('image backup and staging use separate private R2 objects and never overwrite',async()=>{
 const {isolatedProductBackupStorage}=load('src/lib/media/product-backup-storage.ts');
 const {default:worker}=load('workers/media/qa-editor.ts');
 const rows=new Map(),secret='q'.repeat(40);
 const bucket={
  async put(key,bytes,options){
   assert.match(key,/^product-image-qa\//);
   assert.deepEqual(options.onlyIf,{etagDoesNotMatch:'*'});
   if(rows.has(key))return null;
   rows.set(key,new Uint8Array(bytes));return {};
  },
  async get(key){const bytes=rows.get(key);return bytes?{size:bytes.length,arrayBuffer:async()=>bytes.buffer}:null;},
 };
 const origin='https://sakupage-media-editor-qa.fixture.workers.dev';
 const env={BACKUPS:bucket,MEDIA_EDITOR_CONTROL_SECRET:secret,MEDIA_EDITOR_PREVIEW_ENABLED:'true',MEDIA_EDITOR_BACKUP_ENABLED:'true'};
 const transport=(url,options)=>worker.fetch(new Request(url,options),env);
 const storage=isolatedProductBackupStorage(origin,secret,transport);
 const key='generations/qa-test/sites/synthetic-hp-customer-qa-20261206/11111111-1111-4111-8111-111111111111.webp';
 const bytes=new Uint8Array(16).fill(1);
 assert.equal(await storage.backup.putIfAbsent(key,bytes),true);
 assert.equal(await storage.backup.putIfAbsent(key,new Uint8Array(16)),false);
 assert.deepEqual(await storage.backup.get(key),bytes);
 assert.equal(await storage.staged.get(key),null);
 assert.equal(await storage.staged.putIfAbsent(key,bytes),true);
 assert.equal(rows.size,2);
 const {createIsolatedImageRestoreTarget}=load('src/lib/media/product-restore-target.ts');
 const stageCalls=[];
 const target=createIsolatedImageRestoreTarget('11111111-1111-4111-8111-111111111111',{
  async rpc(_name,args){assert.equal(args.p_action,'stage');return{data:true,error:null};},
 },origin,secret,(url,options)=>{stageCalls.push(options.method);return transport(url,options);});
 const siteId='synthetic-hp-customer-qa-20261206';
 const staged={siteId,generation:'qa-test',offset:0,objects:[{entry:{key,hpId:siteId,sha256:createHash('sha256').update(bytes).digest('hex')},bytes}]};
 await target.stagePage(staged);
 assert.deepEqual(stageCalls,['GET']);
 await assert.rejects(target.stagePage({...staged,objects:[{...staged.objects[0],entry:{...staged.objects[0].entry,sha256:'0'.repeat(64)}}]}),/RESTORE_STAGED_INTEGRITY/);
 assert.deepEqual(stageCalls,['GET','GET']);
 assert.equal((await worker.fetch(new Request(origin+'/internal/product-backups/'+'1'.repeat(64)),env)).status,403);
 assert.equal((await worker.fetch(new Request(origin+'/internal/backups/'+'1'.repeat(64)),env)).status,404);
});

test('image backup screen starts with generation entry and requires an explicit action',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const {ImageBackupControl}=load('src/components/admin/ImageBackupControl.tsx');
 const html=renderToStaticMarkup(React.createElement(ImageBackupControl));
 assert.match(html,/バックアップ世代名/);
 assert.match(html,/disabled="">バックアップを照合/);
 assert.doesNotMatch(html,/隔離台帳確定済み/);
});

test('image restore rejects a reserved image before staging even when new reservations are disabled',async()=>{
 const site='synthetic-hp-customer-qa-20261206',imageId='11111111-1111-4111-8111-111111111111';
 const flags=['MEDIA_EDITOR_BACKUP_ENABLED','MEDIA_EDITOR_RETIREMENT_ENABLED'];
 const before=flags.map(key=>process.env[key]);
 const {POST}=load('src/app/api/admin/image-backup/route.ts',{
  '@/lib/media/isolated-editor-service':{isolatedEditingMediaEnabled:value=>value===site},
  '@/lib/media/product-restore-target':{createIsolatedImageRestoreTarget(){throw Error('unexpected storage stage');}},
  '@/lib/service-ledger/owner-server':{async requireFreshLedgerOwner(){
   return{user:{id:'fixture-owner'},db:{
    async rpc(){return{data:{deleted:false,catalog:{images:[{id:imageId}]}},error:null};},
    from(table){assert.equal(table,'hp_image_retirement_requests_v1');return this;},
    select(){return this;},
    async eq(column,value){assert.equal(column,'site_id');assert.equal(value,site);return{data:[{image_id:imageId}],error:null};},
   }};
  }},
 });
 try{
  process.env.MEDIA_EDITOR_BACKUP_ENABLED='true';
  process.env.MEDIA_EDITOR_RETIREMENT_ENABLED='false';
  const response=await POST(new Request('https://fixture.invalid/api/admin/image-backup',{
   method:'POST',headers:{origin:'https://fixture.invalid','content-type':'application/json'},
   body:JSON.stringify({action:'stage',generation:'qa-retirement',offset:null,manifestSha256:null}),
  }));
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{state:'retirement-conflict'});
 }finally{flags.forEach((key,i)=>{if(before[i]===undefined)delete process.env[key];else process.env[key]=before[i];});}
});
