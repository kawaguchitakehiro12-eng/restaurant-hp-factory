/** Canonical service types; no migration, provider call or legacy write is enabled here. */
export type ContractState='pending'|'active'|'cancellation_requested'|'ended'|'cancelled';
export type PriceSnapshot={netYen:number;taxBps:number;taxYen:number;grossYen:number;version:string};
export type HpContract={id:string;hpId:string;customerAccountId:string;contractorSnapshotId:string;state:ContractState;startOn:string|null;endOn:string|null;price:PriceSnapshot;acquiredBy:string|null};
export type LedgerInvoice={id:string;hpId:string;contractId:string;serviceMonth:string;dueOn:string;state:'draft'|'issued'|'void';price:PriceSnapshot;paidYen:number;refundedYen:number;creditedYen:number;arrearsConfirmedAt:string|null};
export type PaymentAttempt={id:string;invoiceId:string;sequence:number;kind:'normal'|'retry_1'|'retry_2'|'manual'|'customer';state:'pending'|'processing'|'requires_action'|'succeeded'|'failed'|'unknown'|'blocked';methodRevision?:number;retryable?:boolean;providerRef:string|null;idempotencyKey:string;requestedAt:string;resolvedAt:string|null};
export type CollectionState='unhandled'|'chasing'|'promised'|'partially_recovered'|'recovered'|'abandoned';
/** 'owner' here is the SERVICE owner. Legacy commerce 'owner' means customer. Never cast it. */
export type Principal={userId:string;role:'owner'|'staff'|'customer'};
export type HpAccess={hpId:string;customerAccountId:string;currentStaffId:string|null;acquiredBy:string|null};
export type CustomerMembership={accountId:string;userId:string};
export type LedgerAction='read'|'edit_hp'|'billing_read'|'inquiry'|'card_change'|'cancel'|'refund'|'force_end'|'suspend'|'global_finance'|'settings';
