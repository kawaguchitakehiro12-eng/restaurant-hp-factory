const {test}=require('node:test'),assert=require('node:assert/strict'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{load}=require('./load-ts.cjs');
const content=()=>load('src/types/demo-content.ts').createEmptyDemoContent();
const initial=()=>({id:'fixture',slug:'fixture',name:'架空',publishStatus:'draft',contractStatus:'contracted',monthlyFee:null,contractStartDate:null,minimumTermEndDate:null,nextBillingDate:null,billingStatus:null,revision:'2026-11-30T00:00:00Z',content:content()});
function client(sequence){let methods=[];class Unknown extends Error{};const api=load('src/lib/customer/save-client.ts',{'@/lib/browser/api-fetch':{SaveResultUnknownError:Unknown,apiErrorMessage:()=> '処理を確認してください',readApiJson:r=>r.json(),browserApiFetch:async(_u,i={})=>{methods.push(i.method??'GET');const next=sequence.shift();if(next instanceof Error)throw next;return next;}}});return {api,methods,Unknown};}
for(const scenario of ['normal','before-write-disconnect','after-commit-disconnect','readback-failed','timeout','malformed-success'])test('customer save '+scenario,async()=>{const v=initial(),saved={...v,revision:'2026-11-30T00:01:00Z'},json=x=>new Response(JSON.stringify(x));let seq;
 if(scenario==='normal')seq=[json(saved)];
 if(scenario==='before-write-disconnect')seq=[new Error('disconnect'),json(v)];
 if(scenario==='after-commit-disconnect')seq=[new Error('disconnect'),json(saved)];
 if(scenario==='readback-failed')seq=[new Response('{}',{status:503}),new Response('{}',{status:503})];
 if(scenario==='timeout')seq=[new Error('timeout'),new Error('timeout')];
 if(scenario==='malformed-success')seq=[new Response('not-json'),json(saved)];
 const c=client(seq);if(['normal','after-commit-disconnect','malformed-success'].includes(scenario))assert.equal((await c.api.saveCustomerContent(v,v.content)).revision,saved.revision);else await assert.rejects(c.api.saveCustomerContent(v,v.content),c.Unknown);assert.equal(c.methods.filter(m=>m==='PATCH').length,1);assert.ok(c.methods.length<=2);
});
test('customer unknown recheck is read only and refuses foreign/unchanged/mismatched content',async()=>{const v=initial();for(const patch of [{id:'foreign'},{revision:v.revision},{revision:'2026-11-30T00:01:00Z',content:{...v.content,topics:[{id:'x',title:'other',body:'',date:'2026-11-30',visible:true}]}}]){const c=client([new Response(JSON.stringify({...v,revision:'2026-11-30T00:01:00Z',...patch}))]);await assert.rejects(c.api.confirmCustomerSave(v,v.content),c.Unknown);assert.deepEqual(c.methods,['GET']);}});
test('known pre-write outage never retries or reads back',async()=>{const c=client([new Response('{}',{status:503,headers:{'X-SAKUPAGE-Save-Result':'not-started'}})]),v=initial();await assert.rejects(c.api.saveCustomerContent(v,v.content),c.api.CustomerSaveRejected);assert.deepEqual(c.methods,['PATCH']);});
test('share revoke accepts only matching inactive DB receipt, never merely HTTP 200',async()=>{for(const body of [{ok:true,id:'s',isActive:false},{ok:true},{ok:true,id:'foreign',isActive:false},{ok:true,id:'s',isActive:true}]){let calls=0;const c=load('src/lib/data/demo-share-client.ts',{'@/lib/browser/api-fetch':{browserApiFetch:async()=>{calls++;return new Response(JSON.stringify(body))}}});if(body.id==='s'&&body.isActive===false)await c.revokeDemoShare('s');else await assert.rejects(c.revokeDemoShare('s'));assert.equal(calls,1);}});
test('revoked share denies content before store access, including a fresh load',async()=>{let reads=0;const c=load('src/lib/share/load-shared-demo.ts',{'@/lib/repositories':{getDemoSiteRepository:()=>({findById:()=>{reads++;throw Error('must not access content')}})},'@/lib/repositories/supabase/demo-share-supabase':{getDemoShareRepository:()=>({findByToken:async()=>({id:'s',demoSiteId:'d',shareToken:'synthetic',isActive:false,expiresAt:null})})}});for(let i=0;i<2;i++)assert.deepEqual(await c.peekSharedDemoPage('synthetic'),{status:'expired'});assert.equal(reads,0);});
test('summary pages exclude content, batch 100 and reject duplicate/truncated lists',async()=>{for(const invalid of [false,true]){const pages=[{sites:Array.from({length:100},(_,i)=>({id:String(i),contentLoaded:false})),total:101},{sites:[{id:invalid?'0':'100',contentLoaded:false}],total:101}],urls=[];const c=load('src/lib/data/site-data-client.ts',{'@/lib/browser/api-fetch':{browserApiFetch:async u=>{urls.push(u);return new Response(JSON.stringify(pages.shift()))},readApiJson:r=>r.json()}});if(invalid)await assert.rejects(c.fetchDemoSiteSummariesFromApi());else assert.equal((await c.fetchDemoSiteSummariesFromApi()).length,101);assert.deepEqual(urls,['/api/demo-sites?summary=1&offset=0','/api/demo-sites?summary=1&offset=100']);}});
test('summary cannot overwrite saved store content',async()=>{let calls=0;const c=load('src/lib/data/site-data-client.ts',{'@/lib/browser/api-fetch':{browserApiFetch:()=>{calls++;throw Error('unexpected')}}});await assert.rejects(c.updateDemoSiteViaApi({id:'x',contentLoaded:false}));assert.equal(calls,0);});
test('empty luxury occasions and craft do not produce blank sections',()=>{for(const [file,name,key] of [['UseCases','UseCases','useCases'],['Commitment','Commitment','commitments']]){const C=load('src/components/templates/luxury-izakaya/'+file+'.tsx')[name];assert.equal(renderToStaticMarkup(React.createElement(C,{[key]:[]})),'');}});
test('registered izakaya space shows title once and no empty seats strip',()=>{const C=load('src/components/templates/izakaya-casual/Space.tsx').Space;const html=renderToStaticMarkup(React.createElement(C,{space:{image:'/synthetic.jpg',title:'店内',description:'',features:[]}}));assert.equal(html.split('>店内<').length-1,1);assert.ok(!html.includes('izk-space-seats'));});

function hookHarness(){const states=[],refs=[],effects=[];let si=0,ri=0;return {states,refs,effects,reset(){si=0;ri=0;},react:{...React,useState:v=>{const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x]},useRef:v=>refs[ri++]??(refs[ri-1]={current:v}),useEffect:f=>effects.push(f),useCallback:f=>f}};}
function find(n,p){if(!n||typeof n!=='object')return null;if(Array.isArray(n)){for(const x of n){const v=find(x,p);if(v)return v;}return null;}return p(n)?n:find(n.props?.children,p);}
test('image backup retains completed pages and resumes the same page after reauthentication',async()=>{
 const h=hookHarness(),requests=[];
 const replies=[
  Response.json({testOnly:true,state:'verified',count:16,nextAfter:'cursor-a'}),
  new Response(null,{status:403}),
  Response.json({testOnly:true,state:'verified',count:2,nextAfter:null}),
 ];
 const original=globalThis.fetch;
 globalThis.fetch=async(_url,options)=>{
  requests.push(JSON.parse(options.body));
  return replies.shift();
 };
 try{
  const {ImageBackupControl}=load('src/components/admin/ImageBackupControl.tsx',{react:h.react});
  const render=()=>{h.reset();return ImageBackupControl();};
  const button=(tree,label)=>find(tree,n=>n.type==='button'&&n.props.children===label);
  find(render(),n=>n.type==='input').props.onChange({target:{value:'qa-reauth-fixture'}});
  button(render(),'バックアップを照合').props.onClick();
  await new Promise(setImmediate);
  const stopped=render();
  const html=renderToStaticMarkup(stopped);
  assert.match(html,/バックアップ照合 16件/);
  assert.match(html,/今回の操作は実行されませんでした/);
  assert.equal(button(stopped,'バックアップを照合').props.disabled,true);
  assert.equal(requests.length,2);
  button(stopped,'再認証済み').props.onClick();
  button(render(),'バックアップを照合').props.onClick();
  await new Promise(setImmediate);
  assert.deepEqual(requests.map(r=>r.after),[null,'cursor-a','cursor-a']);
  assert.match(renderToStaticMarkup(render()),/バックアップ照合 18件/);
  assert.ok(button(render(),'復元用の画像を照合'));
 }finally{globalThis.fetch=original;}
});
test('customer repeated clicks issue one write, unknown keeps draft and only allows read confirmation',async()=>{const h=hookHarness();let writes=0,reads=0,reject;class Unknown extends Error{};const C=load('src/components/customer/CustomerSiteEditor.tsx',{'react':h.react,'@/lib/browser/api-fetch':{SaveResultUnknownError:Unknown},'@/lib/customer/save-client':{CustomerSaveRejected:class extends Error{},saveCustomerContent:()=>{writes++;return new Promise((_r,j)=>{reject=j})},confirmCustomerSave:async()=>{reads++;throw new Unknown()}},'@/lib/browser/unsaved-changes':{installUnsavedChangesGuard:()=>()=>{}},'@/components/admin/ImageUploadField':{ImageUploadField:()=>null}}).CustomerSiteEditor;const v=initial(),render=()=>{h.reset();return C({initial:v})};let t=render();find(t,n=>n.type==='textarea').props.onChange({target:{value:'保持する入力'}});t=render();const save=find(t,n=>n.type==='button'&&n.props.children==='変更を保存');save.props.onClick();save.props.onClick();assert.equal(writes,1);reject(new Unknown());await new Promise(setImmediate);t=render();assert.equal(h.states[1].basicInfo.nameEn,'保持する入力');assert.equal(find(t,n=>n.type==='button'&&n.props.children==='変更を保存').props.disabled,true);const recheck=find(t,n=>n.type==='button'&&String(n.props.children).startsWith('保存結果を再確認'));recheck.props.onClick();await new Promise(setImmediate);assert.equal(reads,1);assert.equal(writes,1);});
test('share confirmation works without native confirm and a double confirmation emits one mutation',async()=>{const h=hookHarness();let writes=0,resolve;const share={id:'synthetic-share',demoSiteId:'s',shareToken:'synthetic-only',isActive:true,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),viewCount:0};const M=load('src/components/admin/operator/DemoShareModal.tsx',{'react':h.react,'@/components/admin/operator/OperatorAdminProvider':{useOperatorAdmin:()=>({reportAuthError:()=>{}})},'@/lib/data/demo-share-client':{isSupabaseConfigured:()=>true,fetchDemoShare:async()=>share,revokeDemoShare:()=>{writes++;return new Promise(r=>resolve=r)}},'@/components/admin/operator/DemoDeliveryForm':{DemoDeliveryForm:()=>null}}).DemoShareModal;const props={demoSite:{id:'s',storeName:'架空',prospectName:'架空',email:'fixture@example.invalid'},onClose:()=>{}};const render=()=>{h.reset();const outer=M(props);return outer.type(outer.props)};let t=render();h.states[0]=share;h.states[1]=false;t=render();const revoke=find(t,n=>n.type==='button'&&n.props.children==='共有URLを無効化');assert.ok(revoke);revoke.props.onClick();assert.equal(writes,0);t=render();const confirm=find(t,n=>n.type==='button'&&n.props.children==='無効化する');assert.ok(confirm);confirm.props.onClick();confirm.props.onClick();assert.equal(writes,1);resolve();await new Promise(setImmediate);assert.equal(h.states[0].isActive,false);t=render();assert.equal(find(t,n=>n.type==='button'&&n.props.children==='共有URLを無効化'),null);});

test('summary repository projection excludes Base64 content at the database boundary',async()=>{let projection,range;const query={select(v){projection=v;return this},order(){return this},range(a,b){range=[a,b];return Promise.resolve({data:[],error:null,count:0})}};const c=load('src/lib/repositories/supabase/demo-site-supabase.ts',{'@/lib/supabase/admin':{createAdminDbClient:()=>({from:()=>query})}}).createSupabaseDemoSiteRepository();assert.deepEqual(await c.listPage(100,true),{sites:[],total:0});assert.equal(projection,'*, store_content(content:operator_quality_content_v1, updated_at)');assert.deepEqual(range,[100,199]);});
test('revoke verifies affected row; zero rows and active replies are not success',async()=>{for(const row of [null,{id:'s',is_active:true},{id:'foreign',is_active:false},{id:'s',is_active:false}]){let updates=0;const query={update(){updates++;return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:row,error:null})};const c=load('src/lib/repositories/supabase/demo-share-supabase.ts',{'@/lib/supabase/admin':{createAdminDbClient:()=>({from:()=>query})}}).createSupabaseDemoShareRepository();if(row?.id==='s'&&row.is_active===false)await c.revoke('s');else await assert.rejects(c.revoke('s'));assert.equal(updates,1);}});
test('photo diagnostic recognizes images loaded before hydration and distinguishes broken cached images',()=>{for(const width of [640,0]){const h=hookHarness();const C=load('src/components/public/PreviewMediaDiagnostics.tsx',{'react':h.react}).PreviewMediaDiagnostics;const outer=C({photos:[{src:'data:image/jpeg;base64,synthetic',label:'架空'}],mapUrl:''});const probe=find(outer,n=>typeof n.type==='function'&&n.props.src);h.reset();const tree=probe.type(probe.props),img=find(tree,n=>n.type==='img');img.props.ref.current={complete:true,naturalWidth:width,naturalHeight:480};for(const f of h.effects)f();assert.ok(h.states[0].includes(width?'読込成功':'読込エラー'));}});
test('retirement only posts after inline confirmation and displays a reference conflict',async()=>{
 const panel=hookHarness(),confirm=hookHarness(),calls=[];
 const imageId='61bf9ca9-1111-4111-8111-111111111111';
 let rejection=409;
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async(_url,options)=>{
  calls.push(options);
  return options.method==='GET'
   ?Response.json({state:'ready',testOnly:true,images:[{id:imageId,thumbnailId:imageId,reserved:false}]})
   :Response.json({state:'rejected'},{status:rejection});
 };
 try{
  const path='@/components/ui/ConfirmDeleteButton';
  const {ConfirmDeleteButton}=load('src/components/ui/ConfirmDeleteButton.tsx',{react:confirm.react});
  const {ImageRetirementControl}=load('src/components/admin/ImageRetirementControl.tsx',{react:panel.react,[path]:{ConfirmDeleteButton}});
  const render=()=>{panel.reset();return ImageRetirementControl();};
  const button=(tree,label)=>find(tree,n=>n.type==='button'&&n.props.children===label);
  button(render(),'画像一覧を取得').props.onClick();
  await new Promise(setImmediate);
  const control=find(render(),n=>n.type===ConfirmDeleteButton);
  const renderConfirm=()=>{confirm.reset();return ConfirmDeleteButton(control.props);};
  button(renderConfirm(),'削除を予約').props.onClick();
  assert.equal(calls.length,1);
  button(renderConfirm(),'予約を確定').props.onClick();
  await new Promise(setImmediate);
  assert.equal(calls.length,2);
  assert.equal(calls[1].method,'POST');
  assert.deepEqual(JSON.parse(calls[1].body),{imageId});
  assert.ok(find(render(),n=>n.props?.children==='下書きまたは公開版から参照されているため、予約できません。'));
  rejection=403;
  button(renderConfirm(),'削除を予約').props.onClick();
  button(renderConfirm(),'予約を確定').props.onClick();
  await new Promise(setImmediate);
  const tree=render();
  assert.ok(find(tree,n=>typeof n.props?.children==='string'&&n.props.children.startsWith('削除予約は記録されませんでした。')));
  assert.ok(find(tree,n=>n.props?.href==='/admin/security'));
 }finally{globalThis.fetch=originalFetch;}
});
test('the image field reports a one-byte overflow without starting an upload',async()=>{
 const h=hookHarness(),key='NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED',previous=process.env[key];
 const {ImageUploadField}=load('src/components/admin/ImageUploadField.tsx',{
  react:h.react,'@/components/customer/MediaUploadContext':{useMediaUpload:()=>({upload:()=>assert.fail('upload started')})},
 });
 try{
  process.env[key]='isolated-preview';
  function render(){h.reset();return ImageUploadField({label:'架空写真',value:'',onChange:()=>assert.fail('image changed')});}
  const field=find(render(),node=>node.type==='input'&&node.props.type==='file');
  field.props.onChange({target:{files:[{name:'fixture.heic',size:20_000_001}],value:'fixture.heic'}});
  const alert=find(render(),node=>node.props?.role==='alert');
  assert.match(alert.props.children,/20,000,000バイト/);
 }finally{if(previous===undefined)delete process.env[key];else process.env[key]=previous;}
});
test('a stale photo library refresh does not discard a confirmed upload',async()=>{
 const h=hookHarness(),site='synthetic-hp-customer-qa-20261206';
 const name='NEXT_PUBLIC_MEDIA_UPLOAD_ENABLED',previous=process.env[name];
 const asset='11111111-1111-4111-8111-111111111111',url='/synthetic-upload.webp';
 let finishRefresh,cleanup;
 const {MediaUploadContext}=load('src/components/customer/MediaUploadContext.tsx',{
  react:h.react,
  '@/lib/images/prepare-editor-image-upload':{prepareEditorImageUpload:async()=>({body:new Blob(['synthetic']),type:'image/webp'})},
  '@/lib/browser/api-fetch':{browserApiFetch:(_path,init)=>init.method==='POST'
   ?Promise.resolve(Response.json({url,asset:{id:asset}}))
   :new Promise(resolve=>{finishRefresh=resolve;})},
 });
 try{
  process.env[name]='isolated-preview';
  function render(){h.reset();return MediaUploadContext({slug:site,children:null}).props.value;}
  const first=render();
  cleanup=h.effects.shift()();
  assert.equal(await first.upload({}),url);
  finishRefresh(Response.json({previews:{},library:[]}));
  await new Promise(setImmediate);
  assert.deepEqual(render().library,[url]);
 }finally{cleanup?.();if(previous===undefined)delete process.env[name];else process.env[name]=previous;}
});
test('logo upload applies the result to the latest editor callback',async()=>{
 const h=hookHarness();
 let finish;
 const {LogoUpload}=load('src/components/customer/LogoUpload.tsx',{
  react:h.react,'./MediaUploadContext':{useMediaUpload:()=>({upload:()=>new Promise(resolve=>{finish=resolve;})})},
 });
 const values=[];
 const render=onChange=>{h.reset();const tree=LogoUpload({value:'',onChange});for(const effect of h.effects.splice(0))effect();return tree;};
 const first=render(()=>assert.fail('stale editor callback'));
 find(first,node=>node.type==='input').props.onChange({target:{files:[{name:'fixture.png'}],value:'fixture.png'}});
 render(value=>values.push(value));
 finish('/new-logo.webp');
 await new Promise(setImmediate);
 assert.deepEqual(values,['/new-logo.webp']);
});
test('operator list scores the compact PostgREST menu and gallery placeholders',async()=>{
 const row={id:'synthetic-quality',store_slug:'synthetic-quality',store_name:'架空店舗',site_contract_status:'demo',
  publish_status:'draft',template_id:'cafe',template_type:'cafe',sales_contracts:[],store_content:{content:{
   basicInfo:{businessHours:'10:00-18:00'},
   menus:[{id:'summary',name:'登録済み',visible:true,price:0,description:'',sortOrder:0}],
   photos:{hero:'/present',gallery:[{id:'summary',url:'/present'}]},
  }}};
 const q={select(){return this},order(){return this},range(){return this},limit(){return this},then(resolve){return Promise.resolve({data:[row],error:null,count:1}).then(resolve)}};
 const {createSupabaseDemoSiteRepository}=load('src/lib/repositories/supabase/demo-site-supabase.ts',{
  '@/lib/supabase/admin':{createAdminDbClient:()=>({from:()=>q})},
  '@/lib/service-ledger/config':{ledgerPreviewEnabled:()=>true},
 });
 const {sites,total}=await createSupabaseDemoSiteRepository().listPage(0,true);
 assert.equal(total,1);
 assert.equal(sites[0].publishQuality.score,50);
 assert.equal(sites[0].content,undefined);
});

test('image restore replays an unconfirmed page and finalization without advancing counts',async()=>{
 const h=hookHarness(),requests=[];
 const sha='a'.repeat(64);
 const replies=[
  {state:'verified',count:16,nextAfter:'cursor-a'},
  {state:'verified',count:2,nextAfter:null},
  {state:'staged',verified:16,next:{offset:16,manifestSha256:sha}},
  new Error('staged page response lost'),
  {state:'staged',verified:2,next:null},
  new Error('finalization response lost'),
  {state:'restored',verified:18,excluded:0,publicationAuthorized:false},
 ];
 const original=globalThis.fetch;
 globalThis.fetch=async(_url,options)=>{
  requests.push(JSON.parse(options.body));
  const reply=replies.shift();
  if(reply instanceof Error)throw reply;
  return Response.json({...reply,testOnly:true});
 };
 try{
  const {ImageBackupControl}=load('src/components/admin/ImageBackupControl.tsx',{react:h.react});
  const render=()=>{h.reset();return ImageBackupControl();};
  const html=()=>renderToStaticMarkup(render());
  async function click(label){
   const button=find(render(),n=>n.type==='button'&&n.props.children===label);
   assert.ok(button&&!button.props.disabled);
   button.props.onClick();
   await new Promise(setImmediate);
  }
  find(render(),n=>n.type==='input').props.onChange({target:{value:'qa-replay-fixture'}});
  await click('バックアップを照合');
  await click('復元用の画像を照合');
  assert.match(html(),/復元画像照合 16件/);
  assert.match(html(),/結果を確認できませんでした/);
  await click('復元用の画像を照合');
  assert.deepEqual(requests[3],requests[4]);
  assert.deepEqual(requests[4],{action:'stage',generation:'qa-replay-fixture',offset:16,manifestSha256:sha});
  await click('隔離台帳を確定');
  assert.match(html(),/復元画像照合 18件/);
  assert.doesNotMatch(html(),/隔離台帳確定済み/);
  await click('隔離台帳を確定');
  assert.deepEqual(requests[5],requests[6]);
  assert.match(html(),/復元画像照合 18件・隔離台帳確定済み/);
  assert.equal(replies.length,0);
 }finally{globalThis.fetch=original;}
});

test('template QA measures the authenticated iframe navigation and reports redirects as unavailable',()=>{
 const h=hookHarness(),src='/qa/templates/synthetic-product?width=375&frame=1';
 const {TemplateQaTiming}=load('src/components/public/TemplateQaTiming.tsx',{react:{...h.react,useCallback:callback=>callback}});
 const render=()=>{h.reset();return TemplateQaTiming({src,width:375});};
 const iframe=()=>find(render(),node=>node.type==='iframe');
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
 let observed,disconnected=false;
 class Observer {
  static supportedEntryTypes=['largest-contentful-paint'];
  constructor(listener){this.listener=listener;}
  observe(options){
   observed=options;
   this.listener({getEntries:()=>[{startTime:560},{startTime:890}]});
  }
  disconnect(){disconnected=true;}
 }
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{href:'https://qa.invalid'+src}}});
 try{
  const child={
   location:{pathname:'/qa/templates/synthetic-product'},
   performance:{getEntriesByType:type=>type==='navigation'?[{startTime:0,responseStart:125}]:[]},
   PerformanceObserver:Observer,
  };
  iframe().props.ref.current={contentWindow:child};
  iframe().props.onLoad();
  assert.deepEqual(observed,{type:'largest-contentful-paint',buffered:true});
  assert.match(renderToStaticMarkup(render()),/TTFB: 125 ms ／ LCP: 890 ms/);
  child.location.pathname='/login';
  iframe().props.onLoad();
  assert.ok(disconnected);
  assert.match(renderToStaticMarkup(render()),/TTFB: 未取得 ／ LCP: 取得不可/);
 }finally{
  if(descriptor)Object.defineProperty(globalThis,'window',descriptor);
  else delete globalThis.window;
 }
});

test('gallery order is editable in both portals and persists as ordered references',()=>{
 const site=initial();
 const first={id:'first',url:'/first.webp',alt:'最初',caption:'最初',sortOrder:5};
 const second={id:'second',url:'/second.webp',alt:'次',caption:'次',sortOrder:10};
 site.content.photos.gallery=[second,first];
 const h=hookHarness();
 const {CustomerSiteEditor}=load('src/components/customer/CustomerSiteEditor.tsx',{react:h.react});
 h.reset();
 const view=CustomerSiteEditor({initial:site,initialTab:'photos'});
 find(view,node=>node.type==='button'&&node.props.children==='写真を下へ'&&!node.props.disabled).props.onClick();
 const reordered=[{...second,sortOrder:0},{...first,sortOrder:1}];
 const {parseCustomerContent}=load('src/lib/customer/validation.ts');
 assert.deepEqual(parseCustomerContent(h.states[1]).photos.gallery,reordered);

 let operatorChange;
 const {DemoPhotosEditor}=load('src/components/admin/DemoPhotosEditor.tsx',{react:{...React,useMemo:make=>make()}});
 const operator=DemoPhotosEditor({photos:site.content.photos,importedPhotos:[],onChange:value=>{operatorChange=value;}});
 find(operator,node=>node.type==='button'&&node.props.children==='写真を下へ'&&!node.props.disabled).props.onClick();
 assert.deepEqual(operatorChange.photos.gallery,reordered);
 const {HpProductProvider,ProductSlot}=load('src/components/public/HpProductPresentation.tsx');
 const {emptyHpProduct}=load('src/types/hp-product.ts');
 const product=emptyHpProduct();
 product.visibility.gallery=true;
 const published={...site.content,product,photos:{...site.content.photos,gallery:reordered}};
 const html=renderToStaticMarkup(React.createElement(HpProductProvider,{value:{name:site.name,content:published}},React.createElement(ProductSlot,{name:'gallery'})));
 assert.ok(html.includes('src="/second.webp"') && html.indexOf('src="/second.webp"') < html.indexOf('src="/first.webp"'));
 assert.deepEqual(site.content.photos.gallery,[second,first]);
});
