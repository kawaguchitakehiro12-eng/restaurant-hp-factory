/** Only call with claims verified by Supabase getClaims(), never decoded request JSON. */
export function freshTotpProof(claims:Record<string,unknown>,userId:string,issuer:string,nowSeconds:number){
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 if(claims.sub!==userId||claims.iss!==issuer||claims.aal!=='aal2'||claims.role!=='authenticated'||typeof claims.exp!=='number'||claims.exp<=nowSeconds||!Number.isFinite(nowSeconds)||typeof claims.session_id!=='string'||!uuid.test(claims.session_id)||!(claims.aud==='authenticated'||Array.isArray(claims.aud)&&claims.aud.includes('authenticated')))throw Error('FRESH_TOTP_REQUIRED');
 const methods=Array.isArray(claims.amr)?claims.amr:[];
 const times=methods.filter(v=>v&&typeof v==='object'&&v.method==='totp'&&typeof v.timestamp==='number'&&Number.isSafeInteger(v.timestamp)).map(v=>v.timestamp as number);
 const at=Math.max(...times);
 if(!Number.isFinite(at)||at>nowSeconds||nowSeconds-at>300)throw Error('FRESH_TOTP_REQUIRED');
 return {reauthenticatedAt:new Date(at*1000).toISOString(),sessionId:claims.session_id};
}
