const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
test('operator upload rejects customer/agent before reading store or request body',async()=>{let calls=0;const {POST}=load('src/app/api/admin/media/[id]/route.ts',{'@/lib/auth/operator':{requireOperatorApi:async()=>new Response(null,{status:403})},'@/lib/repositories':{getDemoSiteRepository:()=>({findById:async()=>{calls++}})}});const r=await POST(new Request('http://127.0.0.1/api',{method:'POST',body:'secret-not-to-be-read'}),{params:Promise.resolve({id:'other'})});assert.equal(r.status,403);assert.equal(calls,0);assert.equal(await r.text(),'')});
test('operator preview returns short-lived mapping only after operator authorization',async()=>{let calls=0;const {GET}=load('src/app/api/admin/media/[id]/route.ts',{'@/lib/auth/operator':{requireOperatorApi:async()=>null},'@/lib/repositories':{getDemoSiteRepository:()=>({findById:async id=>({id})})},'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>true},'@/lib/media/authorized-display':{authorizedPreviewMap:async id=>{calls++;assert.equal(id,'owned');return {'canonical':'short-lived-capability'}}}});const r=await GET(new Request('http://127.0.0.1/api'),{params:Promise.resolve({id:'owned'})});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(calls,1);assert.deepEqual(await r.json(),{previews:{canonical:'short-lived-capability'}})});
test('customer cannot obtain another store preview mapping',async()=>{class Access extends Error{constructor(status){super();this.status=status}}let maps=0;const {GET}=load('src/app/api/customer/sites/[slug]/images/route.ts',{'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>true},'@/lib/customer/server':{CustomerAccessError:Access,requireCustomerUser:async()=>({id:'owner'}),getCustomerSite:async()=>{throw new Access(404)}},'@/lib/media/authorized-display':{authorizedPreviewMap:async()=>{maps++}}});const r=await GET(new Request('http://127.0.0.1/api'),{params:Promise.resolve({slug:'other'})});assert.equal(r.status,404);assert.equal(maps,0)});
test('share preview signing happens after valid share; refresh does not count another view',async()=>{const now=Date.now(),found={status:'found',demoSite:{id:'site'},share:{createdAt:new Date(now).toISOString(),expiresAt:null},store:{name:'Synthetic'},prospectLabel:'Synthetic'};let view=0,peek=0,signed=0;const {GET}=load('src/app/api/public/share/[token]/route.ts',{'@/lib/api/supabase-route':{requireSupabaseAdmin:()=>null},'@/lib/share/load-shared-demo':{loadSharedDemoPage:async()=>{view++;return found},peekSharedDemoPage:async()=>{peek++;return found}},'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>true},'@/lib/media/authorized-display':{authorizedMediaDisplay:async(v,id,scope,expires)=>{signed++;assert.equal(id,'site');assert.equal(scope,'share');assert.equal(expires,now+7*86400000);return v}}});const p={params:Promise.resolve({token:'synthetic'})};assert.equal((await GET(new Request('http://127.0.0.1/api'),p)).status,200);assert.equal((await GET(new Request('http://127.0.0.1/api?mediaRefresh=1'),p)).status,200);assert.equal(view,1);assert.equal(peek,1);assert.equal(signed,2)});
test('disabled migration endpoint does not inspect or change DB',async()=>{let calls=0;const {POST}=load('src/app/api/admin/media/[id]/migration/route.ts',{'@/lib/auth/operator':{requireOperatorApi:async()=>null},'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>false},'@/lib/repositories':{getDemoSiteRepository:()=>{calls++}}});const r=await POST(new Request('http://127.0.0.1/api',{method:'POST'}),{params:Promise.resolve({id:'a'})});assert.equal(r.status,503);assert.equal(calls,0)});
test('sync endpoint rejects missing authorization and never extends lease on failure',async()=>{let calls=0;const {POST}=load('src/app/api/media/sync/route.ts',{'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>true,runDevelopmentMediaSync:async()=>{calls++;throw Error('SYNTHETIC_PRIVATE_DETAIL')}},'@/lib/auth/request-origin':{isSameOriginRequest:()=>false}});const r=await POST(new Request('http://127.0.0.1/api',{method:'POST'}));assert.equal(r.status,403);assert.equal(calls,0)});
test('sync failure returns only safe status, not provider details',async()=>{const {POST}=load('src/app/api/media/sync/route.ts',{'@/lib/media/development-service':{mediaDevelopmentEnabled:()=>true,runDevelopmentMediaSync:async()=>{throw Error('SYNTHETIC_PRIVATE_DETAIL')}},'@/lib/auth/request-origin':{isSameOriginRequest:()=>true},'@/lib/auth/operator':{getOperatorAuth:async()=>({status:'ok'})}});const r=await POST(new Request('http://127.0.0.1/api',{method:'POST'}));assert.equal(r.status,503);assert.ok(!(await r.text()).includes('SYNTHETIC_PRIVATE_DETAIL'))});
test('customer preview page verifies owned store before reading template or signing',async()=>{let reads=0;const {default:Page}=load('src/app/customer/(portal)/sites/[slug]/preview/page.tsx',{'@/lib/customer/server':{requireCustomerUser:async()=>({id:'owner'}),getCustomerSite:async()=>{throw Error('ACCESS_DENIED')}},'@/lib/repositories':{getDemoSiteRepository:()=>{reads++}}});await assert.rejects(()=>Page({params:Promise.resolve({slug:'other'})}),/ACCESS_DENIED/);assert.equal(reads,0)});

test('isolated editor upload activation is scoped to approved branch, project and fixtures',()=>{
 const {isolatedEditingMediaEnabled:enabled}=load('src/lib/media/isolated-editor-service.ts');
 const fixture='synthetic-hp-customer-qa-20261206';
 const env={SAKUPAGE_INTEGRATED_STAGE:'editor-media',MEDIA_EDITOR_PREVIEW_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'verify/integrated-service-20261206',NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co',NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED:'isolated-preview'};
 assert.equal(enabled(fixture,env),true);
 const recontract='synthetic-stage3-recontract-qa-20261210';
 assert.equal(enabled(recontract,env),false);
 assert.equal(enabled(recontract,{...env,SAKUPAGE_INTEGRATED_STAGE:'editor-media-stripe'}),true);
 assert.equal(enabled('another-site',{...env,SAKUPAGE_INTEGRATED_STAGE:'editor-media-stripe'}),false);
 assert.equal(enabled(fixture,{...env,VERCEL_ENV:'production'}),false);
 assert.equal(enabled(fixture,{...env,MEDIA_EDITOR_PREVIEW_ENABLED:'false'}),false);
 assert.equal(enabled(fixture,{...env,SAKUPAGE_INTEGRATED_STAGE:undefined}),false);
});

test('editor libraries hide reserved images even when new reservation requests are disabled',async()=>{
 const fixture='synthetic-hp-customer-qa-20261206';
 const flags={SAKUPAGE_INTEGRATED_STAGE:'editor-media',MEDIA_EDITOR_PREVIEW_ENABLED:'true',VERCEL_ENV:'preview',
  VERCEL_GIT_COMMIT_REF:'verify/integrated-service-20261206',NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co',
  NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED:'isolated-preview',NEXT_PUBLIC_MEDIA_ORIGIN:'https://sakupage-media-editor-qa.fixture.workers.dev',
  MEDIA_EDITOR_CONTROL_SECRET:'fixture-only-signing-placeholder-123456789',MEDIA_EDITOR_RETIREMENT_ENABLED:'false'};
 const previous=Object.fromEntries(Object.keys(flags).map(key=>[key,process.env[key]]));
 const image=id=>({id,state:'ready',variants:[{id,name:'pc'}]});
 const {isolatedEditingMediaResponse}=load('src/lib/media/isolated-editor-service.ts',{
  '@/lib/supabase/admin':{createAdminDbClient:()=>({from(table){return{select(){return this;},eq(){
   return table==='hp_image_retirement_requests_v1'?{data:[{image_id:'retired'}]}:
    {maybeSingle:async()=>({data:{document:{images:[image('retired'),image('active')]}}})};
  }};}})},
 });
 try{
  Object.assign(process.env,flags);
  const response=await isolatedEditingMediaResponse('owner',fixture,new Request('https://example.invalid'),'/fixture');
  const result=await response.json();
  assert.equal(result.library.length,1);
  assert.match(result.library[0],/active\.webp$/);
  assert.deepEqual(Object.values(result.previews),['/fixture?asset=active']);
 }finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
test('public R2 reads only a currently visible resolved publication reference',async()=>{
 const storeId='synthetic-hp-customer-qa-20261206',assetId='a0000000-0000-0000-0000-000000000001';
 const media='https://sakupage-media-editor-qa.fixture.workers.dev/v1/'+storeId+'/'+assetId+'.webp';
 const other='b0000000-0000-0000-0000-000000000002';
 const old=process.env.MEDIA_EDITOR_PUBLIC_ENABLED;
 let published=true,store={photos:[{url:media}]},reads=0;
 const {readPublicEditingMedia,publicEditingMediaLinks}=load('src/lib/media/public-editor-media.ts',{
  './reference':{mediaReference:u=>u===media?{site:storeId,id:assetId}:null},
  './isolated-editor-service':{isolatedEditingMediaEnabled:id=>id===storeId,readIsolatedEditingMediaBytes:async()=>{reads++;return new Uint8Array([1]);}},
  '@/lib/stores/public-contract-gate':{readPublicSite:async site=>published?site:null},
  '@/lib/repositories':{getDemoSiteRepository:()=>({findBySlug:async()=>({id:storeId})})},
  '@/lib/stores/demo-to-store':{resolvePublicStoreBySlug:()=>({status:'found',store})},
 });
 try{
  process.env.MEDIA_EDITOR_PUBLIC_ENABLED='true';
  assert.ok(publicEditingMediaLinks(store,storeId,storeId).photos[0].url.endsWith('/images/'+assetId));
  assert.equal(await readPublicEditingMedia(storeId,other),null);
  assert.deepEqual(await readPublicEditingMedia(storeId,assetId),new Uint8Array([1]));
  store={photos:[]};
  assert.equal(await readPublicEditingMedia(storeId,assetId),null);
  published=false;
  store={photos:[{url:media}]};
  assert.equal(await readPublicEditingMedia(storeId,assetId),null);
  assert.equal(reads,1);
  process.env.MEDIA_EDITOR_PUBLIC_ENABLED='false';
  assert.deepEqual(publicEditingMediaLinks({photos:[media,'/shared.webp']},storeId,storeId),{photos:['','/shared.webp']});
  assert.deepEqual(publicEditingMediaLinks({photos:[media]},'another-site','another-site'),{photos:['']});
 }finally{if(old===undefined)delete process.env.MEDIA_EDITOR_PUBLIC_ENABLED;else process.env.MEDIA_EDITOR_PUBLIC_ENABLED=old;}
});

test('the same public image URL stops serving bytes when the publication is stopped',async()=>{
 const slug='synthetic-hp-customer-qa-20261206';
 const asset='a0000000-0000-0000-0000-000000000001';
 const url='https://preview.example.invalid/api/public/sites/'+slug+'/images/'+asset;
 let visible=true;
 const observedSizes=[];
 const {GET}=load('src/app/api/public/sites/[slug]/images/[asset]/route.ts',{
  '@/lib/media/public-editor-media':{async readPublicEditingMedia(site,id,size,host){
   assert.deepEqual([site,id,host],[slug,asset,'preview.example.invalid']);
   observedSizes.push(size);
   return visible?new Uint8Array([1,2,3]):null;
  }},
 });
 const get=(query)=>GET(new Request(url+query),{params:Promise.resolve({slug,asset})});
 const queries=['','?size=mobile'];
 for(const query of queries){
  const published=await get(query);
  assert.equal(published.status,200);
  assert.match(published.headers.get('cache-control'),/\bno-store\b/);
  assert.equal(published.headers.get('content-type'),'image/webp');
  assert.deepEqual([...new Uint8Array(await published.arrayBuffer())],[1,2,3]);
 }
 visible=false;
 for(const query of queries){
  const stopped=await get(query);
  assert.equal(stopped.status,404);
  assert.match(stopped.headers.get('cache-control'),/\bno-store\b/);
  assert.equal((await stopped.arrayBuffer()).byteLength,0);
 }
 assert.deepEqual(observedSizes,['pc','mobile','pc','mobile']);
});

test('template viewport QA requires the same MFA before reading a store',async()=>{
 const flags={VERCEL_ENV:'preview',NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY:'true',
  NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co'};
 const before=Object.fromEntries(Object.keys(flags).map(key=>[key,process.env[key]]));
 let reads=0,mfa=false;
 const {default:page}=load('src/app/qa/templates/[slug]/page.tsx',{
  'next/navigation':{redirect:path=>{throw Error('REDIRECT '+path);},notFound:()=>{throw Error('NOT_FOUND');}},
  '@/lib/auth/operator':{async getOperatorAuth(){return{status:'ok',user:{id:'owner-fixture'}};}},
  '@/lib/auth/operator-mfa':{operatorMfaRequired:()=>true,operatorMfaSatisfied:async()=>mfa},
  '@/lib/repositories':{getDemoSiteRepository(){return{async findBySlug(){reads++;return null;}};}},
 });
 const params={params:Promise.resolve({slug:'synthetic-muse-qa-20261206'}),searchParams:Promise.resolve({width:'375',frame:'1'})};
 try{
  Object.assign(process.env,flags);
  await assert.rejects(page(params),/REDIRECT \/admin\/security/);
  assert.equal(reads,0);
  mfa=true;
  await assert.rejects(page(params),/NOT_FOUND/);
  assert.equal(reads,1);
 }finally{
  for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
