import 'server-only';
import {requireCustomerUser,CustomerAccessError} from '@/lib/customer/server';
import {createAdminDbClient} from '@/lib/supabase/admin';
import {operatorMfaRequired,operatorMfaSatisfied} from '@/lib/auth/operator-mfa';
/** Global operator entry; individual RPCs independently filter current assignments. */
export async function requireLedgerOperator(){
 const user=await requireCustomerUser(),db=createAdminDbClient();
 const {data,error}=await db.from('service_staff').select('role').eq('user_id',user.id).eq('active',true).maybeSingle();
 if(error)throw new CustomerAccessError(503);if(!data||!['owner','staff'].includes(data.role))throw new CustomerAccessError(403);
 if(operatorMfaRequired()&&!await operatorMfaSatisfied(user))throw new CustomerAccessError(403);
 return{user,db,role:data.role as 'owner'|'staff'};
}
