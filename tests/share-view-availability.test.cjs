const{test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
test('share regeneration requires the exact active receipt from a single database call',async()=>{
 const calls=[];
 let result='matching';
 const {createSupabaseDemoShareRepository}=load('src/lib/repositories/supabase/demo-share-supabase.ts',{
  '@/lib/supabase/admin':{createAdminDbClient:()=>({rpc(name,args){
   calls.push(name);
   return {single:async()=>{
    if(result==='error')return {data:null,error:Error('database failure')};
    return {data:{id:args.p_share_id,demo_site_id:args.p_site,
     share_token:result==='wrong-token'?'different-token':args.p_token,
     is_active:result!=='inactive',expires_at:args.p_expires_at,created_at:new Date().toISOString()},error:null};
   }};
  }})},
 });
 const repo=createSupabaseDemoShareRepository();
 assert.equal((await repo.regenerate('synthetic-fixture','7d')).demoSiteId,'synthetic-fixture');
 result='wrong-token';
 await assert.rejects(repo.regenerate('synthetic-fixture','7d'),/再発行結果/);
 result='inactive';
 await assert.rejects(repo.regenerate('synthetic-fixture','7d'),/有効ではありません/);
 result='error';
 await assert.rejects(repo.regenerate('synthetic-fixture','7d'),/database failure/);
 assert.deepEqual(calls,Array(4).fill('regenerate_demo_share_v1'));
});
test('Preview share links retain the current protected host and original token',()=>{
 const flags={NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY:'true',NEXT_PUBLIC_APP_URL:'https://branch.example.invalid'};
 const previous=Object.fromEntries(Object.keys(flags).map(key=>[key,process.env[key]]));
 const oldWindow=globalThis.window;
 try{
  Object.assign(process.env,flags);
  globalThis.window={location:{origin:'https://fixed-preview.example.invalid'}};
  const {buildShareUrl}=load('src/lib/admin/app-url.ts');
  const fakeToken='SAKU-fixture_0123456789';
  assert.equal(buildShareUrl(fakeToken),'https://fixed-preview.example.invalid/share/'+fakeToken);
  process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY='false';
  assert.equal(buildShareUrl(fakeToken),'https://branch.example.invalid/share/'+fakeToken);
 }finally{
  if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;
  for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
test('a counter outage cannot hide an otherwise authorized shared demo or log its token',async()=>{let count=0;const token='SYNTHETIC-PRIVATE-LINK',logs=[],old=console.error;console.error=(...args)=>logs.push(args.join(' '));try{const {loadSharedDemoPage}=load('src/lib/share/load-shared-demo.ts',{'@/lib/repositories':{getDemoSiteRepository:()=>({findById:async()=>({siteContractStatus:'demo',publishStatus:'draft',prospectName:'Synthetic',storeName:'Synthetic'})})},'@/lib/repositories/supabase/demo-share-supabase':{getDemoShareRepository:()=>({findByToken:async()=>({id:'synthetic',demoSiteId:'site',isActive:true,createdAt:new Date().toISOString(),expiresAt:null}),recordView:async()=>{count++;throw Error(token)}})},'@/lib/stores/demo-content-resolver':{resolveDemoStore:()=>({store:{name:'Synthetic'}})}});assert.equal((await loadSharedDemoPage(token)).status,'found');assert.equal(count,1);assert.equal(logs.length,1);assert.ok(!logs[0].includes(token));}finally{console.error=old;}});
