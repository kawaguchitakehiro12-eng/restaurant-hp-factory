import type {Principal,HpAccess,CustomerMembership,LedgerAction,ContractState,HpContract} from './model';
const staffActions=new Set<LedgerAction>(['read','edit_hp','billing_read','inquiry']);
const customerActions=new Set<LedgerAction>(['read','edit_hp','billing_read','inquiry','card_change','cancel']);
/** Arguments must come from verified server identity and authorized DB rows, not request roles. */
export function mayAccessHp(p:Principal,hp:HpAccess,action:LedgerAction,memberships:readonly CustomerMembership[]){
 if(!p.userId||!hp.hpId)return false;
 if(p.role==='owner')return true;
 if(p.role==='staff')return hp.currentStaffId===p.userId&&staffActions.has(action);
 return p.role==='customer'&&customerActions.has(action)&&memberships.some(m=>m.accountId===hp.customerAccountId&&m.userId===p.userId);
}
/** Suspension does not revoke editing/account access. Contract end does. */
export function customerCapabilities(state:ContractState,outstandingYen:number,publication:'draft'|'published'|'suspended'='draft'){if(!Number.isSafeInteger(outstandingYen)||outstandingYen<0)throw Error('LEDGER_BALANCE_INVALID');const active=state==='active'||state==='cancellation_requested';return {view:true,inquiry:true,billing:true,edit:active,publish:active&&publication!=='suspended',cardChange:active||(state==='ended'&&outstandingYen>0)};}
export function acquiredCount(p:Principal,hps:readonly HpAccess[]){if(!['owner','staff'].includes(p.role))throw Error('LEDGER_ACCESS_DENIED');return new Set(hps.filter(h=>p.role==='owner'||h.acquiredBy===p.userId).map(h=>h.hpId)).size;}
/** Contract acquisition totals include recontracts; no former-customer details are returned. */
export function acquiredContractCount(p:Principal,contracts:readonly Pick<HpContract,'id'|'acquiredBy'>[]){if(!['owner','staff'].includes(p.role))throw Error('LEDGER_ACCESS_DENIED');return new Set(contracts.filter(c=>p.role==='owner'||c.acquiredBy===p.userId).map(c=>c.id)).size;}
