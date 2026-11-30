import {notFound} from 'next/navigation';
import {createDemoSiteFromForm} from '@/lib/admin/demo-create';
import {createEmptyDemoContent} from '@/types/demo-content';
import {resolveDemoStore} from '@/lib/stores/demo-content-resolver';
import {PublicStoreView} from '@/components/public/PublicStoreView';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
/** Verification-repository-only synthetic render: no DB, Auth session, or writes. Vercel protection remains. */
export default async function Fixture({params}:{params:Promise<{template:string}>}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='verify/editor-operations-20261127'||process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://mesexqltlpybptifwsox.supabase.co')notFound();
 const {template}=await params;
 const options=[['cafe','カフェ 陽だまり'],['bar','Bar 月影'],['bal','ワインバル 葡萄'],['izakaya-casual','大衆酒場 ほたる'],['luxury-japanese','割烹 悠月']] as const;
 const option=options.find(([id])=>id===template);if(!option)notFound();
 const site=createDemoSiteFromForm({storeName:option[1],storeSlug:'synthetic-quality-'+template,businessType:'cafe',sourceUrl:'',address:'',templateId:option[0],prospectName:'架空',contactPersonName:'',phone:'',email:'fixture@example.invalid',salesStatus:'considering',salesMemo:''}).demoSite;
 site.content=createEmptyDemoContent();
 Object.assign(site.content.basicInfo,{catchCopy:'季節を楽しむ、街の小さなお店',subCopy:'おいしい時間を、いつもの街で。',concept:'これはレイアウト検証専用の架空データです。写真が少なくても料理とお店の魅力が伝わる構成を確認します。',address:'架空県架空市1-2-3',phone:'03-0000-0000',businessHours:'17:00–23:00',instagramUrl:'',reservationUrl:''});
 const photo='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#80664c"/><circle cx="700" cy="400" r="240" fill="#dcbf8c"/><circle cx="700" cy="400" r="170" fill="#70845c"/><text x="80" y="130" fill="white" font-size="48">SYNTHETIC IMAGE</text></svg>');
 const distinct=(label:string)=>photo.replace('SYNTHETIC%20IMAGE',encodeURIComponent(label));site.content.photos.hero=distinct('HERO');site.content.photos.interior=distinct('ROOM');site.content.photos.food=distinct('FOOD');
 site.content.menus=Array.from({length:24},(_,i)=>({id:String(i),name:(i%3?'季節のおすすめメニュー':'じっくり煮込んだお肉と季節野菜の特製料理')+String(i+1),price:i%2?'1200':'8800',description:'素材の香りを活かした一品。料理の説明を省略せずに読みやすく表示します。',imageUrl:i===0?photo:'',visible:true,sortOrder:i}));
 site.content.topics=[{id:'synthetic-news',title:'架空のお知らせ',body:'これは表示確認専用です。実際の営業情報ではありません。',date:'2026.11',visible:true}];
 return <><p style={{position:'relative',zIndex:100,fontSize:12,padding:8,background:'#fff',color:'#111'}}>架空表示検証・DB未接続 ／ Build: {process.env.VERCEL_GIT_COMMIT_SHA}</p><PublicStoreView resolution={{status:'found',...resolveDemoStore(site)}} canonicalPath={'/qa/fixtures/'+template}/></>;
}
