# Progress

## Verified checkpoint 2026-12-01
Branch feature/release-readiness-20261201, based on5f7ba8572ccb9e1dacabfd6b92840effa5dd48b1. This is NOT a completed release candidate. Final design preserved verbatim at docs/SAKUPAGE_final_design.md (SHA25606b4d9981c0f0759ba0d1fde0bff4e781361372a9d614ca302bafbb6aa813e2c).

- Actual authenticated GET /api/service-ledger/codex-service-qa-20261201 on protected fixed Preview702c84e returned owner/draft and empty ledger arrays. Owner login succeeded normally; no browser credentials extracted. New MFA implementation still requires deployment and owner enrollment before new authenticated mutation tests.
- Preview migrations applied after isolated PG17 tests: hp_product_image_catalog_v2_preview, service_finance_v3_preview, hp_product_content_v3_preview. Original SQL007 and original save RPCs unchanged. No existing data migration/backfill.
- Post-application audit: Muse5 full site/content/revision SHA9320a5413ebdbdc6c1eb7baf88f79557367822515cfcdf7a134499948b835ba0 unchanged. New3tables RLS true; anon/authenticated execution count0 on new public RPCs. Preview financial contracts0/payment events0 (no real contracts/charges).
- Dedicated synthetic site codex-service-qa-20261201 only: B product CAS persisted; stale CAS/foreign actor rejected. Catalog holds reserved synthetic image metadata only (600bytes reservation, no real object/R2 upload). Legacy contracted/draft fixture is NOT a canonical financial contract.
- Local PG17:24 test groups PASS, results ../service-ledger-pg-1796122435596/results.json. Covers canonical ledger permissions/idempotency, refunds+paired credits/void/immutable documents, product/image CAS and product-aware delta wrapper. Not actual Stripe/R2 integration.
- Unit regression628PASS/0fail/0skip; additional configuration fail-closed test1PASS. TypeScript PASS. Lint0errors/6warnings (existing internal location navigation). npm audit after targeted compatible dependency fixes and PDF packages:0critical/0high/0moderate/0low, evidence ../service-ledger-v2-20261201/npm-audit-with-pdf.json.
- Japanese six-kind PDF generation implemented with licensed embedded BIZUDPGothic and integrity checks; deterministic reissue/pagination unit tests PASS. Actual invoice PNG rendered and viewed legible; legal/tax identity not configured and PDFs explicitly marked verification-only. PDF original file archival/list UI still incomplete.
- Product-aware operator/customer V3 saves implemented, exact Preview/flags/actor checks; existing v2 atomic diff/photo handling reused. Public editor activation and new source full build pending verification branch sync.
- Operator TOTP gate plus fresh five-minute verified TOTP proof for owner financial operations implemented. Owner enrollment/recovery and protected HTTP end-to-end remain unverified. No MFA bypass or automatic enrollment.

## Resume sequence
1 Commit safe checkpoint, sync independent verification source hashes; enable only productV3/MFA scoped to exact Preview; push verify/editor-operations-20261127 only; obtain real Vercel Next build result.
2 Owner enrolls TOTP through normal /admin/security UI (no secrets in chat). Verify new authenticated read/owner operation/customer denial without editing Muse5.
3 New V3 real Preview synthetic save/readback/old-writer protection verification and image catalog recovery cases.
4 Continue independent Web application/immutable evidence/Stripe test transport/PDF archive and UI implementation. No actual Stripe test API PASS until secure test credentials configured. Do not treat local mocks as integration.
5 Operations/outbox/support/domain manual workflow/backups/legal/device QA remain release gates; continue independent tasks during waits.

Production, fixed sales candidate and Cursor Bar CSS untouched. No main push, live payment/refund/email/domain purchase, physical image deletion or bulk migration.

## Preview build confirmation
Verification commit3763e4f9d13ab007309a6ea33e5ec3fd15524446 (source2ad090f94d192f0583a9c37a88016231f49d8073): Vercel8Zox8Rbb8wEvBxd3sroNAsxfm3sj Ready,56seconds, Preview environment and verify/editor-operations-20261127 confirmed in Deployment Details.680source hashes checked. Fixed URL remains https://restaurant-hp-fac-git-a55802-kawaguchitakehiro12-8449s-projects.vercel.app . New /admin/security renders normally using existing owner session; enrollment button not clicked by Codex. New protected business access awaits owner TOTP enrollment; no weakening/bypass.

Stripe test fixed-origin HTTP transport added independently: official API version2026-11-18.endive pinned; test key only, Payments/Setup/Refund/Customer endpoint allowlist, redirect/error/no-auto-retry,12second abort/1MB response bounds, raw card fields denied. Two additional transport tests PASS, TypeScript PASS. No external Stripe call made, no credentials configured, no Preview network allowlist expansion. Official sources: https://docs.stripe.com/api/versioning and https://docs.stripe.com/api/refunds/object . Refund object has no livemode field: refund adapter still needs test PaymentIntent binding; do not simply require a nonexistent property or disable test-mode checks globally.

Long synthetic contract PDF7pages structurally verified; actual final page rendered and viewed with legible Japanese and correct page number. Original PDF object archival remains pending.

## Latest checkpoint and next owner action
Preview c900d8d96526fdbebe4c3b7c0e349a0b5ede70e6, source153e1840908938c88b4cd9ea41ffb701242f29ac: Vercel deployment93iFz8v2EUJqZKPfrJsbafNbBnpU Ready30seconds, Preview environment, exact verification branch confirmed.683source hashes verified before push; unchanged protected fixed URL. Further source changes in this checkpoint are status documentation only.

Actual Preview contentV3 RPC persist/readback/restore on codex-service-qa-20261201 passed and retained unchanged photos/product. New MFA enrollment page rendered, but Codex did not register a factor or handle QR/OTP. Owner must enroll through /admin/security before authenticated owner mutation HTTP can continue. Recovery/important-operation reauth and actual Stripe/R2/legal/full application workflows are still open; overall service release candidate is NOT complete.

Latest checks: full regression628/0 plus focused configuration1/0 and Stripe HTTP2/0; TypeScript PASS; lint0errors6warnings; isolatedPG17 24/0; targeted dependency npm audit allseverities0. No full browser/Muse QA substituted by these tests.

Source tree clean at checkpoint; Cursor and fixed candidate status checked clean, neither edited. Preview retains prior two untracked handoff artifacts. No Production connection/change, main push, real transaction/send/purchase, external paid setting or bulk data migration.

## TOTP input-screen recovery2026-12-01
Owner reported no code input after QR was scanned. Confirmed code defect: installed Supabase listFactors implementation places unverified factors only in data.all; original UI read only data.totp (verified), so reopening during enrollment could hide the form and suggest duplicate enrollment. This establishes the defect, not direct observation of the owner's browser/session. Fixed own-pending-factor resume from data.all, explicit selection for multiple factors, no automatic factor deletion/re-enrollment. Labelled bordered48px code input always rendered, disabled until factor lookup succeeds; initialization race blocked. Provider success alone triggers /admin replace/refresh; errors retain factor and clear transient code.3new screen tests PASS plus fresh-TOTP proof test PASS; TypeScript PASS; targeted lint0errors1imgwarning (QR intentionally remains local data-image, never image optimization). No DB/auth configuration/security-policy change; no actual OTP read by Codex.

TOTP recovery Preview f8c8562: Vercel GitHub status success confirmed2026-12-01, deployment9ToFU8dCK9yjJ1tQReNAfwwhW7tB, sourceb42eb0e/685hashes. Fixed URL unchanged. Owner browser remains under manual takeover; no CUA access, OTP entry, factor deletion or auth-setting change performed. Owner should reload /admin/security, reuse existing authenticator entry, enter latest6digits in visible field. Actual owner challenge result remains unverified until user returns control.

## MFA-3 visible input and actionable errors
Owner screenshot showed original pre-fix text; stale page remains a possibility, not proven browser state. Preview auth logs were queried as aggregate action/status/error codes only (no tokens, QR, OTP or personal identifiers). Observed3 mfa_factor_not_found404 and1 mfa_factor_name_conflict422; current approved test owner has1unverifiedTOTP factor. No code-mismatch error observed in that aggregate; do not claim the owner's exact request is definitively correlated.
Added explicit2px dark input border, white background/dark24px text,56px minimum height and label, independent of inherited CSS. MFA-3/build identifier makes old page detectable. Verification first confirms selected factor still belongs to current authenticated factor list, never automatically switches factors; fixed allowlisted error messages distinguish stale factor/code mismatch/session/rate limit/expiry. No provider text or code logs.5screen/error tests plus existing fresh-proof test PASS; TypeScript PASS; targeted lint0errors1QRimgwarning. No auth factor/configuration modification or database write. User remains in manual takeover; Codex did not view/read additional QR or enter OTP.
