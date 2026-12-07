const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{load}=require('./load-ts.cjs');
function catalog(){let state={revision:0,images:[]},tail=Promise.resolve();return {read:()=>structuredClone(state),transaction(_site,fn){const run=tail.then(()=>{const next=structuredClone(state),out=fn(next);state=next;return structuredClone(out)});tail=run.catch(()=>{});return run;}};}
function variants(seed='fake'){return ['pc','mobile','thumb'].map(name=>{const bytes=Buffer.from(seed+name);return{name,bytes,width:100,height:100,hash:createHash('sha256').update(bytes).digest('hex')}})}
test('three variants are verified before ready, deduplicated per-store, and original bytes never stored',async()=>{const {ProductImageLibrary}=load('src/lib/media/product-library.ts'),{MemoryObjects}=load('src/lib/media/memory.ts'),c=catalog(),o=new MemoryObjects(),w=new ProductImageLibrary(c,o,async()=>true);const first=await w.register('owner','store',variants());assert.equal(first.state,'ready');const second=await w.register('owner','store',variants());assert.equal(first.id,second.id);assert.equal(o.data.size,3);assert.equal(c.read().images.length,1);assert.equal(JSON.stringify(c.read()).includes('base64'),false);});
test('unauthorized library access produces no objects and no catalog entry',async()=>{const {ProductImageLibrary}=load('src/lib/media/product-library.ts'),{MemoryObjects}=load('src/lib/media/memory.ts'),c=catalog(),o=new MemoryObjects(),w=new ProductImageLibrary(c,o,async()=>false);await assert.rejects(()=>w.register('foreign','store',variants()),/DENIED/);assert.equal(o.data.size,0);assert.equal(c.read().images.length,0);});
test('failed upload preserves review reservation and refuses blind duplicate retry',async()=>{const {ProductImageLibrary}=load('src/lib/media/product-library.ts'),{MemoryObjects}=load('src/lib/media/memory.ts'),c=catalog(),o=new MemoryObjects();o.fail='put';const w=new ProductImageLibrary(c,o,async()=>true);await assert.rejects(()=>w.register('owner','store',variants()),/RECONCILIATION/);assert.equal(c.read().images[0].state,'review');await assert.rejects(()=>w.register('owner','store',variants()),/PENDING_RECONCILIATION/);assert.equal(c.read().images.length,1);});
test('500 image quota includes unfinished reservations; exceeding 1GB is rejected before upload',async()=>{const {ProductImageLibrary}=load('src/lib/media/product-library.ts'),{MemoryObjects}=load('src/lib/media/memory.ts');for(const mode of ['count','bytes']){const c=catalog(),o=new MemoryObjects();await c.transaction('store',s=>{s.images=mode==='count'?Array.from({length:500},(_,i)=>({id:String(i),fingerprint:String(i),state:'review',variants:[]})):[{id:'old',fingerprint:'old',state:'review',variants:[{key:'sites/store/old.webp',bytes:1000000000}]}]});const w=new ProductImageLibrary(c,o,async()=>true);await assert.rejects(()=>w.register('owner','store',variants()),/QUOTA/);assert.equal(o.data.size,0);}});
test('parallel duplicate upload never produces two ready images',async()=>{const {ProductImageLibrary}=load('src/lib/media/product-library.ts'),{MemoryObjects}=load('src/lib/media/memory.ts'),c=catalog(),o=new MemoryObjects(),w=new ProductImageLibrary(c,o,async()=>true);const results=await Promise.allSettled([w.register('owner','store',variants()),w.register('owner','store',variants())]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(c.read().images.filter(i=>i.state==='ready').length,1);assert.equal(o.data.size,3);});
test('variant orchestration requests 2560/1280/400 WebP sequentially; native decoder is mocked',async()=>{const sizes=[];function sharp(){let size=0;const chain={metadata:async()=>({width:8000,height:6000,pages:1,format:'jpeg'}),extract:()=>chain,rotate:()=>chain,resize:(w)=>{size=w;sizes.push(w);return chain},clone:()=>chain,webp:()=>chain,toBuffer:async()=>({data:Buffer.from('mock-webp-'+size),info:{width:size,height:Math.round(size*.75)}})};return chain;}const {createProductVariants}=load('src/lib/media/product-variants.ts',{sharp});const out=await createProductVariants(new Uint8Array([1,2,3]),'image/jpeg');assert.deepEqual(sizes,[2560,1280,400]);assert.equal(out.length,3);assert.equal(out[0].width,2560);await assert.rejects(()=>createProductVariants(new Uint8Array(20000001),'image/jpeg'),/INPUT/);await assert.rejects(()=>createProductVariants(new Uint8Array([1]),'image/heic'),/IMAGE_SIGNATURE/);await assert.rejects(()=>createProductVariants(new Uint8Array([1]),'image/png'),/SIGNATURE/);await assert.rejects(()=>createProductVariants(new Uint8Array([1]),'image/jpeg',{crop:{left:-1,top:0,width:10,height:10}}),/CROP/);});

test('durable catalog preserves uncertain results, handles jsonb key ordering and CAS rejection',async()=>{const {DurableProductCatalog}=load('src/lib/media/product-catalog.ts');let saved=null;const rpc=async args=>{if(!args.p_next)return{data:{images:[],revision:0},error:null};saved=args;return{data:{images:args.p_next.images,revision:args.p_next.revision},error:null};};const c=new DurableProductCatalog('synthetic',rpc);assert.equal(await c.transaction('store',state=>{state.revision++;return 'committed';}),'committed');assert.equal(saved.p_expected,0);const fail=new DurableProductCatalog('synthetic',async args=>args.p_next?{error:{code:'PT409'},data:null}:{data:{revision:0,images:[]},error:null});await assert.rejects(()=>fail.transaction('store',state=>{state.revision++;}),/RECONCILIATION/);});

test('editor accepts 20 MB locally but sends at most the request limit',async()=>{
 const {prepareEditorImageUpload}=load('src/lib/images/prepare-editor-image-upload.ts');
 const large={name:'menu.heic',type:'image/heic',size:20_000_000};
 const webp=new Blob([new Uint8Array(16)],{type:'image/webp'});
 let calls=0;
 const encoder=async(file,size)=>{assert.equal(file,large);assert.equal(size,2560);calls++;return webp;};
 assert.deepEqual(await prepareEditorImageUpload(large,false,encoder),{body:webp,type:'image/webp'});
 await assert.rejects(prepareEditorImageUpload({...large,size:20_000_001},false,encoder),/20MB/);
 assert.equal(calls,1);
 const small={...large,size:16};
 assert.deepEqual(await prepareEditorImageUpload(small,false,async()=>{throw Error('browser codec unavailable');}),{body:small,type:'image/heic'});
});

test('the fallback decodes a 20 MB HEIC in-browser before sending WebP',async()=>{
 const names=['document','Image','HTMLImageElement','createImageBitmap'];
 const descriptors=names.map(name=>Object.getOwnPropertyDescriptor(globalThis,name));
 const file=new File([new Uint8Array(20_000_000)],'fixture.heic',{type:'image/heic'});
 const webp=new Blob([new Uint8Array(16)],{type:'image/webp'});
 let decoded=0,closed=0,dimensions;
 const bitmap={width:4032,height:3024,close(){closed++;}};
 const canvas={width:0,height:0,getContext:()=>({drawImage(image){assert.equal(image,bitmap);dimensions=[canvas.width,canvas.height];}}),toBlob(fn){fn(webp);}};
 class BrowserImage{async decode(){throw Error('HEIC not supported by browser');}}
 try{
  Object.assign(globalThis,{document:{createElement:()=>canvas},Image:BrowserImage,HTMLImageElement:BrowserImage,
   createImageBitmap:async()=>{throw Error('no native decoder');}});
  const {prepareEditorImageUpload}=load('src/lib/images/prepare-editor-image-upload.ts',{
   'heic-to/csp':{heicTo:async input=>{assert.deepEqual(input,{blob:file,type:'bitmap'});decoded++;return bitmap;}},
  });
  assert.deepEqual(await prepareEditorImageUpload(file),{body:webp,type:'image/webp'});
  assert.deepEqual(dimensions,[2560,1920]);
  assert.equal(decoded,1);
  assert.equal(closed,1);
 }finally{
  names.forEach((name,i)=>descriptors[i]?Object.defineProperty(globalThis,name,descriptors[i]):delete globalThis[name]);
 }
});

test('the scoped photo library returns one reusable reference and serves its thumbnail separately',async()=>{
 const site='synthetic-hp-customer-qa-20261206';
 const origin='https://sakupage-media-editor-qa.fixture.workers.dev';
 const path='/api/customer/sites/'+site+'/images';
 const fixtureEnv={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'verify/integrated-service-20261206',
  NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co',NEXT_PUBLIC_MEDIA_ORIGIN:origin,
  SAKUPAGE_INTEGRATED_STAGE:'editor-media',MEDIA_EDITOR_PREVIEW_ENABLED:'true',NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED:'isolated-preview'};
 const before=Object.fromEntries(Object.keys(fixtureEnv).map(k=>[k,process.env[k]]));
 const dataByKey=new Map();
 const ready=variants().map((v,i)=>{
  const id='00000000-0000-4000-8000-00000000000'+i,key='sites/'+site+'/'+id+'.webp';
  dataByKey.set(key,v.bytes);
  return {...v,id,key,bytes:v.bytes.length};
 });
 let catalogVariants=ready;
 const {isolatedEditingMediaResponse}=load('src/lib/media/isolated-editor-service.ts',{
  './http-objects':{HttpObjects:class{async get(key){return dataByKey.get(key)??null;}}},
  '@/lib/supabase/admin':{createAdminDbClient:()=>({from(table){
   if(table==='hp_image_retirement_requests_v1')return{select(){return this;},async eq(key,value){
    assert.equal(key,'site_id');assert.equal(value,site);return{data:[],error:null};
   }};
   assert.equal(table,'hp_product_image_catalog');return this;
  },select(){return this;},eq(_key,value){
   assert.equal(value,site);return this;
  },async maybeSingle(){return {data:{document:{images:[{state:'ready',variants:catalogVariants},{state:'review',variants:[]}]}},error:null};}})},
 });
 try{
  Object.assign(process.env,fixtureEnv);
  const get=(query='')=>isolatedEditingMediaResponse('fixture',site,new Request('https://preview.invalid'+path+query),path);
  const list=await (await get()).json();
  const ref=origin+'/v1/'+site+'/'+ready[0].id+'.webp';
  assert.deepEqual(list.library,[ref]);
  assert.equal(list.previews[ref],path+'?asset='+ready[0].id);
  assert.equal(await (await get('?asset='+ready[0].id)).text(),'fakepc');
  assert.equal(await (await get('?asset='+ready[0].id+'&size=thumb')).text(),'fakethumb');
  assert.equal((await get('?asset='+ready[0].id+'&size=invalid')).status,400);
  catalogVariants=ready.filter(v=>v.name!=='thumb');
  assert.equal((await get('?asset='+ready[0].id+'&size=thumb')).status,404);
 }finally{
  for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});

test('explicit crop uses the centered source rectangle and cannot fall back to an uncropped upload',async()=>{
 const {editorCropRect,prepareEditorImageUpload}=load('src/lib/images/prepare-editor-image-upload.ts');
 assert.deepEqual(editorCropRect(1600,900,'square'),{left:350,top:0,width:900,height:900});
 assert.deepEqual(editorCropRect(900,1600,'landscape'),{left:0,top:547,width:900,height:506});
 assert.deepEqual(editorCropRect(1200,800,'portrait'),{left:300,top:0,width:600,height:800});
 const input=new File([new Uint8Array(32)],'source.heic',{type:'image/heic'});
 const output=new Blob([new Uint8Array(16)],{type:'image/webp'});
 assert.deepEqual(await prepareEditorImageUpload(input,false,async(file,size,crop)=>{
  assert.equal(file,input);assert.equal(size,2560);assert.equal(crop,'square');
  return output;
 },'square'),{body:output,type:'image/webp'});
 await assert.rejects(prepareEditorImageUpload(input,false,async()=>{throw Error('decode');},'square'));
});

test('image retirement requires fresh owner authorization and submits only the isolated reservation',async()=>{
 const site='synthetic-hp-customer-qa-20261206',imageId='11111111-1111-4111-8111-111111111111';
 const prior=process.env.MEDIA_EDITOR_RETIREMENT_ENABLED;
 let calls=0,referenced=true,authorized=false;
 const {CustomerAccessError}=load('src/lib/customer/server.ts');
 const {POST}=load('src/app/api/admin/image-retirement/route.ts',{
  '@/lib/customer/server':{CustomerAccessError},
  '@/lib/media/isolated-editor-service':{editingMediaSite:site,isolatedEditingMediaEnabled:value=>value===site},
  '@/lib/service-ledger/owner-server':{async requireFreshLedgerOwner(){
   if(!authorized)throw new CustomerAccessError(403);
   return {user:{id:'fixture-owner'},db:{async rpc(name,args){
    calls++;
    assert.equal(name,'hp_image_request_retirement_v1');
    assert.deepEqual(args,{p_actor:'fixture-owner',p_site:site,p_image:imageId});
    return referenced?{error:{code:'PT409'}}:{data:true,error:null};
   }}};
  }},
 });
 const request=(body={imageId})=>new Request('https://preview.invalid/api/admin/image-retirement',{
  method:'POST',headers:{origin:'https://preview.invalid','content-type':'application/json'},body:JSON.stringify(body),
 });
 try{
  delete process.env.MEDIA_EDITOR_RETIREMENT_ENABLED;
  assert.equal((await POST(request())).status,503);
  process.env.MEDIA_EDITOR_RETIREMENT_ENABLED='true';
  assert.equal((await POST(request({imageId,siteId:'foreign'}))).status,400);
  assert.equal((await POST(request())).status,403);
  assert.equal(calls,0);
  authorized=true;
  assert.equal((await POST(request())).status,409);
  referenced=false;
  assert.deepEqual(await (await POST(request())).json(),{state:'reserved',testOnly:true});
  assert.equal(calls,2);
 }finally{
  if(prior===undefined)delete process.env.MEDIA_EDITOR_RETIREMENT_ENABLED;
  else process.env.MEDIA_EDITOR_RETIREMENT_ENABLED=prior;
 }
});
