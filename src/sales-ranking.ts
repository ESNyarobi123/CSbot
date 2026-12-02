import { systemFrom, systemLabel } from './customer-text.js';

type System = Exclude<ReturnType<typeof systemFrom>, ''>;
type Group = 'agents' | 'resellers';
type Say = (sw: string, en: string) => string;

export type SalesRanking = { group?: Group; system?: System; period?: string };

const ranking = /\b(?:wauzaji bora|resellers? bora|mawakala bora|wakala bora|(?:top|best)[ -](?:sellers?|agents?|resellers?))\b/i;
const agent = /\b(?:mawakala|wakala|agents?)\b/i;
const reseller = /\b(?:resellers?|wauzaji wa (?:wi[ -]?fi|vocha))\b/i;
const periodLabel = /\b(?:january|february|march|april|may(?!\s+(?:i|we|you|they|he|she|it)\b)|june|july|august|september|october|november|december|januari|februari|machi|aprili|mei|juni|julai|agosti|septemba|oktoba|novemba|desemba)(?:\s+20\d{2})?\b/i;
const scopeReply = /^(?:(?:ni|kwa|kwenye|on|the|i mean)\s+)*(?:mawakala|wakala|agents?|resellers?|wauzaji wa (?:wi[ -]?fi|vocha)|wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?:\s+(?:wa|of|for|on)?\s*(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy|mawakala|agents?|resellers?))?(?:\s+(?:mkuu|kaka|please))?[.!? ]*$/i;

export function salesRankingTurn(text: string, pending: SalesRanking | undefined, currentSystem: System | undefined, say: Say) {
  const fresh = ranking.test(text) && !/\b(?:amazon|ebay|jumia|bidhaa|products?|equipment|vifaa)\b/i.test(text);
  if (!fresh && !(pending && scopeReply.test(text.trim()))) return;
  const previous = fresh ? undefined : pending;
  const group: Group | undefined = agent.test(text) ? 'agents' : reseller.test(text) ? 'resellers' : previous?.group;
  const system = systemFrom(text) || previous?.system || currentSystem;
  const period = periodLabel.exec(text)?.[0] ?? previous?.period;
  const periodSw = period ? ` kwa ${period}` : '';
  const periodEn = period ? ` for ${period}` : '';
  const context = { system, group, period };
  if (!group) return { pending: context, body: say(
    `Unamaanisha orodha ya resellers wanaouza Wi-Fi au ya mawakala${periodSw}?`,
    `Do you mean the ranking of Wi-Fi resellers or of agents${periodEn}?`) };
  if (!system) return { pending: context, body: say('Unataka ripoti ya WoteFy au LubFy?',
    'Do you want the WoteFy or LubFy report?') };

  if (system === 'lubfy' && group === 'resellers') return { body: say(
    'Kwenye LubFy, mwenye ruhusa ya Admin anaweza kufungua *Overview → Top resellers*. Orodha hiyo hupanga resellers kwa thamani ya vifurushi vya Wi-Fi vilivyouzwa kwenye kipindi kilichochaguliwa.' +
      (period ? ` Kwa tarehe kamili za ${period}, muombe admin athibitishe orodha ya kipindi hicho.` : ''),
    'In LubFy, an authorized admin can open *Overview → Top resellers*. It ranks resellers by the value of Wi-Fi packages sold in the selected window.' +
      (period ? ` For the exact dates of ${period}, ask an admin to verify the ranking for that period.` : '')) };
  const section = system === 'wotefy'
    ? group === 'agents' ? 'Agent economics' : 'Top resellers'
    : 'Top agents';
  const admin = system === 'wotefy' ? 'Super Admin' : 'Admin';
  const metric = group === 'agents' && system === 'lubfy' ? say(
    'Ukihitaji mpangilio kwa commission, angalia pia *Top agents by commission*.',
    'For ranking by commission, use *Top agents by commission*.') : '';
  return { body: [say(
    `Kwenye ${systemLabel(system)}, mwenye ruhusa ya ${admin} afungue *Milestone → Custom* na achague tarehe za kipindi${periodSw}. Orodha iko kwenye *${section}*. Takwimu zinaonekana ndani ya dashboard.`,
    `In ${systemLabel(system)}, an authorized ${admin} can open *Milestone → Custom*, select the dates${periodEn}, and view *${section}*. The figures are available in the dashboard.`), metric].filter(Boolean).join(' ') };
}
