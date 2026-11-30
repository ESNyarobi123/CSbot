import { systemFrom, systemLabel } from './customer-text.js';
import type { ReplyHistoryLine } from './reply-policy.js';
import type { Conversation } from './store.js';

type Memory = Conversation['memory'];
type Say = (sw: string, en: string) => string;
const commission = /\b(?:commissions?|ka?misheni|komisheni)\b/i;
const agentPay = /\b(?:agents?|mawakala|wakala)\b/i;
const amount = /\b(?:kiwango|kiasi|asilimia|shingapi|ngapi|how much|amount|percentage|percent|what rate|commission rate)\b/i;
const amountFollowUp = /^(?:(?:nahitaji|nataka|naomba)\s+ku(?:jua|juwa)\s+)?(?:kiasi(?: cha malipo)?|kiwango(?: cha malipo)?|asilimia|ni kiasi gani|ni shingapi|how much(?: is it)?|what(?: is|'s) the (?:rate|amount))(?:\s+(?:ni|ni kiasi|ni shilingi|ni shingapi|gani|ngapi))?[.!? ]*$/i;
const assent = /^(?:ndio|ndiyo|yes|sawa|okay|ok|endelea|go ahead)(?:\s+(?:tafadhali|please|basi|mkuu|kaka))?[.! ]*$/i;
const decline = /^(?:hapana|sitaki|no|no thanks)(?:\s+(?:mkuu|please|asante))?[.! ]*$/i;
const sendToTeam = /\b(?:fikisha|peleka|wasilisha|pitisha|waulize|waambie|ask|forward|send|pass|escalate)\b.{0,60}\b(?:timu|team)\b/i;
const phoneContact = /^(?:(?:jibu|majibu)\s+)?(?:kwa simu|nipigie(?: simu)?|by phone|call me|a phone call)(?:\s+(?:tafadhali|please|mkuu))?[.! ]*$/i;

export function offeredCommissionCheck(reply: string) {
  return /\?/.test(reply) && commission.test(reply) &&
    /\b(?:timu|team)\b/i.test(reply) && /\b(?:(?:wa|u|tu)?(?:ku)?thibitish\w*|verify|confirm)\b/i.test(reply) &&
    /\b(?:kiwango|kiasi|rate|amount)\b/i.test(reply);
}

export function agentCommissionTurn(text: string, memory: Memory, history: ReplyHistoryLine[], say: Say) {
  const previousReply = [...history].reverse().find(line => line.direction === 'outbound')?.body ?? '';
  const previousRequest = [...history].reverse().find(line => line.direction === 'inbound')?.body ?? '';
  const offered = previousReply ? offeredCommissionCheck(previousReply) : Boolean(memory.commissionCheck);
  const system = systemFrom(text) || (commission.test(previousRequest) && systemFrom(previousRequest)) ||
    memory.commissionCheck?.system || memory.systemInUse || undefined;
  const handoff = (contact?: 'phone') => {
    memory.commissionCheck = { system, requested: true, contact };
    const label = system && systemLabel(system);
    memory.documentSummary = 'Mteja ameomba uthibitisho wa kiwango cha commission cha agent.' +
      (label ? ' Mfumo ' + label + '.' : ' Mfumo bado haujatajwa.') +
      (contact ? ' Mteja anapendelea kupigiwa simu.' : '');
    return {
      body: contact
        ? say('Nimeongeza kwenye ombi kuwa unapendelea kupigiwa simu. Timu itaona hilo inapokagua kiwango cha commission.',
          'I’ve added your preference for a phone call. The team will see it when they check the commission rate.')
        : say('Nimepeleka ombi la kuthibitisha kiwango cha commission kwa timu. Watakujibu hapa wakishakagua.',
        'I’ve asked the team to verify the agent commission rate. They’ll follow up here once they’ve checked.'),
      handoff: true, alertTitle: 'Kiwango cha commission cha agent kinahitaji uthibitisho',
    };
  };
  const askedHowToContact = commission.test(previousReply) && /\?/.test(previousReply) &&
    /\b(?:team|timu)\b/i.test(previousReply) && /\b(?:kwa simu|by phone|a phone call)\b/i.test(previousReply);
  const awaitingTeam = memory.commissionCheck?.requested && (!previousReply ||
    (commission.test(previousReply) && /\b(?:team|timu)\b/i.test(previousReply)));
  if (phoneContact.test(text.trim()) && (askedHowToContact || awaitingTeam)) {
    if (memory.commissionCheck?.contact === 'phone') return {
      body: say('Timu tayari ina ombi la kiwango cha commission na ombi lako la kupigiwa simu.',
        'The team already has your commission request and your preference for a phone call.'),
    };
    return handoff('phone');
  }
  if (awaitingTeam && assent.test(text.trim())) return {
    body: say('Timu tayari ina ombi la kuthibitisha kiwango cha commission.',
      'The team already has your request to verify the commission rate.'),
  };
  if (offered && assent.test(text.trim()) && !memory.commissionCheck?.requested) return handoff();
  if (offered && decline.test(text.trim())) {
    delete memory.commissionCheck;
    return { body: say('Sawa. Ukiwa na swali lingine kuhusu commission, niambie.', 'Okay. Let me know if you have another question about commission.') };
  }
  const direct = commission.test(text) || (agentPay.test(text) && /\b(?:earn|paid|pay|malipo|analipwa)\b/i.test(text));
  const asksAmount = (direct && amount.test(text)) ||
    (amountFollowUp.test(text.trim()) && (commission.test(previousRequest) || offeredCommissionCheck(previousReply)));
  if (asksAmount && sendToTeam.test(text)) return handoff();
  if (!direct && !asksAmount) {
    delete memory.commissionCheck;
    return;
  }
  if (asksAmount) {
    memory.commissionCheck = { system };
    return { body: say('Kiwango halisi kinahitaji kuthibitishwa na timu. Unataka niwaulize kiwango cha commission kinachotumika?',
      'The team can confirm the current agent commission rate. Would you like me to ask them to verify it?') };
  }
  delete memory.commissionCheck;
  if (/\b(?:withdraw\w*|kutoa fedha|kutoa pesa|itoe|nitatoaje|natoaje)\b/i.test(text)) {
    return { body: say('Kwenye wallet ya agent, angalia kama commission imefika hali ya Available. Ikiwa inapatikana, omba kutoa fedha kupitia wallet. Timu bado itakagua na kuidhinisha ombi.',
      'In your agent wallet, check whether the commission is Available. If it is, request a withdrawal from the wallet. The team then reviews the request for approval.') };
  }
  return { body: say(
    'Commission ya agent huonekana kwenye wallet. Ikiwa inasubiri au bado inachakatwa, subiri iwe Available. Kisha unaweza kuomba kutoa fedha, na timu itaidhinisha ombi. Unataka kujua kiwango cha commission au namna ya kutoa fedha?',
    'Agent commission appears in the agent wallet. Once it shows as Available, you can request a withdrawal for approval. Are you asking about the commission rate or how to withdraw?') };
}
