/** Inventory gate only. Never guesses tax, rekeys contracts, selects a winner or writes a migration. */
export type LegacyPresence={available:boolean;contractCount:number;invoiceCount:number};
export function ledgerSourceReadiness(sales:LegacyPresence,commerce:LegacyPresence){
 for(const source of [sales,commerce])if(!Number.isSafeInteger(source.contractCount)||source.contractCount<0||!Number.isSafeInteger(source.invoiceCount)||source.invoiceCount<0)throw Error('LEDGER_INVENTORY_INVALID');
 if(!sales.available||!commerce.available)return {status:'UNKNOWN' as const,reason:'SOURCE_INVENTORY_INCOMPLETE',writeEnabled:false as const};
 const s=sales.contractCount+sales.invoiceCount>0,c=commerce.contractCount+commerce.invoiceCount>0;
 return {status:s&&c?'BLOCKED' as const:'REVIEW_REQUIRED' as const,reason:s&&c?'MULTIPLE_AUTHORITATIVE_CANDIDATES':'APPROVED_CUTOVER_REQUIRED',writeEnabled:false as const};
}
