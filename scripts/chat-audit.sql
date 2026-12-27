-- Run with psql -X -v ON_ERROR_STOP=1. No message bodies, JIDs or phone numbers in output.
-- Inbox timestamps reflect ingestion. Group skips cover unhandled conversational turns since migration 034.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'Africa/Dar_es_Salaam';
SET LOCAL statement_timeout = '20s';
SELECT date_trunc('week', now()) AS week_start, now() AS observed_at;
SELECT direction, actor, processing, count(*) AS messages, max(received_at) AS latest
FROM messages WHERE received_at >= date_trunc('week', now())
GROUP BY 1,2,3 ORDER BY 1,2,3;

-- Group consecutive inbound fragments into one turn. Compare the first bot
-- response with the previous turn, never across an intervening admin reply.
WITH events AS (
  SELECT id, conversation_id, received_at, actor, auto_reply, processing,
    lower(trim(regexp_replace(body, '[[:space:]]+', ' ', 'g'))) AS normalized,
    lag(direction) OVER w AS previous_direction, direction
  FROM messages WHERE received_at >= date_trunc('week', now())
  WINDOW w AS (PARTITION BY conversation_id ORDER BY received_at,id)
), segmented AS (
  SELECT *, count(*) FILTER (WHERE direction='inbound' AND previous_direction IS DISTINCT FROM 'inbound')
    OVER (PARTITION BY conversation_id ORDER BY received_at,id) AS turn
  FROM events
), turns AS (
  SELECT conversation_id, turn,
    max(received_at) FILTER (WHERE direction='inbound') AS asked,
    (array_agg(id ORDER BY received_at DESC,id DESC) FILTER (WHERE direction='inbound'))[1] AS request_id,
    string_agg(normalized,' ' ORDER BY received_at,id) FILTER (WHERE direction='inbound') AS request,
    bool_or(auto_reply) FILTER (WHERE direction='inbound') AS eligible,
    bool_or(processing='pending') AS pending,
    bool_or(actor='admin') AS staff,
    (array_agg(id ORDER BY received_at,id) FILTER (WHERE actor='bot'))[1] AS answer_id,
    (array_agg(normalized ORDER BY received_at,id) FILTER (WHERE actor='bot'))[1] AS answer
  FROM segmented WHERE turn>0 GROUP BY 1,2
), compared AS (
  SELECT *,lag(answer) OVER w AS prior_answer,lag(request) OVER w AS prior_request,
    lag(staff) OVER w AS prior_staff, lag(asked) OVER w AS prior_at, lag(answer_id) OVER w AS previous_answer_id
  FROM turns WINDOW w AS (PARTITION BY conversation_id ORDER BY turn)
)
SELECT asked,request_id,previous_answer_id,answer_id,
  CASE WHEN answer IS NULL THEN CASE WHEN pending THEN 'processing' WHEN eligible THEN 'check delivery or suppression' ELSE 'manual or suppressed' END
    WHEN request=prior_request THEN 'same request and reply' ELSE 'changed request, same reply' END AS review_reason
FROM compared WHERE NOT staff AND (
  (answer IS NULL AND asked < now()-interval '5 minutes') OR
  (NOT prior_staff AND asked-prior_at <= interval '30 minutes' AND answer=prior_answer AND length(answer)>=20))
ORDER BY asked DESC;

SELECT coalesce(a.help_groups->>g.group_jid,'unmapped') AS current_platform,
  count(*) AS claimed, count(sent_at) AS sent, count(*) FILTER (WHERE sent_at IS NULL) AS unconfirmed,
  count(*) FILTER (WHERE sent_at IS NOT NULL AND nullif(trim(answer_excerpt),'') IS NULL) AS sent_without_excerpt,
  count(quoted_excerpt) AS with_quote, max(g.created_at) AS latest_claim
FROM whatsapp_group_answers g JOIN accounts a ON a.id=g.account_id
WHERE g.created_at >= date_trunc('week', now()) GROUP BY 1 ORDER BY 1;
-- Exclude redeliveries that subsequently got an answer. A skip can also be ordinary chatter.
SELECT s.platform,s.kind,s.reason,s.addressed_bot,count(*) AS skipped,
  count(s.question_excerpt) AS reviewable, max(s.created_at) AS latest
FROM whatsapp_group_review_skips s
WHERE s.created_at >= date_trunc('week', now()) AND NOT EXISTS (
  SELECT 1 FROM whatsapp_group_answers a WHERE a.account_id=s.account_id
    AND a.group_jid=s.group_jid AND a.inbound_id=s.inbound_id AND a.sent_at IS NOT NULL
)
GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;

-- Submission and delivery are distinct. A missing receipt does not prove failure.
SELECT origin, CASE WHEN jid LIKE '%@g.us' THEN 'group' ELSE 'direct' END AS destination,
  count(*) AS queued, count(sent_at) AS submitted, count(delivered_at) AS delivered,
  count(*) FILTER (WHERE sent_at < now() - interval '5 minutes' AND delivered_at IS NULL) AS missing_receipt
FROM outbound WHERE created_at >= date_trunc('week', now())
GROUP BY 1,2 ORDER BY 1,2;
COMMIT;
