import {OperatorInputError,readOperatorJson} from '@/lib/api/operator-input';
import {CustomerAccessError} from '@/lib/customer/server';
import {HttpObjects} from '@/lib/media/http-objects';
import {isolatedEditingMediaEnabled} from '@/lib/media/isolated-editor-service';
import {collectProductImageBackupPage} from '@/lib/media/product-image-backup';
import {isolatedProductBackupStorage,isolatedRestoreSite} from '@/lib/media/product-backup-storage';
import {createIsolatedImageRestoreTarget} from '@/lib/media/product-restore-target';
import type {ProductLibraryState} from '@/lib/media/product-library';
import {finishImageBackupRestoreV1,stageImageBackupRestorePageV1} from '@/lib/service-ledger/isolated-restore-v1';
import {requireFreshLedgerOwner} from '@/lib/service-ledger/owner-server';

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request){
 if(process.env.MEDIA_EDITOR_BACKUP_ENABLED!=='true'||!isolatedEditingMediaEnabled(isolatedRestoreSite))return reply({state:'disabled'},503);
 try{
  const {action,generation,after,offset,manifestSha256,...extra}=await readOperatorJson(request,900);
  if(Object.keys(extra).length||typeof generation!=='string'||!/^qa-[a-z0-9-]{1,64}$/.test(generation))return reply({state:'invalid'},400);
  const collect=action==='collect',stage=action==='stage',finish=action==='finish';
  if(!collect&&!stage&&!finish)return reply({state:'invalid'},400);
  if(collect&&(offset!==undefined||manifestSha256!==undefined||!(after===null||(typeof after==='string'&&after.length<=200))))return reply({state:'invalid'},400);
  if(stage&&(after!==undefined||!((offset===null&&manifestSha256===null)||
   (typeof offset==='number'&&Number.isSafeInteger(offset)&&offset>=16&&offset<1500&&offset%16===0&&typeof manifestSha256==='string'&&/^[a-f0-9]{64}$/.test(manifestSha256)))))return reply({state:'invalid'},400);
  if(finish&&(after!==undefined||offset!==undefined||manifestSha256!==undefined))return reply({state:'invalid'},400);
  const {db,user}=await requireFreshLedgerOwner();
  async function read(capture:boolean){
   const result=await db.rpc('hp_image_backup_generation_v1',{p_actor:user.id,p_generation:generation,p_capture:capture});
   if(result.error)throw Error('IMAGE_BACKUP_GENERATION_UNKNOWN');
   return result.data as {deleted:boolean;catalog:ProductLibraryState;capturedAt:string;checkedThrough:string}|null;
  }
  const snapshot=await read(collect&&after===null);
  if(!snapshot||snapshot.deleted||!Array.isArray(snapshot.catalog?.images))return reply({state:'unavailable'},409);
  const origin=process.env.NEXT_PUBLIC_MEDIA_ORIGIN??'',secret=process.env.MEDIA_EDITOR_CONTROL_SECRET??'';
  if(collect){
   const {backup}=isolatedProductBackupStorage(origin,secret);
   const page=await collectProductImageBackupPage(generation,isolatedRestoreSite,snapshot.catalog,new HttpObjects(origin,secret),backup,after as string|null);
   return reply({state:'verified',count:page.entries.length,nextAfter:page.nextAfter,testOnly:true});
  }
  // Turning off new retirement requests must preserve existing reservations.
  const {data:retirements,error:retirementError}=await db.from('hp_image_retirement_requests_v1').select('image_id').eq('site_id',isolatedRestoreSite);
  if(retirementError)return reply({state:'unconfirmed'},503);
  const reserved=new Set(retirements.map(row=>row.image_id));
  if(snapshot.catalog.images.some(image=>reserved.has(image.id)))return reply({state:'retirement-conflict'},409);
  const target=createIsolatedImageRestoreTarget(user.id,db,origin,secret);
  const context={sourceProject:'mesexqltlpybptifwsox',targetKind:'isolated-local' as const,snapshotAt:snapshot.capturedAt,
   asOf:snapshot.checkedThrough,tombstonesCheckedThrough:snapshot.checkedThrough,tombstones:[]};
  if(stage){
   const cursor=offset===null?null:{offset:offset as number,manifestSha256:manifestSha256 as string};
   const {next,verified}=await stageImageBackupRestorePageV1(generation,isolatedRestoreSite,snapshot.catalog,context,target,cursor);
   return reply({state:'staged',next,verified,testOnly:true});
  }
  const receipt=await finishImageBackupRestoreV1(generation,isolatedRestoreSite,snapshot.catalog,context,target,async()=>{
   const latest=await read(false);
   if(!latest||latest.deleted)throw Error('RESTORE_DELETION_LEDGER_CHANGED');
   return {...context,asOf:latest.checkedThrough,tombstonesCheckedThrough:latest.checkedThrough};
  });
  return reply({state:'restored',...receipt,testOnly:true});
 }catch(error){return reply({state:'unconfirmed'},error instanceof OperatorInputError||error instanceof CustomerAccessError?error.status:503);}
}
