# Native signed-in support V1 — Preview only (2026-12-02)

Scope: additive tickets/messages tables, immutable-message and ticket-CAS guards, two invoker RPCs. Canonical sales-v2 authorization is used; legacy commerce inquiry storage is not written. No Production change, old RPC replacement, backfill or existing data mutation.

Access: server pins authenticated actor; owner can read all tickets for an HP, staff only currently assigned HPs, customers only current own HP/account tickets. Prior-account history remains owner-visible but is hidden from a replacement customer. Support remains available after contract end or suspension. Tables have RLS, no public/anon/authenticated privileges; service_role only and RPC authorization remain mandatory. Immutable bodies are not copied to audit/mail payloads.

Create/reply/state operations use permanent request receipts and parent-first site locks. Replies require ticket revision; duplicate request never duplicates body/outbox. GET status projects only a matching support receipt. Generic ledger status now also projects only its public saved/request/replayed fields; internal setup reservations cannot leak through that endpoint. Lost replies/read-back failures remain unknown, inputs are retained, no automatic resubmission. Keyset pagination: 20 tickets/50 messages; no unbounded image/body list transfer.

No physical image operation. Attachments are rejected by the current API/RPC; database slot supports at most three future references, but actual upload/ownership integration must be added before enabling. New inquiry/operator reply enqueue TEST-only mail metadata; there is no sending worker connected and no real email is sent. Public unauthenticated login-failure contact still pending. No SLA, phone/LINE/editing support.

Pre-apply: exact Preview mesexqltlpybptifwsox identity, local PG17 harness, protected Muse5 full-row fingerprint, old ledger definition hash, public grants/RLS checks. Migration must be applied once with apply_migration, never old sales-operations SQL. Validation artifacts recorded in PROGRESS.md after completion.

Rollback: revert native support route/UI callers to previous source while retaining tickets/messages, permanent receipts, audit and pending mail metadata. Disable native entry if necessary. Do not drop tables, delete messages or replay unknown sends. Additive schema has no existing-row dependencies requiring a destructive rollback.

Manual handoff after deployment: customer /customer/sites/<owned-slug>/support; operator /admin/support/<site-id> (linked from HP ledger). Use separate operator/customer browser sessions and dedicated synthetic fixtures, never Muse5. Check creation/reply/state/reload and no other-HP access; actual browser verification is not substituted by local tests.
