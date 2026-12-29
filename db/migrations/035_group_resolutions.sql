-- Reuse existing expiring excerpts. Store no additional WhatsApp text or member identifiers.
ALTER TABLE whatsapp_group_answers
  ADD COLUMN resolution_platform text CHECK (resolution_platform IN ('wotefy','lubfy')),
  ADD COLUMN resolution_topic text,
  ADD COLUMN resolved_at timestamptz;
CREATE INDEX group_resolutions_recent ON whatsapp_group_answers
  (account_id,group_jid,resolution_platform,resolved_at DESC) WHERE resolved_at IS NOT NULL;
