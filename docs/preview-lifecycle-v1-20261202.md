# Canonical lifecycle V1 — Preview only

Adds one service-role-only invoker RPC, sales_lifecycle_tick_v1, and an internal bounded worker primitive. No scheduler/public mutation route is enabled. Existing SQL007/save/ledger RPCs remain unchanged.

The RPC pins owner, HP, contract, revision and permanent request receipt, locks parent before contract, uses the database clock in Asia/Tokyo, and finalizes cancellation_requested only after the inclusive ended_on day has finished. Existing read-time midnight publication/edit guards remain authoritative when jobs are delayed. No bill, price, evidence, debt or content is deleted. A previous contract's late tick cannot stop a newer current contract's publication. Domain renewal stop is recorded as pending in audit, not falsely treated as an executed registrar API call.

Cancellation reminder is a separate, deduplicated TEST-only pending mail item. It is not cancellation/reservation. It requires the retained requested date to match the seventh calendar month's first day, does not change contract state, and does not send email. Ambiguous outcomes retain request IDs and are not automatically retried. No image deletion or 90-day purge runs.

Local PG17 and worker tests required before Preview apply. Do not run this across existing Muse5 fixtures. No hosted business/test row is mutated by the DDL. Rollback: disable/revert new worker callers while retaining function, contracts, receipts, debt, history and pending mail. Do not delete queued history or revert an ended contract to active automatically.

Still incomplete: authenticated scheduler/least-privilege job identity and due-candidate pagination, actual domain renewal-stop adapter, notifications delivery, recurring monthly invoice/backfill orchestration, retention notices and protected deletion workflow. This internal primitive is not a complete operational job service.
