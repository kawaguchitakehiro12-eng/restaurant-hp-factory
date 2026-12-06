import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {compressImage} from '@/lib/media/compress';
import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';
import {supportUuid} from '@/lib/service-ledger/support-v1';
import {createAdminDbClient} from '@/lib/supabase/admin';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!value.includes('\0');

export async function POST(request:Request){
 if(!guestSupportPreviewEnabled())return reply({error:'ログインに関する問い合わせ窓口は準備中です。'},503);
 try{
  const {id,email,subject,body,pictures,...extra}=await readOperatorJson(request,2_460_000);
  if(Object.keys(extra).length||!supportUuid(id)||!text(email,254)||!/^[^\s@]+@[^\s@]+\.invalid$/i.test(email.trim())||
   !text(subject,200)||!text(body,4000)||!Array.isArray(pictures)||pictures.length>3){
   return reply({error:'検証用のメールアドレスと入力内容を確認してください。'},400);
  }
  const attachments:string[]=[];
  for(const picture of pictures){
   if(typeof picture!=='string'||picture.length>800_030)return reply({error:'画像は1枚600KB以内にしてください。'},413);
   const data=/^data:(image\/(?:jpeg|png|webp));base64,([a-zA-Z0-9+/]+={0,2})$/.exec(picture);
   if(!data||data[2].length%4!==0)return reply({error:'画像はJPEG、PNG、WebPで添付してください。'},415);
   const bytes=Buffer.from(data[2],'base64');
   if(bytes.length>600_000)return reply({error:'画像は1枚600KB以内にしてください。'},413);
   try{
    const compressed=await compressImage(bytes,data[1],false,8_000_000);
    if(compressed.bytes.length>150_000)return reply({error:'画像の解像度を下げて再添付してください。'},413);
    attachments.push(Buffer.from(compressed.bytes).toString('base64'));
   }catch{return reply({error:'画像を読み取れません。別の画像を添付してください。'},415);}
  }
  const {data,error}=await createAdminDbClient().rpc('sales_guest_support_submit_v1',{
   p_id:id,p_email:email.trim().toLowerCase(),p_subject:subject.trim(),p_body:body.trim(),p_pictures:attachments,
  });
  if(error?.code==='PT429')return reply({error:'現在の受付上限に達しました。時間をおいて再度お試しください。'},429);
  if(error?.code==='PT409')return reply({error:'同じ受付番号で内容を変更できません。先に送信結果を確認してください。'},409);
  if(error||data!==true)throw Error('GUEST_SUPPORT_RECEIPT_UNKNOWN');
  return reply({received:true,id});
 }catch(error){
  if(error instanceof OperatorInputError)return reply({error:error.message},error.status);
  return reply({error:'受付結果を確認できません。同じ内容で受付を再確認してください。'},503);
 }
}
