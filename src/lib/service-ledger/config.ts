/** Deliberately Preview-only until a separate production release is approved. */
export function ledgerPreviewEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.SALES_LEDGER_V2_ENABLED==='true'&&env.VERCEL_ENV==='preview'&&env.NEXT_PUBLIC_SUPABASE_URL==='https://mesexqltlpybptifwsox.supabase.co';
}
