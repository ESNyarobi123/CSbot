import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { compose, type ComposeInput } from './brain.js';
import { row } from './db.js';
import { conversationalReaction, paidUsageFeedback, smallTalkOnly, systemFrom } from './customer-text.js';
import type { Conversation } from './store.js';

const volatile = /\b(?:bei|gharama|how much|price|cost|stock|ipo|available|availability|invoice|ankara|proforma|malipo|payment|paid|kulipa|kulipia|punguzo|discount|sale|order|oda|plan|package|kifurushi|subscription|subscription fee|warranty|dhamana|tzs|tsh|usd)\b/i;
const personalContext = /\b(?:yangu|vyangu|kwangu|nitumie|hiyo|ile|my|mine|here|that one|password|nenosiri|otp)\b/i;
const technicalDefinition = /\b(?:ni nini|inafanyaje kazi|inafanya kazi vipi|maana ya|what is|what are|how does|difference between|tofauti kati ya)\b/i;

export function reusableKnowledgeQuestion(question: string) {
  return technicalDefinition.test(question) && !volatile.test(question) && !personalContext.test(question) &&
    !/\d|@|https?:\/\//i.test(question) && question.length <= 280;
}

function overviewHash(input: ComposeInput, article: string) {
  return createHash('sha256').update(JSON.stringify(['knowledge-reply-v1', article, input.language,
    input.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), input.facts])).digest('hex');
}

export async function writeKnowledgeReply(
  client: PoolClient, conversationId: string | undefined, article: string, input: ComposeInput,
) {
  if (!conversationId || !reusableKnowledgeQuestion(input.question) || volatile.test(input.facts)) return compose(input);
  const independent = { ...input, context: undefined, goal: undefined };
  const fingerprint = overviewHash(independent, article);
  const previous = await row<{ answer: string }>(client, `SELECT answer FROM knowledge_reply_cache
    WHERE conversation_id=$1 AND fingerprint=$2 AND expires_at > now()`, [conversationId, fingerprint]);
  if (previous) return { answer: previous.answer, cached: true };
  const written = await compose(independent);
  if (written && written.confidence >= 0.7 && !volatile.test(written.answer) &&
    learningExcerpt(written.answer) === written.answer) {
    await client.query(`INSERT INTO knowledge_reply_cache (conversation_id,fingerprint,answer)
      VALUES ($1,$2,$3) ON CONFLICT (conversation_id,fingerprint) DO UPDATE
      SET answer=EXCLUDED.answer,expires_at=EXCLUDED.expires_at WHERE knowledge_reply_cache.expires_at<=now()`,
    [conversationId, fingerprint, written.answer]);
  }
  return written;
}

const misunderstood = /\b(?:(?:mbona (?:hu|hau)jibu|why aren['’]t you answering)(?=[.!? ]*$)|unielewi|hunielewi|haunielewi|huelewi|hujae[lr]ewa(?: swali(?: langu)?)?|hujanielewa|haujanielewa|that(?:['’]s| is) not what i asked|you misunderstood|you (?:don['’]t|do not|didn['’]t|did not) understand|you(?:['’]re| are) not (?:answering|understanding))\b/i;
const correctionOpening = new RegExp(
  `^(?:(?:mbona|wewe|mkuu|kaka|ndugu|swahiba|samahani|no|sorry|bado)[, ]+)*${misunderstood.source}(?:\\s+(?:kabisa|tena|at all))?[\\p{S}\\s,.;:!?–—-]*`,
  'iu',
);

export function learningSignal(text: string): 'correction' | 'suggestion' | undefined {
  if (!/^(?:ikiwa|kama|if|what if)\b/i.test(text.trim()) &&
      (misunderstood.test(text) || /\b(?:sijakuuliza|hicho sijauliza|nilichouliza)\b/i.test(text) ||
        /\b(?:(?:na|nime|nili)kuambia|I (?:said|asked))\b.{0,100}\b(?:(?:lakini|ila|but)\s+)?(?:una(?:nijibu|jibu|sema)|you (?:answered|replied))\b/i.test(text))) return 'correction';
  const usage = paidUsageFeedback(text);
  if (usage === 'proposal') return 'suggestion';
  if (usage === 'issue') return;
  if (/\b(?:pendekezo langu|naomba muongeze|ningependekeza muongeze|mkiweka feature|feature request|i suggest adding|you should add)\b/i.test(text)) return 'suggestion';
  const proposed = /\b(?:ingekuwa (?:vizuri|nzuri)|it would be (?:good|great|helpful|useful)|i wish)\b/i.test(text);
  const capability = /\b(?:sms|text messages?|notifications?|taarifa|arifa|feature|option|chaguo|dashboard|ripoti|reports?|(?:ku|mu)ongez\w*|add(?:ing)?)\b/i.test(text);
  const change = /\b(?:angeweza|tungeweza|mkiweka|mfumo uweze|if (?:we|you|it|the system|customers?|visitors?) could|could (?:get|receive|send|add|show)|ability to)\b/i.test(text);
  if (proposed && capability && change) return 'suggestion';
}

function withoutCorrectionOpening(text: string) {
  return text.trim().replace(correctionOpening, '')
    .replace(/^(?:what i (?:said|meant|asked)|me|mimi)[.!? ]*$/i, '');
}

export function correctionQuestion(text: string, previous: readonly { body: string; direction: string }[]) {
  if (learningSignal(text) !== 'correction' || withoutCorrectionOpening(text)) return;
  return recentCustomerRequest(previous);
}

export function recentCustomerRequest(previous: readonly { body: string; direction: string }[]) {
  return [...previous].reverse().find(line => line.direction === 'inbound' && !smallTalkOnly(line.body) &&
    !conversationalReaction(line.body) && !learningSignal(line.body) &&
    !/^(?:du+h*|m+h*|eh+|ee+h?|aah+|wow|oh)?[\p{S}\s.?!,\uFE0F\u200D]*$/iu.test(line.body.trim()))?.body;
}

export function restatedCustomerRequest(text: string) {
  if (learningSignal(text) !== 'correction') return;
  const remainder = withoutCorrectionOpening(text);
  const restatement = /(?:^|[,.;!?]\s*|\b(?:lakini|but)\s+)(?:nilichouliza(?:\s+ni(?: kuhusu)?)?|nilimaanisha|what i (?:asked|meant) (?:was|is)|i (?:asked|meant)(?: about)?)\s*[:,–—]?\s+([\s\S]+)$/i.exec(remainder)?.[1];
  const request = (restatement ?? (remainder !== text.trim() ? remainder : '')).trim();
  if (!/^(?:(?:basi|tafadhali|please)\s+)*(?:sijakuuliza|hicho sijauliza|don['’]t|do not|not|sitaki|usi(?:ni)?(?:tume|tumie|tengeneze|tengenezee|andae|andikie|fanye|weke|toe))\b/i.test(request) &&
      /\b(?:nauliz\w*|nilikuwa nauliz\w*|nataka|nahitaji|naomba|nipe|nitumie|nitengenezee|(?:e[ -]?)?invo(?:i|pi)ce|pro[ -]?forma|ankara|bei|gharama|mita ngapi|umbali|nifanyeje|namna|jinsi|[uw]api|ngapi|how|what|which|where|can|could|price|cost|distance)\b/i.test(request)) return request;
}

function requestsIdeaReview(text: string) {
  return /\b(?:wazo|pendekezo|idea|suggestion|feature request)\b/i.test(text) &&
    /\b(?:m\w{0,5}fanyie kazi|lifanyiwe kazi|fikisha|peleka|waambie|wasilisha|pass|forward|share|submit|look into|work on|consider)\b/i.test(text);
}

export function referencedSuggestion<T extends { body: string }>(text: string, earlier: readonly T[]) {
  if (!requestsIdeaReview(text)) return;
  for (let index = earlier.length - 1; index >= 0; index--) {
    const message = earlier[index];
    if (learningSignal(message.body) === 'suggestion') return message;
    if (!smallTalkOnly(message.body) && !requestsIdeaReview(message.body)) return;
  }
}

export function learningExcerpt(text: string) {
  return text
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, '[email]')
    .replace(/(?<!\w)\+?\d(?:[ .()-]*\d){7,}\b/g, '[number]')
    .replace(/\b(?:password|nenosiri|pin|otp|token|api[ -]?key)\b\s*[:=]?\s*\S+/gi, '[credential]')
    .replace(/\s+/g, ' ').trim().slice(0, 500);
}

export async function queueKnowledgeReview(client: PoolClient, conversation: Conversation,
  messageId: string, kind: 'suggestion' | 'correction' | 'resolved', sample: string) {
  const filtered = learningExcerpt(sample);
  if (!filtered) return;
  await client.query(`INSERT INTO knowledge_review_items (conversation_id,message_id,kind,system,sample)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [
    conversation.id, messageId, kind,
    systemFrom(sample) || conversation.memory.support?.system || conversation.memory.systemInUse ||
      conversation.memory.lastSupport?.system || conversation.memory.system || 'general', filtered,
  ]);
}

export async function queueTurnFeedback(client: PoolClient, conversation: Conversation,
  messages: { id: string; body: string; kind: string }[], earlier: readonly { id: string; body: string }[] = []) {
  const prior = [...earlier];
  for (const message of messages) {
    if (message.kind !== 'text' && message.kind !== 'audio') continue;
    const kind = learningSignal(message.body);
    if (kind) await queueKnowledgeReview(client, conversation, message.id, kind, message.body);
    else {
      const suggestion = referencedSuggestion(message.body, prior);
      if (suggestion) await queueKnowledgeReview(client, conversation, suggestion.id, 'suggestion', suggestion.body);
      const system = conversation.memory.paidUsageFeedbackPending && paidUsageFeedbackPlatform(message.body);
      const report = system && [...prior].reverse().find(entry => paidUsageFeedback(entry.body) === 'proposal');
      if (system && report) await client.query(`UPDATE knowledge_review_items SET system=$3
        WHERE conversation_id=$1 AND message_id=$2 AND kind='suggestion'
        AND system='general' AND reviewed_at IS NULL`, [conversation.id, report.id, system]);
    }
    prior.push(message);
  }
}

export function paidUsageFeedbackPlatform(text: string) {
  return /^(?:(?:ni|kwa|kwenye|on|it is)\s+)*(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?:\s+(?:mkuu|kaka|boss))?[.!? ]*$/i.test(text.trim())
    ? systemFrom(text) || undefined : undefined;
}

/** A missed answer is a review candidate, never an approved training answer. */
export async function queueUnansweredQuestion(client: PoolClient, conversation: Conversation,
  messages: readonly { id: string; body: string; kind: string }[]) {
  const message = messages.at(-1);
  if (!message || message.kind !== 'text' || learningSignal(message.body) ||
      smallTalkOnly(message.body) || conversationalReaction(message.body)) return;
  const text = message.body.trim();
  if (!/\p{L}{3}/u.test(text) || text.split(/\s+/).length < 2 ||
      /\b(?:password|nenosiri|pin|otp|token|api[ -]?key|credential|passcode|vocha|voucher|withdraw\w*|malipo|payment|muamala)\b|@|https?:\/\/|\d{5}/i.test(text)) return;
  await queueKnowledgeReview(client, conversation, message.id, 'correction',
    'CSbot iliomba ufafanuzi • ' + learningExcerpt(text));
}
