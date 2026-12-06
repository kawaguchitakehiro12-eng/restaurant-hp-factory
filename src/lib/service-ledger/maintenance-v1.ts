import {ledgerPreviewEnabled} from './config';

/** A bounded Preview maintenance window for new provider operations. */
export function readMaintenanceWindow(env:NodeJS.ProcessEnv=process.env,now=Date.now()){
 if(!ledgerPreviewEnabled(env)||env.SALES_MAINTENANCE_ENABLED!=='true')return {state:'disabled'} as const;
 const utc=/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
 const start=env.SALES_MAINTENANCE_START_AT??'',end=env.SALES_MAINTENANCE_END_AT??'';
 const from=Date.parse(start),until=Date.parse(end);
 if(!utc.test(start)||!utc.test(end)||!Number.isFinite(from)||!Number.isFinite(until)||
  new Date(from).toISOString().replace('.000Z','Z')!==start||new Date(until).toISOString().replace('.000Z','Z')!==end||
  until<=from||until-from>86_400_000)return {state:'invalid'} as const;
 return {state:now<from?'scheduled':now<until?'active':'ended',start,end} as const;
}

export function maintenanceStartBlocked(env:NodeJS.ProcessEnv=process.env,now=Date.now()){
 const {state}=readMaintenanceWindow(env,now);
 return state==='active'||state==='invalid';
}
