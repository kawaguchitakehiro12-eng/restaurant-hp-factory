import 'server-only';
import type {createAdminDbClient} from '@/lib/supabase/admin';
import {integratedStage4StripeSite} from './stripe-sandbox-config';
import {isStage6ScenarioSite} from './config';
import {supportUuid} from './support-v1';

export async function isStage4StripeReservation(db:ReturnType<typeof createAdminDbClient>,operation:'payment'|'refund',id:string){
 if(!supportUuid(id))return false;
 const table=operation==='payment'?'sales_payment_attempts':'sales_refunds';
 const {data:reservation,error:reservationError}=await db.from(table).select('invoice_id').eq('id',id).maybeSingle();
 if(reservationError)throw Error('STRIPE_RESERVATION_SCOPE_UNAVAILABLE');
 if(!reservation)return false;
 const {data:invoice,error:invoiceError}=await db.from('sales_invoices').select('site_id').eq('id',reservation.invoice_id).maybeSingle();
 if(invoiceError)throw Error('STRIPE_RESERVATION_SCOPE_UNAVAILABLE');
 return invoice?.site_id===integratedStage4StripeSite||
  (operation==='payment'&&isStage6ScenarioSite(invoice?.site_id));
}
