# Decisions

2026-12-01 owner adopts docs/SAKUPAGE_final_design.md and approves autonomous source/API/UI/testing/Preview/Stripe-test work; conditional non-destructive Preview schema approval. Production/main/live payments/domain purchase/new costs/destructive data/business changes require approval.

D01 B: one catalog/twoRPC/product-preservation trigger approved for Preview after compatibility,PG17,RLS,capacity/CAS and rollback checks. No bulk image migration/physical delete/paid R2 setting.
D02 Refund: owner-only full/partial, reason required. Normally record equivalent invoice credit so refunded part is not receivable and is not auto-retried. Refund, debt credit and invoice void separate immutable events; original invoices/receipts retained, correction/refund evidence issued; processor fee borne by operator. Tax evidence requirements remain legal/tax gate. Supersedes old 'refund policy undecided' notes.
D03 A already Preview-applied (foundation+hardening), one approved existing synthetic operator owner. Production planned owner account is specified by final design but MUST NOT be registered yet.
D04 Contract end next-month1st00:00JST; formal arrears only final5th definitive failure/blocked inability, processing/unknown excluded; 7/14day both-channel notice; owner manual decisions. Signup30days distinct demo7days.
D05 Product/real R2/real contract/real send remain disabled until their respective real integration/security/legal gates pass; enabling a partial mock is not completion.
D06 Operator TOTP required by final design; important financial/admin operations require fresh reauthentication. No auth bypass for HTTP tests. Existing login capabilities are not proof this new MFA requirement is met.

## 2026-12-01 implementation addendum
B approved and applied to exact Preview after PG17 tests. Additive financeV3 and product-aware contentV3 also applied under comprehensive non-destructive Preview approval. No original RPC/SQL007 replacement. Owner MFA now implemented, enrollment pending. Refund reservation and result handling are not an external Stripe dispatch implementation. Documents remain verification-only until legal/tax setup; original PDF archival still required. Dependency audit after compatible targeted patches is zero across severities, not a claim of complete application security.

2026-12-01 final-design reconciliation: trade name is optional; applicant name mandatory for corporations, optional for sole proprietors. Native application validation now follows final design; old historical stricter forms do not establish new policy. Domain1–3 required at application confirmation,4–5 optional; proposed domain names do not authorize availability/price/purchase. New customers binding may be created only for verified recipient email; an existing unbound customer record is not automatically claimed and requires owner review.

2026-12-01 implementation boundary: new V3 test card bindings are the only implemented source for pm_ charge-ready binding. Legacy V2 setup/card-change used seti_ in method_ref; never dispatch it as a PaymentMethod. New display refuses legacy overwritten/stale binding. Actual dispatch remains disabled until provider verification and durable reservations are integrated. Original V2 RPCs retained; no existing row backfill.

2026-12-02 support decision: use additive canonical sales_support_tickets/messages and existing sales_mail_outbox, not unapplied legacy sales_inquiries/commerce. Current attachment input is rejected until owned-image storage is genuinely integrated; do not accept arbitrary URLs or count queued mail as sent. Keep immutable thread history and ticket revision CAS. Customer account replacement must preserve the existing canonical historical-contract guard (deny rather than weakening it).
