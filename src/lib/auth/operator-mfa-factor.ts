export type OperatorTotpFactor={id:string;factor_type:string;status:string;friendly_name?:string};
/** listFactors.totp contains VERIFIED factors only; all also includes enrollment awaiting a code. */
export function resumableTotpFactors(all:OperatorTotpFactor[]){
 const totp=all.filter(f=>f.factor_type==='totp'&&['verified','unverified'].includes(f.status));
 const verified=totp.filter(f=>f.status==='verified');
 return verified.length?verified:totp;
}
