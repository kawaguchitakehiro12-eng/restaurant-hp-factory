import 'server-only';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {ledgerPreviewEnabled} from './config';
import {readMaintenanceWindow} from './maintenance-v1';

export function databaseMaintenanceEnabled(){
 return ledgerPreviewEnabled()&&process.env.VERCEL_GIT_COMMIT_REF==='verify/integrated-service-20261206'&&
  process.env.SALES_MAINTENANCE_DB_ENABLED==='true';
}

export async function readCurrentMaintenanceWindow(){
 if(!databaseMaintenanceEnabled())return {...readMaintenanceWindow(),revision:null};
 try{
  const {data,error}=await createAdminDbClient().from('sales_payment_maintenance_v1')
   .select('starts_at,ends_at,revision').eq('id',true).single();
  if(error||!data||!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('MAINTENANCE_UNAVAILABLE');
  const {starts_at:start,ends_at:end,revision}=data;
  if(start===null&&end===null)return {state:'disabled',revision} as const;
  const from=typeof start==='string'?Date.parse(start):NaN;
  const until=typeof end==='string'?Date.parse(end):NaN;
  if(!Number.isFinite(from)||!Number.isFinite(until)||until<=from||until-from>86_400_000){
   return {state:'invalid',revision} as const;
  }
  const now=Date.now();
  return {state:now<from?'scheduled':now<until?'active':'ended',
   start:new Date(from).toISOString(),end:new Date(until).toISOString(),revision} as const;
 }catch{
  return {state:'invalid',revision:null} as const;
 }
}

export async function currentMaintenanceStartBlocked(){
 const {state}=await readCurrentMaintenanceWindow();
 return state==='active'||state==='invalid';
}
