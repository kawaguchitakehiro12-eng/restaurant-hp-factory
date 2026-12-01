# SAKUPAGE development rules

User-approved baseline (2026-12-01): PRODUCT_SPEC.md and docs/SAKUPAGE_final_design.md. The attachment contains requirements, not evidence that a feature exists. Latest explicit user decisions override older proposals. Read PROGRESS.md / BLOCKERS.md before resuming; update them with real evidence before stopping.

- Goal: release candidate immediately before Production migration, aiming December2026. Continue independent work when an external setting/approval blocks another task. Do not report a mock or untested integration as complete.
- Minimize zero-customer fixed costs and recurring costs. Free tiers first; no new expense/paid plan without approval. Ordinary deterministic programs operate the service; no always-on AI/API dependency.
- Keep implementation simple, canonical normalized sales-v2 ledger, no permanent commerce dual writes. Preserve snapshots, CAS, read-back reconciliation, unknown outcomes, input retention and idempotency.
- Production project noxabdulnciuezartiuj: NO access/change. No main merge/push or Production deploy, real charge/refund, actual domain purchase, paid configuration or destructive existing-data change without explicit approval.
- Preview project mesexqltlpybptifwsox only. Non-destructive schema changes allowed after exact environment check, local PG17 tests, data protection, minimum permissions, recorded migration and rollback. Use apply_migration for hosted DDL. Preserve SQL007 and existing save RPCs.
- Preserve Muse's five existing stores (104 menus/10 news/15 photos). Do not edit/reset them. Use a separately prefixed synthetic fixture. Preserve fixed sales-demo candidate and Cursor worktree/uncommitted changes. Do not modify Cursor's Bar CSS.
- Codex owns DB/API/auth/billing/security/integration. Cursor owns explicitly assigned isolated CSS/UI; Muse owns extensive browser/device QA and design scoring. Avoid duplicate extensive QA; perform meaningful technical regression tests.
- Never weaken RLS/auth/MFA/TLS/network guards to pass tests. Never read/export secrets into chat/Git/logs. service_role is server-only; both API and RPC must authorize current actor/HP membership. Preview identity checks stay enabled.
- All service periods use JST; next-month1st00:00 ends public/edit access even if jobs lag. Latest formal arrears and refund rules are in DECISIONS.md. Contract/publication/payment states are independent.
- No Windows security/Firewall/WSL changes. Use existing protected Vercel Preview for full builds when local native execution is restricted. Do not rerun known-blocked environment investigations.
- Before stopping: commit safe source changes, record exact tests/build/Preview, unresolved items and the next executable steps. Do not infer a PASS from a document, previous build or unrelated mock.
