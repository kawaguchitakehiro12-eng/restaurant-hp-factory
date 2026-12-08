import {TemplateQaTiming} from '@/components/public/TemplateQaTiming';
import {PreviewMediaDiagnostics} from '@/components/public/PreviewMediaDiagnostics';
import {notFound,redirect} from 'next/navigation';
import {getOperatorAuth} from '@/lib/auth/operator';
import {operatorMfaRequired,operatorMfaSatisfied} from '@/lib/auth/operator-mfa';
import {getDemoSiteRepository} from '@/lib/repositories';
import {isSharedSiteVisible} from '@/lib/stores/site-visibility';
import {resolveDemoStore} from '@/lib/stores/demo-content-resolver';
import {authorizedMediaDisplay} from '@/lib/media/authorized-display';
import {PublicStoreView} from '@/components/public/PublicStoreView';

export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false},referrer:'no-referrer' as const};
const widths=[1920,1440,1280,768,430,402,390,375];
const slugs=['yugetsu','cafe-hidamari','bar-tsukikage','winebar-budou','izakaya-hotaru'].map(s=>'muse-design-qa-20261125-'+s);

/** Preview-only, operator-authorized real iframe viewport; no customer/public access shortcut. */
export default async function TemplateQa({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{width?:string;frame?:string;media?:string;timing?:string}>}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY!=='true'||process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://mesexqltlpybptifwsox.supabase.co')notFound();
 const auth=await getOperatorAuth();
 if(auth.status==='unavailable')return <main role="alert">認証サービスに接続できません。</main>;
 if(auth.status!=='ok')redirect('/login');
 if(operatorMfaRequired()&&!await operatorMfaSatisfied(auth.user))redirect('/admin/security');
 const {slug}=await params;if(!slugs.includes(slug)&&slug!=='synthetic-muse-qa-20261206')notFound();
 const query=await searchParams,width=Number(query.width??1280);if(!widths.includes(width))notFound();
 const path='/qa/templates/'+encodeURIComponent(slug);
 if(query.frame!=='1')return <main style={{background:'#eee',minHeight:'100vh',padding:12}}><h1 style={{fontSize:18}}>店舗の画面幅別表示検証（Preview DB）</h1><p>Build: {process.env.VERCEL_GIT_COMMIT_SHA??'UNKNOWN'} ／ iframe viewport: {width}px</p><p><a href={path+'?width='+width+'&frame=1&media=1'}>登録写真・地図の単体診断</a> ／ <a href={path+'?width='+width+'&timing=1'}>表示時間を計測</a></p><nav style={{display:'flex',gap:16,flexWrap:'wrap'}}>{widths.map(w=><a key={w} href={path+'?width='+w}>{w}px</a>)}</nav><p>縮小画像ではありません。枠の内側で実際のCSSメディアクエリが動作します。幅が画面を超える場合は外側を横スクロールしてください。</p>{query.timing==='1'?<TemplateQaTiming src={path+'?width='+width+'&frame=1'} width={width}/>:<div style={{overflowX:'auto'}}><iframe title={width+'px実viewport'} src={path+'?width='+width+'&frame=1'} width={width} height={900} style={{width,minWidth:width,border:0,background:'white'}}/></div>}</main>;
 const site=await getDemoSiteRepository().findBySlug(slug);if(!site||!isSharedSiteVisible(site))notFound();
 const resolution=await authorizedMediaDisplay({status:'found' as const,...resolveDemoStore(site)},site.id,'edit');
 if(query.media==='1'){const seen=new Set<string>();return <><p>Build: {process.env.VERCEL_GIT_COMMIT_SHA}</p><PreviewMediaDiagnostics photos={resolution.store.photos.filter(p=>{if(!p.url||seen.has(p.url))return false;seen.add(p.url);return true}).map(p=>({src:p.url,label:p.role+'：'+p.alt}))} mapUrl={resolution.store.mapEmbedUrl} registeredAddress={resolution.store.address}/></>;}
 return <PublicStoreView resolution={resolution} canonicalPath={path} />;
}
