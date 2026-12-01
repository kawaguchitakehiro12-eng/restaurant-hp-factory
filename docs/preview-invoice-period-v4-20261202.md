# Contract-pinned period invoice V4 — Preview only

Adds one invoker service-role-only RPC and internal typed coordinator. Reuses canonical sales_invoices and the existing immutable finance-v3 document trigger/helper; no new table, legacy replacement, backfill, provider call or extra fee. No public endpoint or scheduler is enabled by this change.

Owner authorization checked before and after parent HP lock. Exact contract/site/revision, completed calendar month, start month/end month and active/cancellation_requested/ended state are checked. Pending/exceptionally cancelled contracts cannot auto-bill. Snapshot price/tax are copied in full with no initial proration; due date is following month20th. Old ended-contract billing remains possible even when a later contract exists. Same HP/month uniqueness is preserved: a conflicting different-contract invoice, changed price or void invoice produces conflict, never silent reissue. Stable permanent request receipts and immutable document payload prevent duplicate or rewritten bills after lost response/payment changes.

Same-month overlap after exceptional cancellation/re-contract remains an owner decision, not automatically double charged. Existing owner commands are unchanged. No Stripe Payments/Billing/Invoicing request, send or real payment runs. Verification-only document metadata is not final original-file archival or tax approval.

Preapply: isolated PG17 tests, exact Preview identity, protected Muse5 hash, old ledger hash, public grants. Rollback: revert/disable the new caller while retaining invoice, document, audit and request history; never delete financial records or unvoid cancelled invoices. Scheduler, missed-period candidate discovery and actual payment adapters remain separate tasks.
