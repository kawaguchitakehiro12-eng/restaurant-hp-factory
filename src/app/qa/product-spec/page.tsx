import {notFound,redirect} from 'next/navigation';
import {getOperatorAuth} from '@/lib/auth/operator';
import {HpProductQa} from '@/components/customer/HpProductQa';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false},referrer:'no-referrer' as const};
const widths=[1920,1440,1280,768,430,402,390,375];
export default async function ProductSpecQa({searchParams}:{searchParams:Promise<{width?:string;frame?:string}>}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY!=='true'||process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://mesexqltlpybptifwsox.supabase.co')notFound();
 const auth=await getOperatorAuth();if(auth.status==='unavailable')return <main role="alert">認証サービスに接続できません。</main>;if(auth.status!=='ok')redirect('/login');
 const query=await searchParams,width=Number(query.width??1280);if(!widths.includes(width))notFound();
 if(query.frame!=='1')return <main style={{padding:16,background:'#eee'}}><h1>商品仕様の架空データ検証（DB未接続）</h1><p>Build: {process.env.VERCEL_GIT_COMMIT_SHA??'UNKNOWN'}</p><nav>{widths.map(w=><a key={w} href={'?width='+w} style={{marginRight:16}}>{w}px</a>)}</nav><p>実際のiframe viewportです。保存・共有・公開はできません。</p><div style={{overflowX:'auto'}}><iframe title={width+'px商品仕様検証'} width={width} height={900} src={'?width='+width+'&frame=1'} style={{width,minWidth:width,border:0,background:'#fff'}}/></div></main>;
 return <><p>架空データ・DB未接続 ／ Build: {process.env.VERCEL_GIT_COMMIT_SHA??'UNKNOWN'}</p><HpProductQa/></>;
}
