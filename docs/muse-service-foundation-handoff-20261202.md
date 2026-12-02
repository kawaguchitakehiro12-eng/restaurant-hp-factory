# Muse handoff — service foundation 2026-12-02

Runtime source:774263967742445c03942a2cdd255fb2ff2308e6, verification a9b2d8e,760pinnedsourcefiles. Full Preview build status is recorded in the final PROGRESS checkpoint. These are new technical workflows; prior design QA does not count as their browser PASS.

Protected Preview base:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app

Operator login:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app/login
Customer login:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app/customer/login
Dedicated customer inquiry:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app/customer/sites/codex-customer-qa-20261127/support
Operator inquiry for the same dedicated HP:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app/admin/support/codex-customer-qa-20261127
Operator ledger/mail queue metadata:
https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app/admin/ledger/codex-customer-qa-20261127

Use existing separate authenticated customer/operator profiles; owner MFA and Vercel protection remain enabled. Credentials are not supplied in this document. Dedicated HP ownership was confirmed by Preview metadata read; no existing data changed.

Scope: create one synthetic inquiry with qa-support-20261202 prefix, reload/relogin, operator reply/state, customer thread/reply, confirm state and history. No Muse5 changes, no real personal/card data. A conflict preserves entered text and requires refreshed thread revision. Unknown outcome must use result reconciliation; do not repeatedly submit a second ticket. The internal permanent requestID is displayed for diagnosis. Close synthetic tickets after QA; immutable history is retained, not physically deleted.

Pending mail metadata does NOT mean email sent. No actual Resend/SMTP transport, image attachment/upload, anonymous contact or retry mutation is enabled. All attachments are currently rejected; max3-reference storage slot is only future schema preparation. End/reminder/invoice primitives have localPG/typed-worker evidence, not an active scheduler or real Stripe/registrar execution. Do not attempt manual SQL or invoke internal jobs to change any existing store.

Browser QA has not been performed for this new batch by Codex. Muse owns detailed browser/mobile assessment. Overall service release is not complete; Stripe account, R2/HEIC, full signup/provider/PDF archival/jobs/domain/mail/backups/legal/device gates remain separately tracked.
