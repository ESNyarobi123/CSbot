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

export type SalesView = { system?: System; vouchers: boolean; explained?: boolean; askedMenu?: boolean };

export function salesViewTurn(text: string, previous: SalesView | undefined, current: System | undefined, say: Say) {
  const explicit = systemFrom(text) || undefined;
  const sales = /\b(?:sales|mauzo|mapato|revenue|earnings)\b/i.test(text);
  const vouchers = /\b(?:vocha|vouchers?)\b/i.test(text);
  const missing = /\b(?:sio+n[ai]?|haionekani|siioni|sioni|can.t (?:see|find)|missing)\b/i.test(text);
  const menu = /\b(?:kipenge[lr]e|sehemu|menu|tab|section|button|kwenye account|akaunti)\b/i.test(text);
  const view = /\b(?:kuona|naonaje|kuangalia|naangaliaje|naangalia|nitaona|wapi|where|view|check|see|find|show)\b/i.test(text);
  const follow = previous && (explicit && text.trim().split(/\s+/).length <= 3 ||
    /^(?:kwenye |kwa |on |ni )?(?:app|web|browser|simu|vocha|vouchers?|leo|today|bado sioni)[.?! ]*$/i.test(text.trim()));
  if (!follow && !(sales && (missing && menu || vouchers && view))) return;
  if (/\b(?:error|resource was not found|permission|ruhusa|hitilafu|makadirio|projected|estimate|profit|faida|commission|kamisheni|top|bora|tofauti|hayalingani|mismatch)\b/i.test(text)) return;
  const system = explicit || previous?.system || current;
  const pending: SalesView = {system,vouchers:vouchers || !!previous?.vouchers};
  if (!system) return {pending, body:say('Unataka kuangalia mauzo kwenye WoteFy au LubFy?', 'Do you want to check sales in WoteFy or LubFy?')};
  const repeat = previous?.explained && previous.system === system && previous.vouchers === pending.vouchers;
  pending.explained = true;
  if (repeat && !/\b(?:web|browser|app)\b/i.test(text)) {
    if (previous?.askedMenu) return {pending,needsHelp:true,body:say(
      'Samahani kwa kukuzungusha. Nimeomba mhudumu akusaidie kupata ripoti hiyo. Ukipenda, tuma picha ya menyu ukiwa umeficha taarifa binafsi.',
      'Sorry for going in circles. I’ve asked support to help you find the report. You can share a screenshot of the menu with private details hidden.')};
    pending.askedMenu = true;
    return {pending,body:say(
    'Umefikia sehemu gani? Niambie majina ya menyu unazoona sasa ili nikuelekeze hatua inayofuata.',
    'Which menu options can you see now? I can guide you from there.')};
  }
  if (!pending.vouchers) {
    const appMenu = system === 'lubfy' ? 'Mauzo (Sales)' : 'Sales';
    const webMenu = system === 'lubfy' ? 'Analytics' : 'Revenue';
    return {pending,body:say(
      `Kwenye app ya ${systemLabel(system)} tafuta *${appMenu}*. Kwenye browser fungua *${webMenu}*. Ni sehemu gani unayotafuta?`,
      `In the ${systemLabel(system)} app, open *${appMenu}*. On the web, open *${webMenu}*. Which section are you looking for?`)};
  }
  if (system === 'lubfy') {
    const web = say('Kwa vocha pekee, fungua *Analytics* kwenye browser ya LubFy, chagua tarehe kisha soma *Voucher* kwenye mgawanyo wa mapato.',
      'For vouchers alone, open *Analytics* in the LubFy browser dashboard, select your date and read *Voucher* in the revenue breakdown.');
    const app = say('Kwenye app ya LubFy, fungua *Mauzo (Sales) → Leo → Vocha*. Kiasi hicho kinajumuisha pia mauzo ya binding.',
      'In the LubFy app, open *Sales → Today → Vouchers*. That figure includes binding sales.');
    return {pending,body:/\b(?:web|browser)\b/i.test(text) ? web : app+'\n\n'+web};
  }
  const web = say(
    'Kwenye browser ya WoteFy, fungua *Revenue → Voucher & binding cash*. Kwenye orodha, weka tarehe ileile ya kuanza na kumaliza, kisha soma kiasi cha *Voucher*.',
    'On WoteFy web, open *Revenue → Voucher & binding cash*. In list view, set both dates to the same day and read the *Voucher* amount.');
  const app = say('Kwenye app ya WoteFy, fungua *Sales → Today (Leo)*. Soma *Voucher* kwa mapato ya vocha za leo.',
    'In the WoteFy app, open *Sales → Today*. Read *Voucher* for today’s voucher revenue.');
  return {pending,body:/\b(?:web|browser)\b/i.test(text) ? web : /\bapp\b/i.test(text) ? app : app+'\n\n'+web};
}
