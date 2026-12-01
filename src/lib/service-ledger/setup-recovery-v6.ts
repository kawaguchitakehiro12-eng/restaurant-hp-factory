import 'server-only';
import type {StripeTestPayments} from './stripe-test';
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string}|null}>};
type Owner={id:string;reauthenticatedAt:string;sessionId:string};
type Input={setupSessionId:string;kind:'customer'|'setup';providerRef:string;reason:string;requestId:string};
const uuid=(v:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
/** Owner proof comes from requireFreshLedgerOwner. Provider IDs are candidates, not browser-supplied success proofs. */
export async function reconcileTestSetupV6(db:Db,stripe:Pick<StripeTestPayments,'retrieveCustomer'|'retrieveCardSetup'>,owner:Owner,input:Input){
 if(!uuid(owner.id)||!uuid(owner.sessionId)||!Number.isFinite(Date.parse(owner.reauthenticatedAt))||!uuid(input.setupSessionId)||!uuid(input.requestId)||!input.reason.trim()||input.reason.length>2000||!['customer','setup'].includes(input.kind)||!(input.kind==='customer'?/^cus_[A-Za-z0-9]+$/:/^seti_[A-Za-z0-9]+$/).test(input.providerRef))throw Error('SETUP_RECOVERY_INPUT_INVALID');
 const read=await db.rpc('sales_setup_inspect_v6',{p_actor:owner.id,p_setup:input.setupSessionId});if(read.error)throw Error(read.error.code==='42501'?'SETUP_RECOVERY_ACCESS_DENIED':'SETUP_RECOVERY_READ_UNAVAILABLE');
 const s=read.data as {id:string;state:string;site_id:string;customer_id:string;customer_ref:string|null;setup_ref:string|null;revision:number};
 if(!s||s.id!==input.setupSessionId||!s.site_id||!s.customer_id||!Number.isSafeInteger(s.revision)||s.revision<1)throw Error('SETUP_RECOVERY_RECORD_INVALID');
 const prior=await db.rpc('sales_setup_recovery_status_v6',{p_actor:owner.id,p_setup:s.id,p_request:input.requestId,p_kind:input.kind,p_provider_ref:input.providerRef,p_reason:input.reason});
 if(prior.error)throw Error(prior.error.code==='PT409'?'SETUP_RECOVERY_REQUEST_COLLISION':'SETUP_RECOVERY_STATUS_UNAVAILABLE');
 if(prior.data){const receipt=prior.data as Record<string,unknown>;if(receipt.saved!==true||receipt.requestId!==input.requestId||receipt.setupSessionId!==s.id||typeof receipt.replayed!=='boolean'||receipt.state!==(input.kind==='customer'?'setup_due':'created'))throw Error('SETUP_RECOVERY_RECEIPT_INVALID');return{outcome:'saved' as const,data:receipt};}
 if(input.kind==='customer'){
  if(!['customer_processing','customer_unknown'].includes(s.state)||s.customer_ref!==null)throw Error('SETUP_RECOVERY_STATE_CHANGED');
  const verified=await stripe.retrieveCustomer(input.providerRef,s.customer_id);if(verified.customerId!==input.providerRef)throw Error('SETUP_RECOVERY_PROVIDER_MISMATCH');
 }else{
  if(!['setup_processing','setup_unknown'].includes(s.state)||!s.customer_ref||s.setup_ref!==null)throw Error('SETUP_RECOVERY_STATE_CHANGED');
  await stripe.retrieveCustomer(s.customer_ref,s.customer_id);
  const verified=await stripe.retrieveCardSetup(input.providerRef,s.customer_ref,s.site_id);
  if(verified.id!==input.providerRef||verified.livemode!==false||verified.object!=='setup_intent'||verified.customer!==s.customer_ref||(verified.metadata as Record<string,unknown>|undefined)?.hp_id!==s.site_id||!['requires_payment_method','requires_confirmation','requires_action','processing','succeeded'].includes(String(verified.status)))throw Error('SETUP_RECOVERY_PROVIDER_MISMATCH');
 }
 let result:Awaited<ReturnType<Db['rpc']>>;try{result=await db.rpc('sales_setup_reconcile_v6',{p_actor:owner.id,p_setup:s.id,p_revision:s.revision,p_kind:input.kind,p_provider_ref:input.providerRef,p_reason:input.reason,p_request:input.requestId,p_reauthenticated_at:owner.reauthenticatedAt,p_session:owner.sessionId});}catch{return{outcome:'unknown' as const};}
 if(result.error){if(['42501','22023','PT409'].includes(result.error.code??''))throw Error(result.error.code==='PT409'?'SETUP_RECOVERY_CONFLICT':'SETUP_RECOVERY_REJECTED');return{outcome:'unknown' as const};}
 const value=result.data as Record<string,unknown>|null;
 if(value?.saved!==true||value.requestId!==input.requestId||value.setupSessionId!==s.id||typeof value.replayed!=='boolean'||value.revision!==s.revision+1||value.state!==(input.kind==='customer'?'setup_due':'created'))return{outcome:'unknown' as const};
 return{outcome:'saved' as const,data:value};
}
