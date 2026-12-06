import {emptyHpProduct,OPTIONAL_SECTIONS,NEWS_CATEGORIES,type HpProduct,type MenuPrice} from '@/types/hp-product';
import type {DemoSiteContent} from '@/types/demo-content';
import {formatMenuPrice} from './format-menu-price';
/** No default currency or invented amounts. Legacy strings remain untouched. */
export function productPrice(price:MenuPrice|undefined,legacy=''):string {
 if(!price)return formatMenuPrice(legacy);
 if(price.kind==='market')return '時価';if(price.kind==='contact')return '要お問い合わせ';if(price.kind==='free')return '無料';if(price.kind==='hidden')return '';
 const n=(v:number|undefined)=>v===undefined?'':formatMenuPrice(String(v));
 return n(price.amount)+(price.kind==='from'?'〜':price.kind==='range'?'〜'+n(price.maximum):'');
}
export function hasTaxedMenuPrice(price:MenuPrice|undefined,legacy:string):boolean {
 if (price) return price.kind==="normal" || price.kind==="from" || price.kind==="range";
 return /\d/.test(productPrice(undefined,legacy));
}
export function parseHpProduct(value:unknown,content:Pick<DemoSiteContent,'menus'|'topics'>,url:(v:unknown,image?:boolean)=>string):HpProduct {
 const fail=():never=>{throw Error('掲載設定・おすすめ・価格・写真の入力を確認してください。');};
 const obj=(v:unknown):Record<string,unknown>=>!v||typeof v!=='object'||Array.isArray(v)?fail():v as Record<string,unknown>;
 const str=(v:unknown,max=4000)=>typeof v==='string'&&v.length<=max&&!v.includes('\0')?v:fail();
 const exact=(v:Record<string,unknown>,keys:string[])=>{if(Object.keys(v).some(k=>!keys.includes(k)))fail();};
 const list=(v:unknown,max:number)=>Array.isArray(v)&&v.length<=max?v:fail();
 const x=obj(value);exact(x,Object.keys(emptyHpProduct()));if(x.version!==1)fail();
 const p=emptyHpProduct(),vis=obj(x.visibility);exact(vis,[...OPTIONAL_SECTIONS]);for(const k of OPTIONAL_SECTIONS){if(typeof vis[k]!=='boolean')fail();p.visibility[k]=vis[k] as boolean;}
 const chef=obj(x.chef);exact(chef,Object.keys(p.chef));for(const k of Object.keys(p.chef) as (keyof HpProduct['chef'])[])p.chef[k]=k==='imageUrl'?url(chef[k],true):str(chef[k],k==='message'||k==='career'?4000:200);
 const ids=new Set<string>();p.categories=list(x.categories,20).map(v=>{const c=obj(v);exact(c,['id','name']);const id=str(c.id,100),name=str(c.name,80).trim();if(!id||!name||ids.has(id))fail();ids.add(id);return{id,name};});
 const menus=new Set(content.menus.map(m=>m.id));p.recommendedIds=list(x.recommendedIds,6).map(v=>{const id=str(v,100);if(!menus.has(id))fail();return id;});if(new Set(p.recommendedIds).size!==p.recommendedIds.length)fail();
 const md=obj(x.menuDetails);if(Object.keys(md).length>200)fail();for(const[id,v]of Object.entries(md)){if(!menus.has(id)||['__proto__','constructor','prototype'].includes(id))fail();const d=obj(v);exact(d,['categoryId','price']);const categoryId=d.categoryId===undefined?undefined:str(d.categoryId,100);if(categoryId&&!ids.has(categoryId))fail();let price:MenuPrice|undefined;
 if(d.price!==undefined){const q=obj(d.price);exact(q,['kind','amount','maximum']);if(!['normal','from','range','market','contact','free','hidden'].includes(String(q.kind)))fail();price={kind:q.kind as MenuPrice['kind']};const numeric=['normal','from','range'].includes(price.kind);if(numeric){if(!Number.isSafeInteger(q.amount)||Number(q.amount)<0||Number(q.amount)>999999999)fail();price.amount=Number(q.amount);if(price.kind==='range'){if(!Number.isSafeInteger(q.maximum)||Number(q.maximum)<price.amount||Number(q.maximum)>999999999)fail();price.maximum=Number(q.maximum);}else if(q.maximum!==undefined)fail();}else if(q.amount!==undefined||q.maximum!==undefined)fail();}
 p.menuDetails[id]={...(categoryId?{categoryId}:{}),...(price?{price}:{})};}
 const news=new Set(content.topics.map(t=>t.id)),nd=obj(x.newsDetails);if(Object.keys(nd).length>100)fail();let pinned=0;for(const[id,v]of Object.entries(nd)){if(!news.has(id)||['__proto__','constructor','prototype'].includes(id))fail();const d=obj(v);exact(d,['category','imageUrl','pinned']);if(!NEWS_CATEGORIES.includes(d.category as typeof NEWS_CATEGORIES[number])||typeof d.pinned!=='boolean')fail();if(d.pinned&&++pinned>1)fail();p.newsDetails[id]={category:d.category as typeof NEWS_CATEGORIES[number],imageUrl:url(d.imageUrl,true),pinned:d.pinned as boolean};}
 for(const[k,max]of [['heroPhotos',5],['conceptPhotos',3],['spacePhotos',10]] as const){const used=new Set<string>();p[k]=list(x[k],max).map(v=>{const f=obj(v);exact(f,['id','url','alt','position']);const id=str(f.id,100),position=str(f.position,40);if(!id||used.has(id)||!/^\d{1,3}% \d{1,3}%$/.test(position)||position.split(' ').some(n=>parseInt(n)>100))fail();used.add(id);return{id,url:url(f.url,true),alt:str(f.alt,300),position};});}
 return p;
}
/** Removing categories never removes or reorders menu records. */
export function removeCategory(product:HpProduct,id:string):HpProduct{return {...product,categories:product.categories.filter(c=>c.id!==id),menuDetails:Object.fromEntries(Object.entries(product.menuDetails).map(([key,d])=>[key,d.categoryId===id?{...d,categoryId:undefined}:d]))};}
export function pruneProduct(product:HpProduct,content:Pick<DemoSiteContent,'menus'|'topics'>):HpProduct {const menus=new Set(content.menus.map(m=>m.id)),topics=new Set(content.topics.map(t=>t.id));return {...product,recommendedIds:product.recommendedIds.filter(id=>menus.has(id)),menuDetails:Object.fromEntries(Object.entries(product.menuDetails).filter(([id])=>menus.has(id))),newsDetails:Object.fromEntries(Object.entries(product.newsDetails).filter(([id])=>topics.has(id)))};}
export function sortedNews(content:Pick<DemoSiteContent,'topics'|'product'>){return content.topics.filter(t=>t.visible&&t.title.trim()).toSorted((a,b)=>Number(Boolean(content.product?.newsDetails[b.id]?.pinned))-Number(Boolean(content.product?.newsDetails[a.id]?.pinned))||b.date.replaceAll('.','-').localeCompare(a.date.replaceAll('.','-'))||a.id.localeCompare(b.id));}
export function productPublicationIssues(name:string,content:DemoSiteContent):string[]{
 const b=content.basicInfo,p=content.product;
 const images=p?p.heroPhotos.filter(photo=>photo.url.trim()).length:Number(Boolean(content.photos.hero.trim()));
 return [
  !name.trim()&&'店舗名',
  (images<1||images>5)&&'FV画像（1〜5枚）',
  !b.phone.trim()&&'電話番号',
  !b.address.trim()&&'住所',
  ![b.businessHours,b.weekdayHours,b.weekendHours].some(hours=>hours.trim())&&'営業時間',
  !b.closedDays.trim()&&'定休日',
  !p?.recommendedIds.some(id=>content.menus.some(menu=>menu.id===id&&menu.visible&&menu.name.trim()))&&'表示対象のおすすめメニュー',
 ].filter((item):item is string=>Boolean(item));
}
/** Public projection: OFF data remains only in storage/editors, not serialized to visitors. */
export function publicProductContent(content:DemoSiteContent):DemoSiteContent{
 const c=structuredClone(content);delete c.importedPhotos;const p=c.product;if(!p)return c;
 c.menus=c.menus.filter(m=>m.visible&&m.name.trim()&&(p.visibility.menu||p.recommendedIds.includes(m.id)));
 c.topics=p.visibility.news?c.topics.filter(t=>t.visible&&t.title.trim()):[];
 if(!p.visibility.chef)p.chef=emptyHpProduct().chef;
 if(!p.visibility.concept){c.basicInfo.concept='';p.conceptPhotos=[];}
 if(!p.visibility.space){c.photos.interior='';p.spacePhotos=[];}
 if(!p.visibility.gallery)c.photos.gallery=[];
 if(!p.visibility.reservation)c.basicInfo.reservationUrl='';if(!p.visibility.social)c.basicInfo.instagramUrl='';
 c.product=pruneProduct(p,c);return c;
}
export function initialProduct(content:DemoSiteContent):HpProduct{const p=emptyHpProduct();if(content.photos.hero)p.heroPhotos=[{id:'legacy-hero',url:content.photos.hero,alt:'店舗のメイン写真',position:'50% 50%'}];if(content.photos.interior)p.spacePhotos=[{id:'legacy-interior',url:content.photos.interior,alt:'店内',position:'50% 50%'}];return p;}
/** Legacy single-slot and product multi-photo editors share their first image. */
export function syncProductSlots(previous:DemoSiteContent,next:DemoSiteContent):DemoSiteContent{
 if(!next.product||next.product!==previous.product)return next;const p=structuredClone(next.product);
 for(const[slot,key]of [['hero','heroPhotos'],['interior','spacePhotos']] as const){if(previous.photos[slot]===next.photos[slot])continue;const url=next.photos[slot];if(!url)p[key]=p[key].slice(1);else if(p[key].length)p[key][0]={...p[key][0],url};else p[key]=[{id:'legacy-'+slot,url,alt:slot==='hero'?'店舗のメイン写真':'店内',position:'50% 50%'}];}
 return {...next,photos:{...next.photos,hero:p.heroPhotos[0]?.url??'',interior:p.spacePhotos[0]?.url??''},product:p};
}
