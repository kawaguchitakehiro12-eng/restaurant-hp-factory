# Blockers and release gates

- Owner TOTP enrollment/reissue and MFA-protected Preview3625d9e admin/ledger HTTP GET are verified. Dedicated product-bearing fixture browser save/reload/restore verified. Fresh owner financial mutation HTTP and mature MFA recovery/lockout validation still NOT RUN. Do not weaken protection.
- Stripe test credentials/config absent; real test API, SCA, Webhook and refund integration NOT RUN. Current test adapter is injected/local. Never expose keys to chat/Git/logs. No Billing/Invoicing/live calls.
- Real R2/Worker and HEIC decoder not validated. Existing Base64 compatibility path remains; no bulk migration or physical deletion. B catalog metadata tests do not demonstrate object upload/delivery.
- PDF frozen snapshots, metadata list/download UI and deterministic Japanese renderers exist, but original PDF file archival, complete accounting reports and tax/legal issuer configuration remain incomplete. Verification-only PDFs are not formal commercial documents.
- Legal/tax terms/privacy/evidence and issuer/refund documentation require professional confirmation before real contracts.
- Confirm formal publication mandatory fields, retention-rate denominator, Powered-by target URL and demo deletion notice scope rather than inventing them.
- Real service commercial terms/free limits, backups/restoration, deletion tombstones, monitoring and final Muse PC/iPhone/Android QA remain release gates. No renewed Windows/Firewall/WSL investigations.
- Independent feature development must continue while external settings or owner enrollment wait. Full release candidate NOT COMPLETE.


## External commercial hosting gate (2026-12-01)
Existing observed Vercel plan is Hobby. Current Terms section4 limits Hobby to personal/non-commercial use: https://vercel.com/legal/terms . Commercial Production must use approved suitable terms/plan before launch; do not assume free commercial hosting. Current Pro docs list USD20/month platform fee including one deploying seat and USD20 usage credit; overage/additional deploying seats extra: https://vercel.com/docs/plans/pro-plan . No plan/settings changed. Private synthetic development scope is not a legal assurance about commercial eligibility. Owner approval required before any paid change. Avoid additional paid seats/automatic additions; inspect configuration before later approval, not silently change it.

Native applications/portal are deployed in Preview e900777 (source d911151,706 source hashes), full Vercel build status success, deployment8mn1ah9RGU1gkyAdek8HQJYryBab. New authenticated customer action HTTP workflow remains unverified.

V4/V5 native setup/offer/contract and pre-card consent backends are applied to Preview. Owner-only provider-verified expired/revoked setup recovery V6 is also implemented; actual provider recovery and full public UI are NOT RUN. Stripe account is not yet created (owner will prepare later). Actual credentials/SCA/webhook and public card/consent/contract UI remain absent; public review returns disabled flags. Never clear unknown state or auto-retry provider creation. Exact legal/tax-reviewed documents remain owner input, not seeded by development.
Security advisor still reports existing leaked-password-protection disabled (WARN). No auth setting/plan change performed; assess supported plan/cost and obtain approval before changing service settings. Service-only RLS-no-policy INFO does not justify public grants.

2026-12-02 owner response: Stripe account not created; owner will prepare it later. Do not create account, change settings or request secrets in chat. Actual provider/SCA/webhook tests remain NOT RUN. Pre-card consent persistence backend V5 is now implemented/applied (50localPG tests); public UI/provider orchestration still must be wired before activation. Existing unknown-setup recovery remains next independent task.

2026-12-02: Native support text workflow implemented and Preview schema applied after56localPG tests; actual browser customer/operator mutations not yet verified. Attachments, unauthenticated limited contact and actual notification delivery remain incomplete. Provider-verified setup recovery V6 is finished at backend level; it is no longer the next implementation task. Stripe account remains owner-preparation wait. Next independent work: durable canonical outbox dispatch/reconciliation and operational jobs; do not use old commerce dual writes.

2026-12-02 lifecycle: internal canonical end/reminder primitive and1RPC implemented/applied;58localPG and698unitPASS. Actual authenticated scheduler/due-candidate discovery, mail dispatch, domain renewal stop, retention and monthly invoice orchestration remain partial. No hosted lifecycle mutation executed. Next phase implements exact-contract monthly issuance without changing old RPCs.

2026-12-02 operational checkpoints: end/reminder and exact-contract invoice primitives are Preview-applied; no hosted job/invoice mutation, scheduler, mail dispatch or domain API execution. Operator mail queue read is metadata-only, scoped to current HP access. Continue with durable canonical mail claim/result/reconciliation, protected scheduler and candidate discovery; actual Resend config waits separately. Original PDF file archival, R2/HEIC and remaining release gates remain incomplete.
