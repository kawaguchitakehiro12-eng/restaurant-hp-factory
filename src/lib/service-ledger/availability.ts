import 'server-only';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {ledgerPreviewEnabled} from './config';
import {effectiveContractEnded} from './lifecycle';
/** null means this HP has no canonical contract. Never falls back after a DB error. */
export async function ledgerContractAvailability(siteId:string):Promise<{pending:boolean;ended:boolean}|null>{
 if(!ledgerPreviewEnabled())return null;
 const {data,error}=await createAdminDbClient().from('sales_contracts').select('state,ended_on').eq('site_id',siteId).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(error)throw Error('LEDGER_AVAILABILITY_UNKNOWN');
 return data?{pending:data.state==='pending',ended:effectiveContractEnded(data)}:null;
}

export async function ledgerContractEnded(siteId:string):Promise<boolean|null>{const v=await ledgerContractAvailability(siteId);return v?v.pending||v.ended:null;}
