ALTER TABLE accounts ADD COLUMN help_groups jsonb NOT NULL DEFAULT '{}';

CREATE TABLE whatsapp_group_answers (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  group_jid text NOT NULL,
  inbound_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  kind text CHECK (kind IN ('text','image','audio')),
  PRIMARY KEY (account_id, group_jid, inbound_id)
);
