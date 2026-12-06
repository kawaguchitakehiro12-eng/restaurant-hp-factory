CREATE TABLE stripe_sandbox_inbox (
  event_id TEXT NOT NULL PRIMARY KEY,
  event_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
