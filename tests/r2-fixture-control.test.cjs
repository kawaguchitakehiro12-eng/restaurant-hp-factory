const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {load}=require('./load-ts.cjs');
const {default:worker}=load('workers/media/qa-fixture-control.ts');
const {signControl}=load('src/lib/media/control-auth.ts');

test('next-stage R2 controls confine signed create-only writes to their fixture namespace',async()=>{
 const objects=new Map();
 const bucket={
  async put(key,value,options){
   assert.deepEqual(options.onlyIf,{etagDoesNotMatch:'*'});
   if(objects.has(key))return null;
   objects.set(key,Uint8Array.from(value));
   return {};
  },
  async get(key){const value=objects.get(key);return value?{async arrayBuffer(){return value.buffer;}}:null;},
 };
 const secret='local-r2-fixture-signing-key-not-used-in-cloud';
 const env={IMAGES:bucket,POLICIES:bucket,MEDIA_QA_FIXTURE_CONTROL_ENABLED:'true',MEDIA_QA_FIXTURE_CONTROL_SECRET:secret};
 const bytes=Buffer.from('RIFF0000WEBPfixture');
 const digest=createHash('sha256').update(bytes).digest('hex');
 const path='/internal/sites/synthetic-r2-write-qa/'+digest+'.webp';
 async function request(method,url=path,signed=true){
  const content=method==='PUT'?bytes:new Uint8Array();
  const time=String(Date.now());
  const signature=await signControl(method,url,time,content,secret);
  return new Request('https://fixture.invalid'+url,{method,body:method==='PUT'?content:undefined,
   headers:signed?{'x-media-time':time,'x-media-signature':signature}:{}});
 }
 assert.equal((await worker.fetch(await request('PUT'),{...env,MEDIA_QA_FIXTURE_CONTROL_ENABLED:'false'})).status,503);
 assert.equal((await worker.fetch(await request('PUT',path,false),env)).status,403);
 assert.equal((await worker.fetch(await request('PUT',path.replace('synthetic-r2-write-qa','other-site')),env)).status,404);
 assert.equal((await worker.fetch(await request('PUT','/internal/heartbeat'),env)).status,404);
 assert.equal((await worker.fetch(await request('DELETE'),env)).status,405);
 assert.equal(objects.size,0);
 assert.equal((await worker.fetch(await request('PUT'),env)).status,201);
 assert.equal((await worker.fetch(await request('PUT'),env)).status,503);
 assert.equal(objects.size,1);
 const read=await worker.fetch(await request('GET'),env);
 assert.equal(read.status,200);
 assert.deepEqual(Buffer.from(await read.arrayBuffer()),bytes);
});

test('fixture publication reads fresh policy and re-suspends immediately',async()=>{
 const asset='959f6d92f8078ea53608c42793d94ba8ede6e830a8c36ce3151b58a61537f0a0';
 const site='synthetic-r2-write-qa',url='https://fixture.invalid/v1/'+site+'/'+asset+'.webp';
 let policy={site,revision:1,published:false,demoUntil:null,contractEnds:null,validUntil:Date.now()+30000,assets:[asset]};
 const row=value=>{
  const bytes=new TextEncoder().encode(value);
  return {size:bytes.length,async arrayBuffer(){return bytes.buffer;}};
 };
 const env={MEDIA_QA_FIXTURE_PUBLIC_ENABLED:'true',IMAGES:{async get(){return row('fixture image');}},
  POLICIES:{async get(){return row(JSON.stringify(policy));}}};
 assert.equal((await worker.fetch(new Request(url),env)).status,404);
 policy={...policy,revision:2,published:true};
 assert.equal((await worker.fetch(new Request(url),env)).status,200);
 policy={...policy,revision:3,published:false};
 assert.equal((await worker.fetch(new Request(url),env)).status,404);
 policy={...policy,revision:4,published:true,validUntil:Date.now()+120000};
 assert.equal((await worker.fetch(new Request(url),env)).status,404);
});
