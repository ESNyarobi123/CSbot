-- Keep review data separate from outbound claims. A skipped event must never block a later reply.
CREATE TABLE whatsapp_group_review_skips (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  group_jid text NOT NULL,
  inbound_id text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('wotefy','lubfy')),
  kind text NOT NULL CHECK (kind IN ('text','image','audio')),
  reason text NOT NULL,
  addressed_bot boolean NOT NULL,
  question_excerpt text,
  quoted_excerpt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, group_jid, inbound_id)
);
CREATE INDEX whatsapp_group_review_skips_created ON whatsapp_group_review_skips(created_at);
