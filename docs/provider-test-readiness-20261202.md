# Provider test-readiness continuation — 2026-12-02

No real provider call, account creation, secret acquisition, paid setting, charge/refund, domain registration/DNS update or email send was performed. All new transport tests inject responses. Account/credential setup remains owner-operated; do not paste keys into chat.

## Stripe
Existing stripe-test-http.ts already implements pinned API version, allowed object paths, streaming response bounds, idempotency, raw-card denial, sanitized unknown outcomes and verified402 PaymentIntent extraction. It and its original3tests remain unchanged. The new stripe-test-http-v1.ts is an additive wrapper around that transport: verifies own /v1/account matches configured acct_ and /v1/balance explicitly has livemode=false before any mutation, adds exact field allowlists and caches proof only for the same closed-over key/account. Requires sk_test_ and the existing pinned2026-11-18.endive version. No Billing/Invoicing/Connect-account override/raw-card creation paths. No automatic retries or env reads. Owner account not created yet; actual API/SCA/webhook/refund/full signup remain NOT RUN.

During development an Add File operation collided with the existing HTTP test filename; caught by git diff review, original file restored byte-for-byte and additive tests moved to stripe-test-http-v1.test.cjs. No existing tests or transport behavior removed. Focused old+new Stripe and Registrar14testsPASS. ES2017 TypeScript target incompatibility in new budget arithmetic was corrected using BigInt() without changing project target.

Official references checked:
https://docs.stripe.com/api/balance/balance_retrieve
https://docs.stripe.com/api/versioning
https://raw.githubusercontent.com/stripe/stripe-node/master/src/resources/Accounts.ts

## Registrar
Official Registrar Sandbox provides /accounts/{id}/registrar-sandbox/domain-check and registration-status. New read-only adapter exposes check/status only, explicitly injected transport, fixed origin/sandbox namespace, .com validation, no IDN/premium support, exact returned-domain binding, strict USD decimal parsing and safe errors. No register/update/stopRenewal/DNS method exists. Status success never means DNS/SSL/publication readiness. Budget function requires explicit FX and extraJPY costs, rounds up using integer arithmetic, checks both initial/renewal estimates against2500JPY and always returns purchaseAuthorized=false. It is a sandbox estimate, not actual cost or approval.

Official references:
https://developers.cloudflare.com/api/resources/registrar_sandbox/methods/check/
https://developers.cloudflare.com/api/resources/registrar_sandbox/subresources/registration_status/methods/get/
https://developers.cloudflare.com/registrar/registrar-api/
Registrar real registration requires owner billing/contact/agreement/token setup; none performed. Current API-beta guide describes limitations, so renewal/registrant/transfer capabilities must be validated against the exact account/API before implementation; retain manual fallback. Registrant rights/transfer obligations and final contract wording still require owner/legal review. Do not interpret API capability as permission to buy.

## Preview and limits
Muse Preview remains a9b2d8e/source7742639 with its existing network/secret guards unchanged. It rejects Stripe/R2/Resend credentials. No new code push/deploy while frozen. A separate safe Preview branch must have exact Preview Supabase provenance, runtime-only test credentials, outbound-test scope and unchanged login/MFA protection checked before activation; never inherit Production credentials blindly. No live/public card/registration endpoint was enabled by these modules.
https://vercel.com/docs/limits documents50Hobby domains/project and Pro soft100000. Last observed account plan remains a separate commercial-release approval gate; no plan change. Do not assume the current development plan permits commercial Production or1000custom domains. Main/Production/paid changes remain explicitly approved later.
