import 'server-only';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import type {User} from '@supabase/supabase-js';
export function operatorMfaRequired(){return process.env.OPERATOR_MFA_REQUIRED==='true'||process.env.VERCEL_ENV==='production';}
/** Called after getUser; signature verification and current verified factor are both required. */
export async function operatorMfaSatisfied(user:User){
 if(!user.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified'))return false;
 const client=await createServerSupabaseClient(),{data,error}=await client.auth.getClaims();if(error||!data?.claims)return false;
 const c=data.claims;return c.sub===user.id&&c.aal==='aal2'&&c.role==='authenticated'&&c.iss===(process.env.NEXT_PUBLIC_SUPABASE_URL??'')+'/auth/v1'&&typeof c.exp==='number'&&c.exp>Date.now()/1000;
}
