# Development plan

2026-12-02 continuation: scheduler/due discovery/durable claim and domain request/approval/end wrapper implemented (75PG/769unit); backup retention/encryption/tombstone planning implemented, no actual backup. Continue recovery/monitoring, domain provider state verification/adoption, public contract orchestration and actual external test setup as dependencies allow. New independent Preview preparation must precede push; existing frozen Muse build stays unchanged.

2026-12-02 checkpoint: cancellation receipt binding and period retention source/API/dashboard are implemented with757unit/71PG tests. New-source deployed build/HTTP pending a separately verified protected Preview or completed frozen Muse handoff. Continue independent protected scheduling/global due discovery and domain ledger/manual approval; do not wait for Stripe account or repeat passed save QA. Exact evidence and limitations are in PROGRESS.md latest checkpoint.

Goal: complete a pre-Production release candidate; Production migration/deploy remains separately approved. Baseline source5f7ba85, Preview702c84e. Follow requirements in PRODUCT_SPEC.md.

1 Verify authenticated ledger HTTP (read and synthetic-only mutation), apply B after compatibility/security/PG tests. Completion: real protected HTTP and Preview DB persistence evidence, no Muse data changes.
2 Wire product-aware atomic saving and durable image catalog to operator/customer workflows, reservation/recovery and owner guards; implement missing image UX/HEIC only after decoder tests. Completion: real Preview persistence; R2 actual connection separately identified, not substituted by mocks.
3 Web application30day URL, recipient identity, profile/domains/consents/signature, verified Stripe setup and immutable evidence. Completion: synthetic test-mode complete flow, duplicate/expiry/race tests. No legal placeholder may enable real contracts.
4 Stripe test transport/config, dispatch/reconciliation/webhook/idempotency/refunds. Completion: actual Stripe test API, SCA/nonretryable/unknown/replay tests, no live key/charge. No Billing/Invoicing.
5 Immutable document generation/storage/download (confirmation/invoice/receipt/refund/correction); owner-only credits/void/refund and financial reports. Completion: no overwrite, Japanese rendering, totals and permissions verified.
6 Operations: arrears/notice grace/owner actions, end jobs, domain/manual fallback, safe notification outbox, support/FAQ, costs/KPIs. Completion: deterministic replayable jobs, full API/UI workflow, external settings not falsely completed.
7 Security/MFA/recovery, dependency fixes, backups/restoration/deletion tombstones, quota/uptime monitoring. Completion: measured proof plus explicit external/manual blocks.
8 Cursor CSS integration review, Muse five-template160/200 and PC/iPhone/Android QA; final integration/regression and release/rollback package. User approves Production last.

Independent work continues across waiting tasks. No optional-feature expansion. Cursor worktree work/cursor-ui-pilot-20261201 stays separate; Bar CSS reserved to Cursor, no automated Cursor operation. Muse receives exact build/URL and technical limitations; no mass re-entry by Codex.

2026-12-02: Native support text API/UI is implemented;56localPG and695unit baseline pass. Next independent implementation is durable canonical mail outbox dispatch/reconciliation and operational jobs, followed by original PDF object archival. Real Stripe/R2/SMTP/domain settings remain separate external waits; support browser mutation QA is still outstanding. Complete release gate evidence before Production approval.

2026-12-02 exact-contract billing: additive Preview RPC issued-period V4 and typed internal coordinator implemented;60localPG PASS. Full scheduler/month backfill/actual payment remains incomplete; existing invoice issue API is unchanged, new coordinator has no public endpoint. Same-month different-contract overlap or exceptional cancellation must not auto-double-bill or silently resurrect a void invoice.

2026-12-02 parallel continuation: Bar85e6473 integrated; Cursor5CSS workspace ready, Musea9b2d8e frozen. Native TEST mail reservations/results and bounded owner HP job API/core implemented locally;65PG/717unit tests pass. Current next independent work is private original PDF reservation/verification/download integrity. Provider connections/scheduler/global usage/actual archive remain separate gates; do not update Muse's frozen source branch.
