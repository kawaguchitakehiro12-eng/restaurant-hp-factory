import type {SupabaseClient} from '@supabase/supabase-js';
export function previewTotpRestartEnabled(){return process.env.NEXT_PUBLIC_SAKUPAGE_PREVIEW_ONLY==='true'&&process.env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';}
/** Explicit owner click only; never a general MFA recovery/verified-factor reset. */
export async function restartPreviewPendingTotp(client:SupabaseClient,factorId:string){
 if(!previewTotpRestartEnabled()||!factorId)throw Error('MFA_RESTART_DENIED');
 const identity=await client.auth.getUser();
 if(identity.error||identity.data.user?.email?.toLowerCase()!=='sakupage-e2e-20261124@example.invalid')throw Error('MFA_RESTART_DENIED');
 const current=await client.auth.mfa.listFactors();if(current.error)throw current.error;
 const all=current.data?.all??[];
 if(all.some(f=>f.status==='verified')||!all.some(f=>f.id===factorId&&f.factor_type==='totp'&&f.status==='unverified'))throw Error('MFA_RESTART_DENIED');
 const removed=await client.auth.mfa.unenroll({factorId});if(removed.error)throw removed.error;
 // No automatic retry after any ambiguous result. The SDK owns token handling.
 const enrolled=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'SAKUPAGE operator'});
 if(enrolled.error)throw enrolled.error;if(!enrolled.data)throw Error('MFA_RESTART_INCOMPLETE');
 return enrolled.data;
}
