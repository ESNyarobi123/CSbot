ALTER TABLE accounts
  ADD COLUMN alert_group_jids text[] NOT NULL DEFAULT '{}';

UPDATE accounts
SET alert_group_jids=ARRAY[alert_group_jid]
WHERE alert_group_jid IS NOT NULL;
