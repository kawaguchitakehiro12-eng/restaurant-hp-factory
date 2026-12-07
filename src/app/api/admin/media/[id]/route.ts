import {getOperatorAuth} from '@/lib/auth/operator';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {isolatedEditingMediaEnabled,isolatedEditingMedia,isolatedEditingMediaResponse} from '@/lib/media/isolated-editor-service';
import {requireOperatorApi} from '@/lib/auth/operator';
import {getDemoSiteRepository} from '@/lib/repositories';
import {isSameOriginRequest} from '@/lib/auth/request-origin';
import {developmentMedia,mediaDevelopmentEnabled} from '@/lib/media/development-service';
import {authorizedPreviewMap} from '@/lib/media/authorized-display';
import {mediaUrl} from '@/lib/media/reference';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
type Context={params:Promise<{id:string}>};
async function isolatedOwner(){
 const auth=await getOperatorAuth();
 if(auth.status!=='ok')return null;
 const {data,error}=await createAdminDbClient().from('service_staff').select('role').eq('user_id',auth.user.id).eq('active',true).maybeSingle();
 return !error&&data?.role==='owner'?auth.user.id:null;
}
export async function GET(request:Request,{params}:Context){const denied=await requireOperatorApi();if(denied)return denied;try{if(!mediaDevelopmentEnabled()&&!isolatedEditingMediaEnabled())throw Error();const site=await getDemoSiteRepository().findById((await params).id);if(!site)return Response.json({error:'店舗が見つかりません。'},{status:404,headers});if(isolatedEditingMediaEnabled(site.id)){const actor=await isolatedOwner();if(!actor)return Response.json({error:"権限を確認してください。"},{status:403,headers});return await isolatedEditingMediaResponse(actor,site.id,request,"/api/admin/media/"+encodeURIComponent(site.id));}return Response.json({previews:await authorizedPreviewMap(site.id)},{headers});}catch{return Response.json({error:'プレビューを確認できません。'},{status:503,headers});}}
export async function POST(request:Request,{params}:Context){const denied=await requireOperatorApi();if(denied)return denied;try{if(!mediaDevelopmentEnabled()&&!isolatedEditingMediaEnabled())throw Error();if(!isSameOriginRequest(request))return Response.json({error:'拒否されました。'},{status:403,headers});const site=await getDemoSiteRepository().findById((await params).id);if(!site)return Response.json({error:'店舗が見つかりません。'},{status:404,headers});const mime=request.headers.get('content-type')??'';if(!['image/png','image/jpeg','image/webp',...(isolatedEditingMediaEnabled(site.id)?['image/heic','image/heif']:[])].includes(mime))return Response.json({error:'画像形式を確認してください。'},{status:415,headers});const reader=request.body?.getReader();if(!reader)throw Error();let size=0;const chunks:Uint8Array[]=[];while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>4000000){await reader.cancel();return Response.json({error:'画像が大きすぎます。'},{status:413,headers});}chunks.push(p.value);}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}const isolated=isolatedEditingMediaEnabled(site.id),actor=isolated?await isolatedOwner():'operator';if(!actor)return Response.json({error:'権限を確認してください。'},{status:403,headers});const {workflow}=isolated?isolatedEditingMedia(actor,site.id):developmentMedia(actor,site.id),asset=await workflow.upload(actor,site.id,bytes,mime,new URL(request.url).searchParams.get('logo')==='1');return Response.json({url:mediaUrl(site.id,asset.id),asset:{id:asset.id,bytes:asset.bytes,format:asset.format}},{status:201,headers});}catch{return Response.json({error:'保存状態を確認してください。元画像は削除しないでください。'},{status:503,headers});}}
