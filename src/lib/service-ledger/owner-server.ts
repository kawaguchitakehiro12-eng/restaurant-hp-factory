import 'server-only';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {CustomerAccessError} from '@/lib/customer/server';
import {freshTotpProof} from './reauth';
export async function requireFreshLedgerOwner(){
 const auth=await createServerSupabaseClient(),{data,error}=await auth.auth.getUser();
 if(error||!data.user)throw new CustomerAccessError(401);
 const user=data.user,db=createAdminDbClient(),staff=await db.from('service_staff').select('role').eq('user_id',user.id).eq('active',true).maybeSingle();
 if(staff.error)throw new CustomerAccessError(503);
 if(staff.data?.role!=='owner')throw new CustomerAccessError(403);
 if(!user.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified'))throw new CustomerAccessError(403);
 const verified=await auth.auth.getClaims();if(verified.error||!verified.data?.claims)throw new CustomerAccessError(401);
 try{return {user,db,...freshTotpProof(verified.data.claims,user.id,(process.env.NEXT_PUBLIC_SUPABASE_URL??'')+'/auth/v1',Date.now()/1000)};}catch{throw new CustomerAccessError(403);}
}
