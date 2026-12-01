# Preview change and rollback record —2026-12-01

Only mesexqltlpybptifwsox was accessed. Production was not accessed. Final-design approval covers additive non-destructive Preview changes after isolated PG17 tests.

Applied through recorded migrations:
- hp_product_image_catalog_v2_preview: one catalog table, two RPCs, product preservation trigger; previously approved scope.
- service_finance_v3_preview: refunds/documents tables, server-only finance RPCs, append-only document capture; no original row backfill. Existing event-kind CHECK extended without removing old values. Invoice/document snapshots do not permit ordinary update/delete.
- hp_product_content_v3_preview: new authorized delta wrapper, product/image-reference validation trigger; old SQL007 and original save RPCs retained unchanged.

Prerequisites/protection: local PG1724 groups PASS; additive schema only; RLS enabled; anon/authenticated execute0 on new RPCs. Service-role calls still check actor/HP membership. Owner credit/refund commands additionally require current owner and fresh verified TOTP proof pinned by server, not client time. No financial contract/payment exists in Preview.

Post-audit protected Muse5 site/content/revision fingerprint:
9320a5413ebdbdc6c1eb7baf88f79557367822515cfcdf7a134499948b835ba0
Matches before application; no changes to their104menus/10news/15photos.

Actual synthetic-only Preview verification:
- codex-service-qa-20261201 product CAS persisted; stale revision and foreign actor rejected.
- image catalog has reserved metadata only, no uploaded object,600bytes reservation.
- new contentV3 changed catchCopy, read it from persisted row, verified unchanged photos/product, restored original content through CAS in the same committed transaction. This is DB RPC validation, not a new authenticated HTTP mutation PASS.
- protected old-build A HTTP GET returned owner/draft/empty contract arrays.
- new protected Preview3763e4f fully built Ready56seconds (source2ad090f); MFA page renders. Owner enrollment pending.

Safe rollback:
1 Stop new write UI/dispatch; do not change/delete stored contract/evidence/document/catalog/product rows or image objects.
2 Revert application usage of the new wrapper only after setting both product editor/write flags off together. Retain operator delta v2 and existing SQL007. Product-preservation and ownership guards remain enabled so old writers cannot erase new data; conflicting old writes must fail with visible error rather than silently discard fields.
3 Keep added schema/RPCs dormant and access-restricted. Financial history and schema are not dropped. Any future destructive rollback requires a separate reviewed migration and approval.
4 MFA is a security requirement: application rollback is not authorization to disable it. No RLS/grant broadening, TOTP removal or secret resets.

Limitations: original PDF byte-object archival, complete Web signup/provider dispatch/refund reconciliation/report UI, actual Stripe/R2/SMTP, legal/tax issuer configuration, recovery and device QA remain unfinished. No live operation or formal publication is enabled by these changes.
