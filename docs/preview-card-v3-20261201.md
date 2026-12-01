# Preview card-proof V3 change record — 2026-12-01

Target exclusively mesexqltlpybptifwsox. Proposal service-card-v3-preview.sql adds one append-only RLS-protected table and two service-role-only invoker RPCs. No old RPC replacement, backfill, activation, send, charge or live key. Local PG17 35/0 (../service-ledger-pg-1796131386672/results.json).

Legacy setup/card-change v2 stores seti_ in method_ref and must never be dispatched as a payment method. New verified-card binding keeps seti_, pm_ and cus_ separately, current method revision/CAS, permanent receipt and append-only history. Existing accounts/HP authorization and confirmed email checked inside RPC. Masked display only brand,last4,expiry,verified time; provider IDs are not exposed by its display RPC. A stale legacy writer cannot falsely show an old verified card.

Trust boundary: only a future server-side Stripe test verification flow may call the bind RPC after exact SetupIntent/customer/HP/payment-method/test-mode checks. It does not independently query Stripe. No browser or public API accepts a claimed successful card proof. Durable customer/setup request reservation, actual Stripe configuration and verified contract completion remain incomplete; this migration alone is NOT card registration completion.

Before apply: exact Preview checked; financial contracts0; protected5 baseline using full site+content row JSON ordered by site ID:96a273f5d47aec89b4e3365478cb468d526153fcc94029c3b0a274a0fae7aebf (different serialization from older fingerprint, compare only same query). SQL007/original RPCs unchanged. No existing table columns touched.

Rollback: revert new API/UI readers and leave new empty catalog/RPCs inert. If any binding has been recorded, retain it and immutable audit/request evidence; do not drop or delete histories. Do not dispatch legacy seti_ method refs. No broad privilege/security/feature rollback. No automatic destructive DOWN script.

Hosted application and after-audit pending at creation of this record. Record actual results in PROGRESS.md.

Applied service_card_v3_preview successfully after local35/0. Post-audit:0cardrows,0financialcontracts,RLStrue,publicRPCgrants0,authenticatedtableSELECTfalse; protected5 full-row fingerprint unchanged96a273f5d47aec89b4e3365478cb468d526153fcc94029c3b0a274a0fae7aebf. New authenticated masked-cardGET returned data:null on dedicated syntheticHP after Preview00ea7a7 build. No new binding inserted into hostedDB, no provider connection, no business data changed.
