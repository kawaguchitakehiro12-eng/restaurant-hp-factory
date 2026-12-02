# Release checklist

Status PASS/FAIL/BLOCKED/NOT RUN/PARTIAL; implementation and real integration are separate. Date2026-12-01, technical ownerCodex, browser/design/deviceMuse. Baseline source5f7ba85/Preview702c84e. Final full gates below are NOT implicitly passed by baseline unit625/PG20.

|ID|Final-design gate05|Status|Evidence / remaining|
|---|---|---|---|
|R01|Demo7day/share/count/revoke,signup30day,retention/formalization race|PARTIAL|Native link/draft and local atomic sameHP formalization/share-revoke PASS; actual Stripe/signup/retention workflow open|
|R02|Five templates each160/200,PC/iPhone/Android,no fabricated info|BLOCKED|Muse final scores/device evidence required|
|R03|All product editing/persistence/deletion/preview/publication,5s heavy photos|NOT RUN|Delta save small fixtureMusePASS; product integrations pending|
|R04|RealR2/3sizes/HEIC/quota/reuse/crop/recovery|BLOCKED|Local-only variants/catalog; real configuration pending|
|R05|Real web signup/auth/consent/setup/contract/evidence/PDF/tempURL|PARTIAL|V4 durable setup/offer/atomic completion/evidence/PDF locally verified; real Stripe/SCA/full consent UI/tempURL/archival incomplete|
|R06|Stripe actual testAPI20/25/5/SCA/unknown/refund/documents|BLOCKED|Test settings missing; no live action allowed|
|R07|Six months/reminder/end00:00/final bill/retention/recontract|PARTIAL|Local old-debt denial/newID/new6month re-contract verified; actual job/mail/retention and timed workflow pending|
|R08|Arrears/minimum/grace/stop/force/payments/emergency/collection|NOT RUN|DB/policy tests partial, operations incomplete|
|R09|Domains5choices/tempURL/DNS/SSL/redirect/renewal|BLOCKED|Actual configuration/purchase separate approval|
|R10|Operator11/customer7/KPI/role/costs/search/mobile|PARTIAL|Canonical customer contract/payment/doc-list wired; remaining menus/KPI/costs/mobile QA open|
|R11|Notifications/tasks/FAQ/support/maintenance/non-AI monitoring|PARTIAL|Authenticated help/manual page added; native support/outbox/real mail/settings and full flow pending|
|R12|RLS/API isolation/MFA/recovery/secrets/dependencies/audit|PARTIAL|Owner MFA+HTTP verified; dependencies0; localPG52PASS; setup recovery backend implemented, actual provider/MFA recovery/full isolation and existing Auth advisory gates open|
|R13|Daily backup/retention/images/restore/tombstones/Stripe/80%|BLOCKED|Actual restore/secure provider setup required|
|R14|Legal/tax/privacy/consent/docs/domain responsibility|BLOCKED|Owner professional review|
|R15|External production/cost/owner/migration/rollback/final checks|BLOCKED|Not authorized; prepare only|

No Production transition until all required gates have evidence and explicit user approval. Keep commits/environment/timestamps with each new result in PROGRESS.md.


2026-12-02 R11 update: native signed-in inquiry/thread/reply/state text persistence implemented with scoped API+RPC/CAS and localPG56PASS. Hosted schema applied, real customer/operator browser workflow and actual mail/attachments/unauthenticated contact remain NOT RUN. Gate remains PARTIAL.

2026-12-02 R07/R08 continuation: canonical end/reminder worker primitive and exact-contract completed-month invoicing added and Preview-applied after60localPG tests; no actual scheduler/provider invocation. Existing midnight read guards remain. Final debt retained. Domains/mail/retention/scheduler/payment integration gates remain open; do not mark operational lifecycle complete.

2026-12-02 R11/R12 continuation: TEST-only durable mail ledger (new RLS table/2RPCs/guard) and owner job reminder-read helper applied after isolatedPG65PASS; unit717PASS. Source mail worker and fresh-owner bounded jobs API are local only, with no actual mail transport/cron/provider invocation. Frozen Musea9b2d8e continues unchanged; Bar integration/new source browser/fullbuild NOT RUN. R11/R12 remain PARTIAL. Full original PDF archival is next independent task.
