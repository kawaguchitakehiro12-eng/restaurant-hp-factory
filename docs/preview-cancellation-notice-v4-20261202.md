# Cancellation receipt binding and retention

Additive Preview-only sales_customer_cancel_v4 delegates existing conditions and CAS to unchanged v3. Only newly created pending receipts receive original contract/customer/request identifiers. Replays, including old v3 receipts, remain unchanged; no backfill. Authorization and HP lock precede changes. Missing or ambiguous receipt rolls back the whole transaction. No table, existing RPC or public grant changes.

Notice builder requires explicit TEST receipt and verified .invalid addresses from trusted context. Contract/account/date mismatch fails closed; withdrawn requests are obsolete; historical unbound receipts require review. Includes end date, final service month and next-month20 payment date. No transport or actual sending.

Rollback: restore prior API routing to v3 first; retain the additive function and receipts. Drop only the exact v4 function after no-caller verification and approval if needed. Never undo cancellation records or rewrite old payloads. Production excluded.

Local PG17:70PASS/0fail at ../service-ledger-pg-1796171648587/results.json. Full regression754PASS/0fail/0skip; TypeScriptPASS; lint0errors6existingwarnings. Hosted application, HTTP and new full build recorded separately.

Owner-confirmed retention: period-start active HPs that continue through period end / period-start active HPs. New acquisitions excluded; unique HPs; gaps followed by re-contract are not continuous. Explicit instants/JST boundaries, zero denominator gives no percentage, incomplete periods provisional, end effective at closing boundary counts churn. Missing historical establishment instants must not be fabricated. Eight focused tests pass. Canonical DB source, exceptional contract cancellation handling, owner API and dashboard integration remain pending; pure calculation is not a completed dashboard feature.
