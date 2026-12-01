import type {DemoSite} from '@/types/demo';
const KIND='site-delta-v1';
const groups=['basicInfo','photos','menus','topics','importedPhotos','product'];
const blocked=new Set(['__proto__','prototype','constructor']);
const canonical=(v:unknown)=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
export const sameSaveValue=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
function image(v:unknown):v is string{return typeof v==='string'&&/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(v);}
function references(root:unknown){const found=new Map<string,string[]>();function walk(v:unknown,path:string[]){if(image(v)&&path[0]==='content')found.set(v,path);else if(v&&typeof v==='object')for(const[k,x]of Object.entries(v)){if(blocked.has(k))throw Error('保存形式を確認してください。');walk(x,[...path,k]);}}walk(root,[]);return found;}
function encode(value:unknown,base:unknown):unknown{const refs=references(base);function walk(v:unknown):unknown{if(image(v)&&refs.has(v))return {$savedImage:refs.get(v)};if(Array.isArray(v))return v.map(walk);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>{if(blocked.has(k))throw Error('保存形式を確認してください。');return[k,walk(x)];}));return v;}return walk(value);}
function decode(value:unknown,base:unknown):unknown{let chars=0,nodes=0;function walk(v:unknown,depth=0):unknown{if(++nodes>20000||depth>20)throw Error('保存形式を確認してください。');if(v&&typeof v==='object'&&!Array.isArray(v)&&Object.hasOwn(v,'$savedImage')){const keys=Object.keys(v),path=(v as {$savedImage:unknown}).$savedImage;if(keys.length!==1||!Array.isArray(path)||path.length<3||path.length>7||path[0]!=='content')throw Error('写真参照を確認してください。');let current=base;for(const key of path){if(typeof key!=='string'||blocked.has(key)||!current||typeof current!=='object'||!Object.hasOwn(current,key))throw Error('写真参照を確認してください。');current=(current as Record<string,unknown>)[key];}if(!image(current))throw Error('写真参照を確認してください。');chars+=current.length;if(chars>4000000)throw Error('保存容量を超えました。');return current;}if(typeof v==='string'){chars+=v.length;if(chars>4000000)throw Error('保存容量を超えました。');}if(Array.isArray(v))return v.map(x=>walk(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>{if(blocked.has(k))throw Error('保存形式を確認してください。');return[k,walk(x,depth+1)];}));return v;}return walk(value);}
export function compactSiteSave(next:DemoSite,base?:DemoSite):unknown{
 if(!next.content||!base?.content||base.contentLoaded===false||base.id!==next.id||!base.contentRevision||base.contentRevision!==next.contentRevision)return next;
 const patch=Object.fromEntries(groups.filter(k=>!sameSaveValue((next.content as unknown as Record<string,unknown>)[k],(base.content as unknown as Record<string,unknown>)[k])).map(k=>[k,(next.content as unknown as Record<string,unknown>)[k]===undefined?{remove:true}:{value:encode((next.content as unknown as Record<string,unknown>)[k],base)}]));
 const {content:ignored,...site}=next;void ignored;return{transport:KIND,site,contentPatch:patch};
}
export function isCompactSiteSave(v:Record<string,unknown>){return v.transport===KIND;}
export function expandSiteSave(raw:Record<string,unknown>,current:DemoSite):unknown{
 if(Object.keys(raw).some(k=>!['transport','site','contentPatch'].includes(k))||!raw.site||typeof raw.site!=='object'||Array.isArray(raw.site)||!raw.contentPatch||typeof raw.contentPatch!=='object'||Array.isArray(raw.contentPatch))throw Error('保存形式を確認してください。');
 const site=raw.site as Record<string,unknown>;if(site.id!==current.id||!site.contentRevision||site.contentRevision!==current.contentRevision||Object.hasOwn(site,'content'))throw Error('更新状態が変わりました。再読み込みしてください。');
 const content={...current.content} as Record<string,unknown>;for(const [k,op]of Object.entries(raw.contentPatch)){if(!groups.includes(k)||!op||typeof op!=='object'||Array.isArray(op))throw Error('保存形式を確認してください。');const action=op as Record<string,unknown>;if(action.remove===true&&k==='importedPhotos'&&Object.keys(action).length===1)delete content[k];else if(Object.keys(action).length===1&&Object.hasOwn(action,'value'))content[k]=decode(action.value,current);else throw Error('保存形式を確認してください。');}return{...site,content};
}
export function compactSavedSite(saved:DemoSite,submitted:DemoSite){return{transport:KIND,site:encode(saved,submitted)};}
export function expandSavedSite(raw:unknown,submitted:DemoSite):DemoSite{if(raw&&typeof raw==='object'&&(raw as Record<string,unknown>).transport===KIND)return decode((raw as Record<string,unknown>).site,submitted) as DemoSite;return raw as DemoSite;}
export function compactCustomerBody(content:import('@/types/customer-site').CustomerContent,site:import('@/types/customer-site').CustomerSite):unknown{
 if(!site.revision)return {content,revision:site.revision};
 return {transport:'customer-delta-v1',revision:site.revision,contentPatch:Object.fromEntries(groups.filter(k=>k!=='importedPhotos'&&!sameSaveValue((content as unknown as Record<string,unknown>)[k],(site.content as unknown as Record<string,unknown>)[k])).map(k=>[k,{value:encode((content as unknown as Record<string,unknown>)[k],site)}]))};
}
export function expandCustomerBody(body:Record<string,unknown>,site:import('@/types/customer-site').CustomerSite):unknown{
 if(body.transport!=='customer-delta-v1')return body;
 if(Object.keys(body).some(k=>!['transport','revision','contentPatch'].includes(k))||body.revision!==site.revision||!site.revision)throw Error('更新状態を確認してください。');
 const base={id:site.id,contentRevision:site.revision,content:site.content} as DemoSite;
 const full=expandSiteSave({transport:KIND,site:{id:site.id,contentRevision:body.revision},contentPatch:body.contentPatch},base) as DemoSite;
 return {revision:body.revision,content:full.content};
}
export function compactCustomerReceipt(saved:import('@/types/customer-site').CustomerSite,submitted:import('@/types/customer-site').CustomerContent){return {transport:'customer-delta-v1',site:encode(saved,{content:submitted})};}
export function expandCustomerReceipt(value:unknown,submitted:import('@/types/customer-site').CustomerContent):unknown{return value&&typeof value==='object'&&(value as Record<string,unknown>).transport==='customer-delta-v1'?decode((value as Record<string,unknown>).site,{content:submitted}):value;}
