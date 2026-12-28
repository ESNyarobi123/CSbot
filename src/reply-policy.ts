import { normalizedSmallTalk, smallTalkOnly } from './customer-text.js';
import { pendingVoice } from './voice.js';
import { emptyWhatsAppRichMessage } from './whatsapp-message.js';

const unrelated = /\b(?:game|gme|mpira|football|birthday|familia|family|chakula|dinner|lunch)\b/i;
const domain = /\b(?:router|hotspot|wi-?fi|portal|wotefy|lubfy|internet|intaneti|switch|access point|omada|mikrotik)\b/i;

export function unrelatedChat(text: string) {
  return unrelated.test(text) && !domain.test(text);
}

const salutation = /^(?:kaka|dada|mkuu|boss|bro|brother|chief|mzee|mambo|habari|vipi|sasa|hello|hi|hey|shikamoo|salama|poa|safi|nzuri|asante|thanks|sawa|ok)(?:[ ,]+(?:yako|yenu|zenu|za|tu|je|sana|basi|aisee|dah|there|kaka|dada|mkuu|boss|bro|ndugu|vipi|mambo|habari|poa|safi|nzuri|salama))*[.!? ]*$/i;

export interface ReplyHistoryLine {
  occurred_at?: Date;
  direction: 'inbound' | 'outbound';
  body: string;
}

export function replyToLocationQuestion(text: string, previous?: ReplyHistoryLine) {
  if (previous?.direction !== 'outbound' ||
      !/^(?:(?:habari|hi|sawa)[,! ]+)?(?:uko wapi|upo wapi|unapatikana wapi|where are you(?: (?:located|based))?|what city are you in)(?:[, ]+(?:mkuu|boss|kaka|dada))?[.!? ]*$/i.test(previous.body.trim())) return;
  const location = /^(?:nipo|niko|ninapatikana|i(?:['’]m| am)(?: (?:based|located))? in)\s+([\p{L}][\p{L}'’-]*(?:[ \t]+[\p{L}][\p{L}'’-]*){0,3}?)(?:[, ]+(?:mkuu|boss|kaka|dada))?[.! ]*$/iu.exec(text.trim())?.[1];
  if (location && !/\b(?:kwenye|kwa|ndani|nje|nina\w*|nataka|nahitaji|lakini|ila|bei|app|dashboard|portal|setup|trouble|but|need|want)\b/i.test(location)) return location;
}

const opening = /^(?:kaka|dada|mkuu|boss|bro|brother|chief|mzee|mambo+|habari|vipi|vpp|niaje|hujambo|sijambo|sasa|hello+|hi+|hey+|yo|sup|shikamoo|salama|asubuhi|mchana|jioni|(?:good )?(?:morning|afternoon|evening))\b/i;
const timeGreeting = /^habari za (?:(?:mu?da|wakati|saa) hu[ou]|(?:hivi )?sasa|leo|asubuhi|mchana|jioni|usiku)(?:[ ,]+(?:mkuu|kaka|dada|ndugu|boss))?[.!? ]*$/i;

export function openingGreeting(text: string) {
  const lines = text.split('\n').map(line => normalizedSmallTalk(line.trim())).filter(Boolean);
  if (!lines.every(line => salutation.test(line) || smallTalkOnly(line) || timeGreeting.test(line))) return;
  return lines.find(line => opening.test(line));
}

export function replyEligible(text: string, photo: boolean) {
  const value = text.trim();
  return photo || (/[\p{L}\p{N}\p{S}]/u.test(value) && !pendingVoice(value) && !emptyWhatsAppRichMessage(value));
}

export function standaloneLinkPrompt(text: string, language?: string) {
  if (!text.trim().split(/\s+/).every(part => /^(?:https?:\/\/|www\.)\S+$/i.test(part))) return;
  return language === 'en'
    ? 'What would you like help with regarding this link? Please leave out passwords and verification codes.'
    : 'Unahitaji msaada gani kuhusu kiungo hiki? Tafadhali usitume nenosiri au namba za uthibitisho.';
}
