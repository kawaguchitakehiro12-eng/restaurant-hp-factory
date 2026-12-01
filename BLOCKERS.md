# Blockers and release gates

- Protected owner login and old-build authenticated A HTTP GET are resolved. New operator MFA implementation requires protected Preview deployment, owner TOTP enrollment and recovery procedure validation; actual new-build owner mutation HTTP remains NOT RUN. Do not weaken protection to bypass this gate.
- Stripe test credentials/config absent; real test API, SCA, Webhook and refund integration NOT RUN. Current test adapter is injected/local. Never expose keys to chat/Git/logs. No Billing/Invoicing/live calls.
- Real R2/Worker and HEIC decoder not validated. Existing Base64 compatibility path remains; no bulk migration or physical deletion. B catalog metadata tests do not demonstrate object upload/delivery.
- PDF frozen snapshots and deterministic Japanese renderer exist, but original PDF file archival, listing/UI, complete accounting reports and tax/legal issuer configuration remain incomplete. Verification-only PDFs are not formal commercial documents.
- Legal/tax terms/privacy/evidence and issuer/refund documentation require professional confirmation before real contracts.
- Confirm formal publication mandatory fields, retention-rate denominator, Powered-by target URL and demo deletion notice scope rather than inventing them.
- Real service commercial terms/free limits, backups/restoration, deletion tombstones, monitoring and final Muse PC/iPhone/Android QA remain release gates. No renewed Windows/Firewall/WSL investigations.
- Independent feature development must continue while external settings or owner enrollment wait. Full release candidate NOT COMPLETE.
