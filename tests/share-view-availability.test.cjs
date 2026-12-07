const{test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs');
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
