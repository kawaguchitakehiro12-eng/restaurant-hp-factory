import 'server-only';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {operatorMfaRequired,operatorMfaSatisfied} from '@/lib/auth/operator-mfa';
export async function requireLedgerHpAccess(siteId:string){
 const user=await requireCustomerUser(),db=createAdminDbClient();
 const {data:staff,error:staffError}=await db.from('service_staff').select('role').eq('user_id',user.id).eq('active',true).maybeSingle();
 if(staffError)throw new CustomerAccessError(503);
 const {data:site,error}=await db.from('demo_sites').select('current_staff_id,customer:customers(auth_user_id)').eq('id',siteId).maybeSingle();
 if(error)throw new CustomerAccessError(503);
 const customers=site?Array.isArray(site.customer)?site.customer:[site.customer]:[];
 const role=staff?.role==='owner'?'owner':staff?.role==='staff'&&site?.current_staff_id===user.id?'staff':customers.some(c=>c?.auth_user_id===user.id)?'customer':null;
 if(!site||!role)throw new CustomerAccessError(403);
 if(role!=='customer'&&operatorMfaRequired()&&!await operatorMfaSatisfied(user))throw new CustomerAccessError(403);
 return {user,db,role};
}
