# Product specification

Owner clarification2026-12-02: contract retention is the proportion of HPs active at period start that continued through period end. New acquisitions do not enter that period-start cohort. See DECISIONS.md; implementation status is separate.

Canonical full requirements: [final design](docs/SAKUPAGE_final_design.md), sections01–06, copied byte-for-byte from owner-provided file on2026-12-01. Latest explicit user decisions in DECISIONS.md override historical drafts. The final-design checklist is a release gate, not an implementation status report.

Scope: restaurant self-service HP SaaS, oneHP/contract/invoice, multipleHPs/account; monthly2980JPY net/3278gross, first month full, no initial fee; minimum six calendar months. Stripe Payments only, R2 static pre-generated WebP, Registrar.com, Resend. No always-on AI, no unapproved expenses. No customer template switch or arbitrary HTML/CSS.

Requirement map:
-02: all five templates; required/optional sections; chef/menu categories/photos/recommendations/prices/news/footer; 20MB input,500images/1GB; 2560/1280/400WebP.
-03: independent30day signup, email verification/individual consents/card setup, immutable evidence/PDF; monthly20/25/following5; formal arrears only final definitive failure; owner refunds+paired credit; owner stop/force after7/14day notice; month-end cancellation00:00JST;90day content retention; domains, support, notifications, costs.
-04: normalized sales-v2 canonical ledger; API+DB authorization, operator TOTP/important-operation reauthentication; backups/monitoring/free-tier alerts and non-AI jobs.
-05: fifteen complete release gates, tracked individually in RELEASE_CHECKLIST.md.

Unresolved business decisions must remain explicit: Powered-by destination, retention-rate denominator, formal-publication mandatory field details, demo-deletion proposal scope, legal/tax and MFA recovery policy. Do not fabricate them.
