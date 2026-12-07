import {readPublicEditingMedia} from '@/lib/media/public-editor-media';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'};
export async function GET(request:Request,{params}:{params:Promise<{slug:string;asset:string}>}){
 try{
  const {slug,asset}=await params;
  const query=new URL(request.url).searchParams;
  const size=query.get('size')??'pc';
  if(query.size>(query.has('size')?1:0)||!['pc','mobile','thumb'].includes(size))return new Response(null,{status:400,headers});
  const bytes=await readPublicEditingMedia(slug,asset,size as 'pc'|'mobile'|'thumb',new URL(request.url).hostname);
  if(!bytes)return new Response(null,{status:404,headers});
  return new Response(new Uint8Array(bytes).buffer,{headers:{...headers,'Content-Type':'image/webp'}});
 }catch{return new Response(null,{status:503,headers});}
}
