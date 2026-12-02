ALTER TABLE accounts
  ADD COLUMN alert_group_jid text,
  ADD COLUMN alert_groups jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN alert_groups_version integer,
  ADD COLUMN alert_groups_checked_at timestamptz,
  ADD COLUMN alert_groups_requested_at timestamptz;
