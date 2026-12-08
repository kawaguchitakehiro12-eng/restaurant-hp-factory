const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./load-ts.cjs'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const {emptyHpProduct}=load('src/types/hp-product.ts'),{createEmptyDemoContent}=load('src/types/demo-content.ts'),{parseCustomerContent}=load('src/lib/customer/validation.ts'),p=load('src/lib/stores/hp-product.ts');
function fixture(){const c=createEmptyDemoContent();c.menus=[{id:'m',name:'登録料理',price:'1200',description:'登録説明',imageUrl:'',visible:true,sortOrder:0}];c.product=emptyHpProduct();c.product.recommendedIds=['m'];return c;}
test('public metadata uses the same concept visibility as the rendered site',async()=>{
 const c=fixture();
 c.basicInfo.concept='非表示にできる紹介文';
 c.basicInfo.catchCopy='公開キャッチコピー';
 const site=load('src/lib/admin/demo-create.ts').createDemoSiteFromForm({
  storeName:'架空店舗',storeSlug:'metadata-qa',businessType:'other',sourceUrl:'',address:'',
  templateId:'cafe',prospectName:'',contactPersonName:'',phone:'',email:'',
  salesStatus:'not_approached',salesMemo:'',content:c,
 }).demoSite;
 const mocks={
  react:{...React,cache:fn=>fn},
  'next/headers':{headers:async()=>new Headers({host:'metadata-qa.com'})},
  '@/lib/repositories':{getDemoSiteRepository:()=>({findBySlug:async()=>site})},
  '@/lib/stores/public-contract-gate':{readPublicSite:async()=>site},
  '@/lib/stores/domain-connection-preview':{
   domainHostAllowsSite:async()=>true,
   domainConnectionPreviewEnabled:()=>true,
   previewComDomain:()=>true,
   verifiedDomainRoute:async()=>({slug:site.storeSlug,siteId:site.id}),
  },
 };
 const {generateMetadata:temporary}=load('src/app/[slug]/page.tsx',mocks);
 const {generateMetadata:custom}=load('src/app/page.tsx',mocks);
 const descriptions=async()=>[(await temporary({params:Promise.resolve({slug:site.storeSlug})})).description,(await custom()).description];
 site.content.product.visibility.concept=false;
 assert.deepEqual(await descriptions(),['公開キャッチコピー','公開キャッチコピー']);
 site.content.product.visibility.concept=true;
 assert.deepEqual(await descriptions(),['非表示にできる紹介文','非表示にできる紹介文']);
});
test('publication accepts only the confirmed required fields; address can provide map directions',()=>{
 const c=fixture(),{sharedHeroChoices,isSharedHero}=load('src/lib/stores/shared-hero.ts');
 const templates=['luxury-japanese','cafe','bar','bal','izakaya-casual'];
 const options=templates.flatMap(sharedHeroChoices);
 assert.equal(new Set(options.map(photo=>photo.url)).size,15);
 assert.ok(options.every(photo=>isSharedHero(photo.url)));
 const {shouldUseNativeImg}=load('src/lib/images/image-src.ts');
 const fs=require('node:fs'),path=require('node:path');
 assert.ok(options.every(photo=>shouldUseNativeImg(photo.url)&&fs.existsSync(path.join(__dirname,'..','public',photo.url))));
 assert.deepEqual(p.productPublicationIssues('',c),['店舗名','FV画像（1〜5枚）','電話番号','住所','営業時間','定休日']);
 Object.assign(c.basicInfo,{phone:'03-0000-0000',address:'架空住所',weekendHours:'12:00〜16:00',closedDays:'定休日なし'});
 c.product.heroPhotos=[{...options[0],alt:'共通イメージ',position:'50% 50%'}];
 c.menus[0].price='';
 assert.deepEqual(p.productPublicationIssues('店舗',c),[]);
 c.menus[0].visible=false;
 assert.deepEqual(p.productPublicationIssues('店舗',c),['表示対象のおすすめメニュー']);
});
test('legacy content remains without product, numeric menu price and dayless historical date unchanged',()=>{const c=createEmptyDemoContent();c.topics=[{id:'t',title:'過去',body:'',date:'2026.11',visible:true}];const before=JSON.stringify(c);assert.equal(parseCustomerContent(c).product,undefined);assert.equal(JSON.stringify(c),before);assert.equal(parseCustomerContent(c).topics[0].date,'2026.11');});
test('seven price formats preserve legacy strings and do not invent empty prices',()=>{assert.equal(p.productPrice(undefined,'1200'),'¥1,200');assert.equal(p.productPrice(undefined,''),'');for(const[kind,extra,want]of [['normal',{amount:1200},'¥1,200'],['from',{amount:1200},'¥1,200〜'],['range',{amount:1200,maximum:2000},'¥1,200〜¥2,000'],['market',{},'時価'],['contact',{},'要お問い合わせ'],['free',{},'無料'],['hidden',{},'']])assert.equal(p.productPrice({kind,...extra}),want);});
test('validation bounds category count/menu count and rejects invalid price ranges, injected sections and photo URLs',()=>{for(const mutate of [c=>c.product.categories=Array.from({length:21},(_,i)=>({id:String(i),name:'カテゴリ'})),c=>c.menus=Array.from({length:201},(_,i)=>({...c.menus[0],id:String(i)})),c=>c.product.menuDetails.m={price:{kind:'range',amount:2000,maximum:1000}},c=>c.product.menuDetails.m={price:{kind:'normal'}},c=>c.product.visibility.phone=false,c=>c.product.chef.imageUrl='javascript:alert(1)',c=>c.product.heroPhotos=Array.from({length:6},(_,i)=>({id:String(i),url:'',alt:'',position:'50% 50%'})),c=>c.product.recommendedIds=Array(7).fill('m')]){const c=fixture();mutate(c);assert.throws(()=>parseCustomerContent(c));}const c=fixture();c.menus=Array.from({length:200},(_,i)=>({...c.menus[0],id:String(i)}));c.product.recommendedIds=[];assert.equal(parseCustomerContent(c).menus.length,200);});
test('category deletion moves only assignments to unclassified; recommendations, data and order survive',()=>{const c=fixture();c.product.categories=[{id:'a',name:'料理'}];c.product.menuDetails.m={categoryId:'a',price:{kind:'normal',amount:1200}};const next=p.removeCategory(c.product,'a');assert.equal(next.menuDetails.m.categoryId,undefined);assert.deepEqual(next.recommendedIds,['m']);assert.equal(c.product.categories.length,1);assert.equal(next.menuDetails.m.price.amount,1200);});
test('deleted rows prune supplemental references without dropping remaining content',()=>{const c=fixture();c.product.newsDetails.t={category:'',imageUrl:'',pinned:true};const next=p.pruneProduct(c.product,{menus:[],topics:[]});assert.deepEqual(next.recommendedIds,[]);assert.deepEqual(next.menuDetails,{});assert.deepEqual(next.newsDetails,{});});
test('news has one pin, exact dates and stable descending order without assigning a fake day',()=>{const c=fixture();c.topics=[{id:'old',title:'古い月',body:'',date:'2026.10',visible:true},{id:'new',title:'新しい日',body:'',date:'2026-12-01',visible:true},{id:'off',title:'非表示',body:'',date:'2026-12-02',visible:false}];c.product.newsDetails.old={category:'営業情報',imageUrl:'',pinned:true};assert.deepEqual(p.sortedNews(c).map(t=>t.id),['old','new']);assert.equal(parseCustomerContent(c).topics[0].date,'2026.10');c.product.newsDetails.new={category:'',imageUrl:'',pinned:true};assert.throws(()=>parseCustomerContent(c));c.product.newsDetails.new.pinned=false;c.topics[0].title='';assert.throws(()=>parseCustomerContent(c));});
test('chef text-only content, optional sections OFF and ON never delete stored data; no invented photo',()=>{const c=fixture();c.product.chef.message='料理人からの登録メッセージ';c.product.visibility.chef=true;c.product.visibility.menu=false;const original=structuredClone(c);assert.equal(parseCustomerContent(c).product.chef.imageUrl,'');assert.deepEqual(c,original);assert.equal(c.menus.length,1);assert.equal(p.productPublicationIssues('店舗',c).includes('おすすめメニュー'),false);assert.ok(p.productPublicationIssues('店舗',c).includes('定休日'));});
test('product settings survive operator/customer normalization and compact image reference transport',()=>{const {fixture:baseFixture}=require('./save-fixture.cjs');const base=baseFixture();base.content.product=emptyHpProduct();base.content.product.chef.imageUrl=base.content.photos.hero;const next=structuredClone(base);next.content.product.chef.message='紹介文';const t=load('src/lib/data/site-save-transport.ts'),wire=t.compactSiteSave(next,base);assert.ok(!JSON.stringify(wire).includes('data:image'));assert.deepEqual(t.expandSiteSave(wire,base),next);assert.equal(load('src/lib/api/operator-input.ts').validateOperatorContent(next.content).product.chef.message,'紹介文');});
test('customer text transport omits unchanged image bytes, verifies revision and restores stored receipt',()=>{const {fixture:baseFixture}=require('./save-fixture.cjs');const b=baseFixture(),site={id:b.id,revision:b.contentRevision,content:b.content},content=structuredClone(site.content);content.basicInfo.catchCopy='更新';const t=load('src/lib/data/site-save-transport.ts'),wire=t.compactCustomerBody(content,site);assert.ok(!JSON.stringify(wire).includes('data:image'));assert.deepEqual(t.expandCustomerBody(wire,site),{content,revision:site.revision});assert.throws(()=>t.expandCustomerBody(wire,{...site,revision:'changed'}));const saved={...site,content,revision:'new'};assert.deepEqual(t.expandCustomerReceipt(t.compactCustomerReceipt(saved,content),content),saved);});
test('DB extension write gate defaults closed and only accepts explicit Preview project',()=>{const keys=['NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED','NEXT_PUBLIC_SUPABASE_URL'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));delete process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED;try{const gate=load('src/lib/stores/hp-product-gate.ts');assert.equal(gate.productWriteBlocked(fixture()),true);assert.equal(gate.productWriteBlocked(createEmptyDemoContent()),false);process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED='true';process.env.NEXT_PUBLIC_SUPABASE_URL='https://foreign.invalid';assert.equal(gate.productWriteBlocked(fixture()),true);process.env.NEXT_PUBLIC_SUPABASE_URL='https://mesexqltlpybptifwsox.supabase.co';assert.equal(gate.productWriteBlocked(fixture()),false);}finally{for(const key of keys)if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}});
for(const templateId of ['luxury-japanese','cafe','bar','bal','izakaya-casual'])test(templateId+' renders configured recommendations independently, no hidden nav, no fictional placeholders',()=>{const c=fixture();const url=load('src/lib/stores/shared-hero.ts').sharedHeroChoices(templateId)[0].url;c.product.heroPhotos=[{id:'first',url,alt:'共通イメージ',position:'23% 79%'}];c.basicInfo.phone='03-1234-5678';c.product.visibility.menu=false;c.product.visibility.reservation=false;c.product.visibility.space=true;c.product.visibility.gallery=true;c.product.spacePhotos=[{id:'room',url:'/room.webp',alt:'登録店内写真',position:'50% 50%'}];c.photos.gallery=[{id:'gallery',url:'/gallery.webp',alt:'登録ギャラリー写真',caption:'',sortOrder:0}];c.product.chef.message='登録紹介文';c.product.visibility.chef=true;c.topics=Array.from({length:6},(_,i)=>({id:'t'+i,date:'2026-11-'+String(i+1).padStart(2,'0'),title:'登録お知らせ'+i,body:'',visible:true}));const site=load('src/lib/admin/demo-create.ts').createDemoSiteFromForm({storeName:'架空検証',storeSlug:'product-qa',businessType:'other',sourceUrl:'',address:'',templateId,prospectName:'',contactPersonName:'',phone:'',email:'',salesStatus:'not_approached',salesMemo:'',content:c}).demoSite;const resolution={status:'found',...load('src/lib/stores/demo-content-resolver.ts').resolveDemoStore(site)},View=load('src/components/public/PublicStoreView.tsx').PublicStoreView;const html=renderToStaticMarkup(React.createElement(View,{resolution,canonicalPath:'/test'}));assert.ok(html.includes('登録料理'));assert.match(html.match(/<img[^>]+>/g).find(tag=>tag.includes('src="'+url+'"')), /object-position:23% 79%/);assert.ok(html.includes('共通イメージ画像（店舗写真ではありません）'));assert.ok(html.includes('¥1,200'));assert.ok(html.includes('税込'));assert.ok(html.includes('登録紹介文'));assert.ok(html.includes('id="hp-space"'));assert.ok(html.includes('id="hp-gallery"'));assert.ok(html.includes('登録店内写真'));assert.ok(html.includes('登録ギャラリー写真'));assert.ok(html.includes('Powered by SAKUPAGE'));assert.ok(html.includes('tel:0312345678'));assert.ok(!html.includes('href="#hp-menu"'));assert.ok(!html.includes('id="hp-menu"'));assert.ok(!html.includes('HAPPY HOUR'));assert.ok(!html.includes('登録お知らせ0'));assert.ok(html.includes('登録お知らせ5'));
 const variant='/api/public/sites/product-qa/images/aabbccdd-1234-4567-890a-123456789abc';
 const registered=fixture();
 registered.product.heroPhotos=[{id:'first',url:variant,alt:'登録した写真の説明',position:'25% 75%'}];
 const registeredSite={...site,content:registered};
 const registeredResolution={status:'found',...load('src/lib/stores/demo-content-resolver.ts').resolveDemoStore(registeredSite)};
 const registeredHtml=renderToStaticMarkup(React.createElement(View,{resolution:registeredResolution,canonicalPath:'/test'}));
 const image=registeredHtml.match(/<img[^>]+>/g).find(tag=>tag.includes('src="'+variant+'"'));
 assert.match(image,/alt="登録した写真の説明"/);
 assert.match(image,/object-position:25% 75%/);
});

test('OFF projection strips optional data from visitors without mutating storage',()=>{const c=fixture();c.basicInfo.concept='PRIVATE_CONCEPT';c.product.chef.message='PRIVATE_CHEF';c.basicInfo.reservationUrl='https://example.invalid/PRIVATE_RESERVATION';c.basicInfo.instagramUrl='https://instagram.com/PRIVATE_ACCOUNT';c.product.visibility.concept=false;c.product.visibility.chef=false;c.product.visibility.reservation=false;c.product.visibility.social=false;const before=JSON.stringify(c),view=p.publicProductContent(c);assert.equal(JSON.stringify(c),before);for(const word of ['PRIVATE_CONCEPT','PRIVATE_CHEF','PRIVATE_RESERVATION','PRIVATE_ACCOUNT'])assert.ok(!JSON.stringify(view).includes(word));});
test('multi-photo deletion never revives a legacy photo and legacy slot changes update first reference only',()=>{const c=fixture();c.photos.hero='/old.webp';c.photos.interior='/room.webp';c.product=p.initialProduct(c);assert.equal(c.product.heroPhotos[0].url,'/old.webp');const next={...c,photos:{...c.photos,hero:'/new.webp'}};assert.equal(p.syncProductSlots(c,next).product.heroPhotos[0].url,'/new.webp');const deleted={...c,photos:{...c.photos,hero:''}};assert.equal(p.syncProductSlots(c,deleted).product.heroPhotos.length,0);assert.equal(c.product.heroPhotos.length,1);});

test('tax note applies only to prices that display an amount',()=>{
 const {hasTaxedMenuPrice}=load('src/lib/stores/hp-product.ts');
 for(const kind of ['market','contact','free','hidden'])assert.equal(hasTaxedMenuPrice({kind},'900'),false,kind);
 for(const kind of ['normal','from','range'])assert.equal(hasTaxedMenuPrice({kind,amount:900,maximum:1200},''),true,kind);
 assert.equal(hasTaxedMenuPrice(undefined,'900'),true);
 assert.equal(hasTaxedMenuPrice(undefined,'時価'),false);
 assert.equal(hasTaxedMenuPrice(undefined,''),false);
});

test('persistent product QA requires the exact store, branch, project and Preview environment',()=>{
 const values={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'verify/mail-delivery-20261204',NEXT_PUBLIC_SUPABASE_URL:'https://mesexqltlpybptifwsox.supabase.co'};
 const old=Object.fromEntries(Object.keys(values).map(key=>[key,process.env[key]]));
 const {isolatedHpEditorEnabled}=load('src/lib/service-ledger/config.ts');
 const id='synthetic-muse-qa-20261206';
 try{
  Object.assign(process.env,values);
  assert.equal(isolatedHpEditorEnabled(id),true);
  process.env.VERCEL_GIT_COMMIT_REF='verify/integrated-service-20261206';
  assert.equal(isolatedHpEditorEnabled(id),true);
  Object.assign(process.env,values);
  assert.equal(isolatedHpEditorEnabled('synthetic-other'),false);
  for(const key of Object.keys(values)){
   process.env[key]='different';
   assert.equal(isolatedHpEditorEnabled(id),false,key);
   process.env[key]=values[key];
  }
 }finally{
  for(const key of Object.keys(values)){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}
 }
});

test('price range preserves exact entered maximum through customer validation and formatting',()=>{
 const c=fixture();
 c.product.menuDetails.m={price:{kind:'range',amount:1200,maximum:1800}};
 const price=parseCustomerContent(JSON.parse(JSON.stringify(c))).product.menuDetails.m.price;
 assert.equal(price.maximum,1800);
 assert.equal(p.productPrice(price),'¥1,200〜¥1,800');
});
test('removing a product photo releases its slot and keeps manual URL editing separate',()=>{
 const content=fixture();
 content.photos.hero='/first.webp';
 content.product.heroPhotos=[
  {id:'first',url:'/first.webp',alt:'First',position:'50% 50%'},
  {id:'second',url:'/second.webp',alt:'Second',position:'50% 50%'},
 ];
 function ImageUploadField(){}
 const {HpProductEditor}=load('src/components/customer/HpProductEditor.tsx',{
  react:{...React,useState:value=>[value,()=>{}],useRef:value=>({current:value}),useLayoutEffect:()=>{}},
  './MediaUploadContext':{useMediaUpload:()=>null},
  '@/components/admin/ImageUploadField':{ImageUploadField},
 });
 const fields=[];
 function collect(node){
  if(Array.isArray(node)){node.forEach(collect);return;}
  if(!React.isValidElement(node))return;
  if(node.type===ImageUploadField)fields.push(node.props);
  collect(node.props.children);
 }
 let updated;
 collect(HpProductEditor({content,onChange:next=>{updated=next;}}));
 const field=fields.find(props=>props.value==='/first.webp');
 assert.ok(field);
 field.onChange('');
 assert.equal(updated.product.heroPhotos.length,2);
 field.onRemove();
 const saved=parseCustomerContent(updated);
 assert.deepEqual(saved.product.heroPhotos.map(photo=>photo.id),['second']);
 assert.equal(saved.photos.hero,'/second.webp');
 assert.equal(content.product.heroPhotos.length,2);
});
