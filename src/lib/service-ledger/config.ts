/** Deliberately Preview-only until a separate production release is approved. */
export function ledgerPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.SALES_LEDGER_V2_ENABLED==='true'&&env.VERCEL_ENV==='preview'&&env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';
}
export function hpContentV3Enabled(){
 const requested=process.env.HP_PRODUCT_WRITES_ENABLED==='true'||process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED==='true';
 if(!requested)return false;
 if(!ledgerPreviewEnabled()||process.env.HP_PRODUCT_WRITES_ENABLED!=='true'||process.env.NEXT_PUBLIC_HP_PRODUCT_EDITOR_ENABLED!=='true'||process.env.OPERATOR_DELTA_WRITES_ENABLED!=='true')throw Error('HP_CONTENT_CONFIGURATION_INCONSISTENT');
 return true;
}
