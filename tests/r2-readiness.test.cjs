const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
const {signControl}=load('src/lib/media/control-auth.ts');
const {r2Readiness}=load('src/lib/media/r2-readiness.ts');
const {default:worker}=load('workers/media/qa-readonly.ts');
const secret='fixture-only-signing-key-for-storage-check';
const scope='sakupage-preview-fixture',path='/internal/r2-readiness';
async function request(valid=true){
 const time=String(Date.now());
 const signature=valid?await signControl('GET',path,time,new Uint8Array(),secret):'0'.repeat(64);
 return new Request('https://fixture.invalid'+path,{headers:{'x-media-time':time,'x-media-signature':signature}});
}
function fixture(){
 const reads=[];
 const bucket=role=>({async get(key){
  reads.push([role,key]);
  const bytes=new TextEncoder().encode(JSON.stringify({scope,role,testOnly:true}));
  return{size:bytes.length,async arrayBuffer(){return bytes.buffer;}};
 }});
 return {reads,buckets:{images:bucket('images'),policies:bucket('policies'),backups:bucket('backups')}};
}
test('signed readiness checks only the fixed scoped marker in each separate binding',async()=>{
 const f=fixture();
 assert.equal((await r2Readiness(await request(),f.buckets,scope,secret)).status,204);
 assert.equal(f.reads.length,3);
 assert.ok(f.reads.every(([,key])=>key==='readiness/'+scope+'.json'));
});
test('bad signature and incorrect scope prevent reads; a shared or mismatched binding fails readiness',async()=>{
 const f=fixture();
 assert.equal((await r2Readiness(await request(false),f.buckets,scope,secret)).status,403);
 assert.equal((await r2Readiness(await request(),f.buckets,'production',secret)).status,503);
 assert.equal(f.reads.length,0);
 assert.equal((await r2Readiness(await request(),{...f.buckets,policies:f.buckets.images},scope,secret)).status,503);
});
test('QA entry serves signed reads only even with legacy approval flags',async()=>{
 const f=fixture();
 const env={IMAGES:f.buckets.images,POLICIES:f.buckets.policies,BACKUPS:f.buckets.backups,
  MEDIA_R2_PREVIEW_SCOPE:scope,MEDIA_R2_READINESS_ENABLED:'true',
  MEDIA_CONTROL_SECRET:secret,MEDIA_DEPLOYMENT_APPROVED:'approved-separately'};
 assert.equal((await worker.fetch(await request(),{...env,MEDIA_CONTROL_SECRET:undefined})).status,503);
 for(const method of ['PUT','POST','DELETE']){
  assert.equal((await worker.fetch(new Request('https://fixture.invalid'+path,{method}),env)).status,405);
 }
 assert.equal((await worker.fetch(new Request('https://fixture.invalid/sites/synthetic-test/a.webp'),env)).status,404);
 assert.equal((await worker.fetch(await request(false),env)).status,403);
 assert.equal(f.reads.length,0);
 assert.equal((await worker.fetch(await request(),env)).status,204);
 assert.equal(f.reads.length,3);
});
