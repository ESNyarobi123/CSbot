import { guestAuthorizationWithoutDebit, supportQuestion, symptomOf, systemFrom, systemLabel } from './customer-text.js';
import { supportSystemAnswer } from './support.js';
import { money } from './pos.js';
import type { Conversation } from './store.js';

type Say = (sw: string, en: string) => string;

export type BalanceComparison = { previous: number; current: number; currency?: string };

const withdrawal = /\b(?:withdraw(?:als?|ing)?|cash[ -]?out|payout|ku(?:ji|i|zi)?toa|kuto|nikitoa|ukitoa|wakitoa|nitoaje)\b|\byakutoa\b/i;
const fees = /\b(?:makato|ada|fee[s]?|charges?|gharama)\b/i;
const payment = /\b(?:payment[s]?|gateway|malipo|[au]nalipia|[au]nalipa)\b/i;
const destination = /\b(?:m[ -]?pesa|wallet|pochi|akaunti|account|till|paybill|bank)\b/i;
const fundsArrival = /\b(?:(?:i|zi|ya)(?:na|ta)(?:i|ib)?ngia|(?:ya|zi)nakuja|inafika|itafika|moja? kwa\s?moja?|direct(?:ly)?|go(?:es)?|arriv\w*|receiv\w*|land\w*|deposit\w*|settle\w*)\b/i;
const reportedIssue = /\b(?:nimekatwa|zimekatwa|wamenikata|imenikata|nimeshatoa|nimetoa|nimerusha|sijapokea|haijafika|haijaingia|haziingii|zimekwama|hawajapokea|pending|charged me|was (?:charged|deducted)|didn.t (?:arrive|receive)|haven.t received|i (?:already )?withdrew)\b/i;
const transaction = /\b(?:m[iu]ahamala|m[iu]amala|pesa|fedha|wallet|malipo|makato|transaction|deduction|transfer|payment|withdrawal|payout|charge)\b/i;
const deniedTransaction = /\b(?:siku(?:fanya|idhinisha|ruhusu)|sija(?:idhinisha|ruhusu)|siku(?:toa|tuma)\s+(?:(?:hiyo|hizi|hizo)\s+)?(?:pesa|fedha)|bila (?:idhini|ruhusa)|sitambui (?:huu |hii |hizi )?(?:m[iu]amala|malipo|makato)|simfahamu aliyepokea|unauthori[sz]ed|unrecogni[sz]ed|fraudulent|(?:didn.t|did not|never) (?:make|authorize|approve|send|initiate|request|recogni[sz]e) (?:this|that|the|any|a) (?:charge|transaction|transfer|withdrawal|payout|payment))\b/i;
const hypotheticalDispute = /^(?:what if|how (?:do i|can i|to) report|if (?:i|we)|(?:je\s+)?niki(?:ona|pata)|(?:je\s+)?kama nikiona|jinsi ya kuripoti)\b/i;

export function reportsUnauthorizedPayment(text: string) {
  return transaction.test(text) && deniedTransaction.test(text) && !hypotheticalDispute.test(text.trim());
}

const pendingFunds = /\b(?:pending|inachakatwa|yanasubiri|inasubiri uthibitisho|still processing)\b/i;
const paymentTypeAnswer = /^(?:(?:ni|ya|ni ya|kuhusu|it.s|it is|a|the)\s+)*(?:kutoa(?: (?:pesa|fedha))?|withdrawal|payout|malipo(?: (?:ya mteja|niliyofanya|niliyopokea))?|payment|transfer)[.! ]*$/i;

export function withdrawalDestinationConcern(text: string) {
  return /\b(?:country code|dialling code|dialing code|msimbo wa nchi|namba ya nchi|wrong (?:phone |recipient )?number|namba (?:isiyo sahihi|iliyokosewa)|wrong recipient)\b/i.test(text);
}

export function pendingWithdrawalTurn(text: string, question?: string, photo = false, completedPreviously = false) {
  text = text.replace(/\s+/g,' ').replace(/\b(zi|i)na\s*chukuwa\b/gi,'$1nachukua')
    .replace(/\bnimewithdr[oa]w\b/gi,'nimefanya withdrawal')
    .replace(/\bnk?metoa\b/gi, 'nimetoa').replace(/\b(?:ha|a)?ija(fika|ingia)\b/gi, 'haija$1');
  if (/\b(?:sms|otp|ujumbe)\s+(?:bado\s+)?haija(?:ingia|fika)\b|\bhaija(?:ingia|fika)\s+(?:sms|otp|ujumbe)\b/i.test(text)) return;
  if (/\b(?:nimetoa|nilitoa|nimeshatoa|tumetoa)\s+(?:pesa|fedha|salio|h?ela)\b/i.test(text) &&
      !/\b(?:sms|otp|ujumbe|mteja|mtu)\b/i.test(text)) {
    text = text.replace(/\b(?:ha|hazi)ja(fika|ingia)\b/gi, 'haija$1');
  }
  const ongoing = question === 'pending_withdrawal_details';
  // Keep payout reports independent of word order and informal spelling.
  const payoutMention = /\b(?:pesa|fedha|salio|h?e[lr]a)\s+(?:(?:zangu|yangu|hizo|hiyo)\s+)?(?:ni|tu)(?:me(?:sha)?|li)(?:[yz]o|o)?\s*(?:zi|i)?toa\b|\bniliy?o\s*tolea\s+(?:pesa|fedha|h?e[lr]a)\b/i.test(text) &&
    !/\b(?:sms|otp|vocha|voucher|checkout|kifurushi)\b/i.test(text);
  const recipientMissing = /\b(?:hazifiki|haifiki|hazijafika|haijafika|hazijaingia|haijaingia)\s+(?:kwa|kwenye)\s+(?:mhusika|muhusika|mpokeaji|namba|simu|laini)\b/i.test(text) &&
    /\b(?:pesa|fedha|h?e[lr]a)\b/i.test(text) && !/\b(?:sms|otp|vocha|voucher|checkout)\b/i.test(text);
  if (/\bkutoa\s+(?:(?:hiyo|hizo|ile|zile) )?(?:pesa|fedha|h?ela)\b/i.test(text) &&
      /\b(?:imekaa|zimekaa|imekwama|zimekwama|imechelewa|zimechelewa)\b/i.test(text) &&
      /\b(?:m[u]?da mrefu|siku|tangu|bado)\b/i.test(text)) return 'report';
  if (withdrawalDestinationConcern(text) && /\b(?:withdrawal|withdraw|nimetoa|nilitoa)\b/i.test(text)) return 'report';
  const missingCredit = /\bsijaona\s+(?:(?:pesa|fedha|h?era|h?ela)\b|(?:m[u]?amala|muhama)\s+wa\s+pesa\b)/i.test(text);
  const missingPayout = recipientMissing || /\b(?:sijapata (?:pesa|fedha|h?ela)|sijaipata|haifiki kwenye (?:cm|simu|laini))\b/i.test(text);
  const late = missingPayout || /\b(?:inakawia|(?:i|zi|ya)nachelew[a-z]*|inakaa (?:muda|mda)|(?:i|zi)nachukua (?:muda|mda)|haijatoka|haijafika|haijaingia|h?azijaingia|sijapokea|hajapokea|delay\w*|tak(?:es?|ing) too long|hasn.t arrived|not received)\b/i.test(text) || missingCredit;
  const correctsPayment = /\b(?:si(?:o|yo) (?:kulipa|kulipia|malipo)|not (?:a |the )?(?:wi-?fi )?payment|not paying)\b/i;
  const reportedWithdrawal = payoutMention || /\b(?:ni|tu|a|wa)(?:me(?:sha)?|li|sha)\s*(?:toa\s+(?:pesa|fedha|salio|h?e[lr]a)|(?:fanya\s+)?withdraw(?:al)?|fanya\s+payout|omba\s+kutoa)\b|\bnm(?:e)?toa\s+(?:pesa|fedha|salio|h?e[lr]a)\b|\b(?:nime|nili)ja[rl]ib(?:u)?\s+kutoa\s+(?:pesa|fedha|salio|h?e[lr]a)\b|\b(?:nilo|niliyo)\s+withdraw\b|\b(?:i|we) (?:(?:already )?withdrew|have (?:already )?withdrawn) (?:money|funds)\b|\b(?:i|we) (?:(?:have|already) )?(?:requested|submitted) (?:a |the |my |our )?(?:withdrawal|payout)\b/i.test(text);
  const notReceived = /\b(?:sijapokea|hajapokea|haija(?:fika|ingia|toka)|(?:haven.t|hasn.t|have not|has not|didn.t|did not) received?|(?:not|never) received|nothing (?:arrived|has arrived))\b/i;
  if ((ongoing || reportedWithdrawal || withdrawal.test(text)) && (notReceived.test(text) || missingCredit || missingPayout) &&
      (completedPreviously && ongoing || /\b(?:completed?|successful|imekamilika|yamekamilika)\b/i.test(text)) &&
      !/\b(?:not completed?|haijakamilika|bado pending|still pending)\b/i.test(text)) return 'completed_missing';
  const timing = /\b(?:naweza kupata|nitapata|nitapokea|inafika lini|itafika|itatoka|itatimia|lini|when (?:will|can|should)|how long|will (?:it|the (?:withdrawal|payout)) (?:arrive|reach|come through)|(?:can|will) i (?:get|receive))\b/i;
  if (withdrawal.test(text) && pendingFunds.test(text) && /\bhow long\b/i.test(text)) return 'timing';
  if ((reportedWithdrawal || ongoing) && timing.test(text) && !correctsPayment.test(text)) return 'timing';
  if (reportedWithdrawal && /\b(?:nahitaji|nataka)\b.{0,45}\b(?:pesa|fedha|ela)\b.{0,45}\b(?:iingie|ziingie|ifike|zifikie)\b/i.test(text)) return 'urgent';
  if ((reportedWithdrawal || withdrawal.test(text) || ongoing) && (late || pendingFunds.test(text)) &&
      /\b(?:kwa\s*nini|kwann?|mbona|why|what causes?)\b/i.test(text) &&
      !/\b(?:vocha|vouchers?|checkout)\b/i.test(text)) return 'delay_question';
  if (reportedWithdrawal && (late || pendingFunds.test(text))) return 'report';
  if (withdrawal.test(text) && (late || correctsPayment.test(text) || (ongoing && pendingFunds.test(text)))) return 'report';
  if (/\b(?:kutoa (?:pesa|h?ela|salio|fedha)|withdraw(?:al|ing)?|payout)\b/i.test(text) &&
      /\b(?:ina(?:goma|kataa)|imekataa|nashindwa|failed|rejected|declined|keeps failing)\b/i.test(text) &&
      !/\b(?:sms|otp|pin|vocha|voucher|checkout|already paid|nimelipa)\b/i.test(text)) return 'attempt_failed';
  if (!ongoing) return;
  if (recipientMissing) return 'report';
  const followUp = text.trim().replace(/\s+/g, ' ');
  if (/^(?:(?:ko|kwahiyo|kwa hiyo)\s+)?nifafanue\s+(?:(?:ki)?vipi?|namna gani)\b/i.test(followUp) &&
      !/\b(?:bei|invoice|vocha|installation|router|picha|kifaa)\b/i.test(followUp)) return 'report';
  if (/^(?:(?:shida|tatizo|sababu)\s+(?:ni\s+)?(?:nini|nin|nn|gani|ipi)|what(?:'s| is) (?:the )?(?:problem|issue|reason))(?:\s+(?:hapo|mkuu|kaka))?[.!? ]*$/i.test(followUp)) return 'delay_question';
  if (/^(?:(?:ndi(?:y)?o|yes|sawa|yes indeed)[,. ]+)?(?:(?:pesa|hela|fedha|salio) (?:ili|ime|zime|li|lime)katwa|nimekatwa|(?:the )?(?:money|funds|balance) (?:was|were|has been) deducted)(?:\s+(?:tayari|kwenye wallet|already|from my wallet))?[.! ]*$/i.test(followUp)) return 'debit_confirmed';
  if (/^(?:hakuna sms(?: yeyote| yoyote)?|sijapata (?:sms|ujumbe)(?: wowote)?|no sms(?: at all)?|i (?:didn.t|haven.t) (?:get|receive) (?:an? )?sms)[.! ]*$/i.test(followUp)) return 'no_receipt';
  if (/^(?:(?:na)?tak[ai]?\s+(?:itoke|ifike|zi(?:toke|fike))\s+(?:halk|haraka|sasa|mapema|leo)|(?:i need|i want) (?:it|the funds|the money) (?:now|today|urgently|as soon as possible))[.! ]*$/i.test(text.trim())) return 'urgent';
  const status = /^(?:(?:ujumbe (?:upo|ni)|naona|inaonyesha|imeonyesha|inaandika|imeandika|ipo|iko|bado|imekaa|it says|it shows|it is|i see|still)\s+)*(pending|completed|imekamilika)(?:\s+(?:(?:ni )?mu?da mrefu(?: sasa)?|(?:for )?a long time|naona|mkuu|kaka|boss))?[.! ]*$/i.exec(text.trim())?.[1].toLowerCase();
  if (status) return status === 'pending' ? 'pending_status' : 'completed_status';
  if (supportSystemAnswer(text)) return 'report';
  if (photo && (/^\s*(?:\[WhatsApp (?:image|album)\]\s*)+$/i.test(text) ||
    (pendingFunds.test(text) && !/\b(?:vocha|voucher|wifi|wi-fi|payment|malipo|checkout)\b/i.test(text)))) return 'screenshot';
}

export function openWithdrawalCase(memory: Conversation['memory']) {
  return memory.handoffPending && memory.supportUpdate?.status !== 'resolved' && memory.lastSupport?.paymentKind === 'withdrawal'
    ? memory.lastSupport : undefined;
}

export function withdrawalFundsArrived(text: string) {
  const plain = text.trim().replace(/[\s.!,\p{S}\uFE0F]+$/u, '');
  return /^(?:(?:ndio|ndiyo|yes|sasa|asante|thanks|pesa|fedha|hela|ela)[ ,.]+)*(?:zimeingia|zimefika|imeingia|imefika|nimezipokea|nimepokea(?: (?:pesa|fedha))?|(?:the )?(?:funds|money) (?:have )?arrived|i (?:have )?received (?:it|the funds|the money))(?:\s+(?:sasa|tayari|kwenye (?:simu|laini)|mkuu|asante|now|thanks))?[.! ]*$/i.test(plain);
}

export function withdrawalTrackingHelp(system: ReturnType<typeof systemFrom>, say: Say, kind: 'timing' | 'delay_question' | 'completed_missing' | 'completed_status' | 'urgent', alreadyPending = false) {
  const section = system === 'wotefy' ? '*Withdrawals*' : system === 'lubfy' ? say('historia ya kutoa pesa kwenye *Wallet*',
    'withdrawal history under *Wallet*') : say('historia ya kutoa pesa kwenye akaunti yako', 'your account’s withdrawal history');
  if (kind === 'completed_missing') return say(
    'Kwa kuwa ombi linaonyesha *Completed* lakini fedha hazijafika, niandikie tarehe na kiasi kama vinavyoonekana kwenye ombi. Hivyo vitasaidia timu kufuatilia muamala. Ficha PIN na OTP.',
    'Since the withdrawal shows *Completed* but the funds haven’t arrived, send the date and amount shown on the request. The team can use those details to trace it. Keep your PIN and one-time codes private.');
  if (kind === 'completed_status') return say(
    'Umeona *Completed* kwenye ombi. Je, fedha zinaonekana kwenye akaunti au huduma ya simu ulikochagua kuzipokea?',
    'You’re seeing *Completed* on the request. Are the funds visible in the account or mobile money service you selected?');
  if (kind === 'timing' && alreadyPending) return say(
    'Sina muda uliothibitishwa wa kukamilika kwa ombi la *Pending*. Tuma tarehe na kiasi cha ombi ili timu ifuatilie.',
    'I can’t confirm when the *Pending* withdrawal will finish. Send the request date and amount so the team can trace it.');
  if (kind === 'delay_question' && alreadyPending) return say(
    `Ombi bado linaonyesha *Pending*. Hali hiyo pekee haituelezi chanzo cha kuchelewa. Tuma tarehe na kiasi kama vinavyoonekana kwenye ${section}, ili timu ikague ombi husika.`,
    `You’re seeing *Pending*. That status alone doesn’t tell us why it’s delayed. Send the date and amount shown in ${section} so the team can check the request.`);
  if (kind === 'delay_question') return say(
    `Ombi la kutoa pesa linaweza kusubiri ukaguzi kwenye mfumo au uthibitisho wa muamala kutoka kwa mtoa huduma wa malipo. Sababu ya ombi lako inahitaji kuangaliwa. Fungua ${section}. Ombi linaonyesha *Pending*, *Completed* au hali gani?`,
    `A withdrawal can wait for review in the system or for confirmation from the payment provider. The request status is the starting point for checking yours. Open ${section}. Does it show *Pending*, *Completed*, or something else?`);
  if (kind === 'urgent') return say(
    `Naelewa unahitaji fedha hizo haraka. Ili timu ifuatilie ombi, tuma tarehe na kiasi kama vinavyoonekana kwenye ${section}. Hali ikibadilika, niambie pia.`,
    `I understand you need the funds urgently. Send the date and amount from ${section} so the team can trace the request. If the status changes, let me know.`);
  return say(
    `Sina muda uliothibitishwa wa fedha hizo kufika. Fungua ${section} na uchague ombi hilo. Linaonyesha *Pending*, *Completed* au hali nyingine?`,
    `I can’t confirm when those funds will arrive. Open ${section} and select the request. Does it show *Pending*, *Completed*, or another status?`);
}

export function pendingStatusScreen(text: string, memory: Conversation['memory']) {
  const checkingPortal = memory.support?.waitingFor === 'check' && symptomOf(memory.support.problem ?? '') === 'redirect';
  if (!checkingPortal) return;
  const reply = text.trim().replace(/[.!?]+$/, '').trim();
  if (/^(?:(?:bado|still)\s+)?(?:(?:naona|inaonyesha|inaandika|inaonekana|i (?:see|have)|it (?:says|shows)(?: as)?)\s+)?pending(?:[,. ]+(?:naona|mkuu|kaka|boss))?$/i.test(reply)) {
    if (memory.dashboardQuestion === 'pending_payment_details') return 'payment';
    if (memory.dashboardQuestion === 'pending_withdrawal_details' || memory.dashboardQuestion === 'pending_payment_type') return;
    return 'clarify';
  }
  if (memory.dashboardQuestion !== 'pending_status_screen') return;
  if (/^(?:(?:ni|kwenye|kwa|ya|in|on|the)\s+)*(?:muamala(?: wa malipo)?|malipo(?: ya mteja)?|payment(?: transaction| history)?|transaction|checkout)(?:\s+(?:mkuu|kaka|boss))?$/i.test(reply)) return 'payment';
  if (/^(?:(?:ni|kwenye|kwa|in|on|the)\s+)*(?:portal|ukurasa wa (?:vocha|kuingia)|kabla ya (?:kulipa|malipo)|before (?:paying|payment)|(?:wi-?fi )?(?:sign[ -]?in|voucher) (?:page|screen))(?:\s+(?:mkuu|kaka|boss))?$/i.test(reply)) return 'portal';
}

const confirmsSubscriptionPayment = /\b(?:nime(?:sha)?|nili)\s*lip(?:a|ia)\b/i;

function asksIfPaymentCompleted(text: string) {
  return confirmsSubscriptionPayment.test(text) && /\bmalipo\b/i.test(text) &&
    /\b(?:nataka (?:nifaham[uie]|nijue)|je|nawezaje|naangaliaje)\b.{0,80}\b(?:yamekamilika|yamefanikiwa|yameingia)\b/i.test(text);
}

function missingPaymentConfirmation(text: string) {
  return confirmsSubscriptionPayment.test(text) &&
    /\b(?:siku|sija)(?:pokea|pata)\s+(?:ujumbe|sms)\b/i.test(text) &&
    /\b(?:kuthibitisha|wa malipo|confirmation)\b/i.test(text);
}

export function asksAboutPendingFunds(text: string, choosingType = false) {
  if (choosingType && paymentTypeAnswer.test(text.trim())) return true;
  if (asksIfPaymentCompleted(text) || missingPaymentConfirmation(text)) return true;
  const symptom = symptomOf(text);
  return pendingFunds.test(text) && !symptom &&
    (transaction.test(text) || confirmsSubscriptionPayment.test(text) || /\b(?:hela|ela|money|funds)\b/i.test(text));
}

export function reportsPendingWithdrawal(text: string) {
  return (withdrawal.test(text) && asksAboutPendingFunds(text) || pendingFunds.test(text) && pendingWithdrawalTurn(text) === 'report') &&
    !/\b(?:what if|kama niki|ikipata|haiko pending|not pending|no longer pending)\b/i.test(text);
}

export function pendingFundsHelp(text: string, system: ReturnType<typeof systemFrom>, say: Say) {
  if (asksIfPaymentCompleted(text) || missingPaymentConfirmation(text)) return { withdrawal: false, body: say(
    'Fungua historia ya malipo kwenye akaunti yako na uchague muamala huo. Niambie hali inayoonekana pamoja na tarehe na kiasi ili timu iweze kuufuatilia. Kama pesa imekatwa, subiri muamala uhakikiwe kabla ya kulipa tena.',
    'Open your payment history and select the transaction. Share the status shown, date and amount so the team can trace it. If you were charged, wait for verification before paying again.') };
  const payout = withdrawal.test(text);
  const payment = confirmsSubscriptionPayment.test(text) || /\b(?:malipo|payments?|muamala wa kulipa|transfer|nililipa|nimelipa|niliyolipa|paid)\b/i.test(text);
  if (!payout && !payment) return { needsType: true, body: say(
    '*Pending* inaonyesha muamala bado haujakamilika au haujathibitishwa. Unamaanisha pesa uliyoomba kutoa, au malipo uliyotuma au uliyotarajia kupokea?',
    '*Pending* means the transaction hasn’t completed or been confirmed yet. Is this a withdrawal, or a payment you sent or expected to receive?') };
  const place = payout ? (system === 'wotefy' ? '*Withdrawals*' : system === 'lubfy' ? say('historia ya kutoa pesa kwenye *Wallet*', 'withdrawal history under *Wallet*') :
    say('historia ya kutoa pesa kwenye akaunti yako', 'your account’s withdrawal history')) : say('historia ya malipo kwenye akaunti yako', 'your account’s payment history');
  return { withdrawal: payout, body: say(
    `Fungua ${place} na uchague muamala huo. Hapo utaona hali iliyorekodiwa. Ikiendelea kuonyesha *Pending*, tuma “Tarehe” na “Kiasi” kama vinavyoonekana kwenye muamala ili timu iufuatilie. Kama pesa tayari imekatwa, subiri uthibitisho kabla ya kujaribu tena.`,
    `Open ${place} and select that transaction to see its recorded status. If it still shows *Pending*, send the “Date” and “Amount” shown so the team can trace it. If you were already charged, wait for confirmation before trying again.`) };
}

export function paymentDisputeDetails(text: string) {
  const date = /\b(?:tarehe|date)\s*(?:ni\s+|is\s+)?[:=]?\s*((?:\d{1,2}[ ./-](?:\d{1,2}|[a-z]{3,9})[ ./-]\d{2,4}|\d{4}-\d{2}-\d{2})(?:[ \t]+(?:[01]?\d|2[0-3]):[0-5]\d)?)\b/i.exec(text)?.[1];
  const amount = /(?:\b(?:kiasi|amount)\s*(?:(?:cha|of)\s+)?[:=]?\s*|^\s*)((?:TZS|TSH|USD|KES|UGX|€|\$)\.?\s*\d[\d,. ]{0,17})\b/im.exec(text)?.[1]?.trim();
  const status = /^(?:hali|status)\s*:\s*(pending|completed|successful|failed|processed|canceled|cancelled|inachakatwa|imekamilika)\b/im.exec(text)?.[1];
  return [
    date && 'Tarehe ' + date,
    amount && 'Kiasi ' + amount,
    status && 'Hali ' + status,
  ].filter(Boolean).join(' · ');
}

// Keep the reported start and end separate. Do not infer a year, currency or approval.
function reportedWithdrawalPeriod(text: string) {
  const period = /^(?:since|from) ([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))? (?:up to(?: (?:to ?)?day)?|until|through|to) ([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?[., ]+amount(?: is)?[:= ]+((?:(?:TZS|TSH|KES|UGX|USD) ?)?(?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,2})?)[.]?$/i.exec(text.trim().replace(/\s+/g,' '));
  if (!period) return;
  const months = 'january february march april may june july august september october november december'.split(' ');
  function date(month: string, day: string, year?: string) {
    const index = months.findIndex(m => m === month.toLowerCase() || m.slice(0,3) === month.toLowerCase());
    if (index < 0 || Number(day) < 1 || Number(day) > new Date(Date.UTC(Number(year ?? 2000),index+1,0)).getUTCDate()) return;
    return [month,day,year].filter(Boolean).join(' ');
  }
  const start = date(period[1],period[2],period[3]);
  const end = date(period[4],period[5],period[6]);
  if (start && end && /[1-9]/.test(period[7])) return `Tarehe iliyoripotiwa ${start} – ${end} · Kiasi ${period[7]}`;
}

export function asksManualApproval(text: string) {
  return /\b(?:man+ual(?:ly)?|kwa mkono|na mtu|na admin|mwenyewe)\b/i.test(text) &&
    /\b(?:confirm\w*|approv\w*|authori[sz]\w*|\w*thibitish\w*|\w*idhinish\w*)\b/i.test(text) &&
    !/\b(?:invoice|voucher|vocha|guest|customer|mteja|subscription|order|refund)\b/i.test(text);
}

// Resellers often paste labeled fields on separate lines, in either order.
// Accept an explicitly labeled amount without inferring its currency.
function withdrawalFields(text: string) {
  const lines = text.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 3) return;
  let date: string | undefined, amount: string | undefined, pending = false;
  for (const line of lines) {
    const d = /^(?:date|tarehe)\s*[:=-]?\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/i.exec(line);
    if (d && !date) {
      const [day,month,year] = d.slice(1).map(Number);
      const check = new Date(Date.UTC(year,month-1,day));
      if (check.getUTCFullYear()!==year || check.getUTCMonth()!==month-1 || check.getUTCDate()!==day) return;
      date = d.slice(1).join('/');
      continue;
    }
    const a = /^(?:amount(?: withdrawn)?|withdrawal amount|kiasi(?: nilichotoa)?)\s*(?:[:=]|-\s+)?\s*((?:TZS|TSH|KES|UGX|USD)?\s*(?:\d{1,3}(?:,\d{3}){1,2}|\d{1,9})(?:\.\d{1,2})?)$/i.exec(line);
    if (a && !amount && /[1-9]/.test(a[1])) { amount = a[1].trim(); continue; }
    if (!pending && /^(?:(?:but )?it(?: is|'s) |status\s*:?\s*|hali\s*:?\s*|bado )?(?:still )?pending[.!]?$/i.test(line)) {
      pending=true;
      continue;
    }
    return;
  }
  if (date && amount) return 'Tarehe '+date+' · Kiasi '+amount+(pending?' · Hali Pending':'');
}

export function paymentDetailsForReview(text: string, question?: string) {
  if (question === 'pending_balance_overview') {
    const actual = /\b(?:salio (?:linaloonekana|la sasa)|(?:shown|current) balance)\s*[:=]?\s*((?:TZS|TSH)\s*\d[\d,.]*\b|\d[\d,.]*\s*(?:TZS|TSH)\b)/i.exec(text)?.[1];
    const expected = /\b(?:nilitarajia|salio (?:nililotarajia|linalotarajiwa)|expected(?: balance)?)\s*[:=]?\s*((?:TZS|TSH)\s*\d[\d,.]*\b|\d[\d,.]*\s*(?:TZS|TSH)\b)/i.exec(text)?.[1];
    if (actual && expected) return `Salio linaloonekana ${actual} · Salio lililotarajiwa ${expected}`;
    return;
  }
  if (question !== 'pending_withdrawal_details' && question !== 'pending_payment_details' && question !== 'pending_balance_details') return;
  const details = paymentDisputeDetails(text);
  if (/\bTarehe\b.*\bKiasi\b/.test(details)) return details;
  if (question === 'pending_withdrawal_details') {
    const fields = withdrawalFields(text);
    if (fields) return fields;
    const period = reportedWithdrawalPeriod(text);
    if (period) return period;
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const amount = /^(?:TZS|TSH|USD|KES|UGX)\s+\d+(?:,\d{3})*(?:\.\d{1,2})?$/i;
    const date = /^(\d{4}-\d{2}-\d{2})[ T]\d{2}:\d{2}$/;
    const dates = lines.flatMap(line => date.exec(line)?.[1] ?? []);
    if (amount.test(lines[0] ?? '') && lines.filter(line => amount.test(line)).length === 1 &&
        lines.some(line => /^fee\b.*\breserved\b/i.test(line)) &&
        lines.filter(line => /^pending review$/i.test(line)).length === 1 && dates.length === 1) {
      const timestamp = Date.parse(dates[0]);
      if (Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === dates[0]) {
        return `Tarehe ${dates[0]} · Kiasi ${lines[0]} · Hali Pending review`;
      }
    }
  }
  const shortReply = /^\s*(?:(?:tarehe|date)\s*:?\s+)?(\d{4}-\d{2}-\d{2}|\d{1,2}[ ./-](?:\d{1,2}|[a-z]{3,9})[ ./-]\d{2,4})[, ]+(?:(?:kiasi|amount)\s*:?\s+)?((?:TZS|TSH|USD|KES|UGX)\s*\d[\d,.]*|\d[\d,.]*\s*(?:TZS|TSH|USD|KES|UGX))\s*[.!]?\s*$/i.exec(text);
  if (shortReply) return `Tarehe ${shortReply[1]} · Kiasi ${shortReply[2].replace(/[.!]+$/, '')}`;
}

export function reportedBalanceComparison(text: string, balanceContext = false): BalanceComparison | undefined {
  const account = /\b(?:salio|wal{1,2}et|pochi|akaun?t[i]?|account|balance)\b/i.test(text);
  const denied = /\b(?:sijatoa|sijazitoa|bila kutoa|didn.t withdraw|haven.t withdrawn)\b/i.test(text);
  if ((!account && !balanceContext && !denied) ||
      /\b(?:bei|price|invoice|quotation|bajeti|budget|m[ -]?pesa|airtel money|tigo pesa|mixx by yas|bank|benki|wateja|vifaa|vocha|vouchers?|data|gb|mb|mbps|stock|kama niki|what if)\b/i.test(text)) return;
  const before = /\b(?:jana|awali|mwanzo|yesterday|previously|previous balance|before|(?:ni|i|li|ku)likuwa\s*na|i had)\b/i.exec(text);
  if (!before || before.index > 150) return;
  const start = before.index + before[0].length;
  const rest = text.slice(start);
  // A time phrase can describe the first amount ("asubuhi ya leo").
  // Only split after the first number and prefer the explicit resulting balance.
  const after = [...rest.matchAll(/\b(?:leo|sasa|today|now|current balance|imebaki|limebaki|zimebaki|imepungua hadi|down to)\b/gi)]
    .find(match=>/\d/.test(rest.slice(0,match.index)));
  if (!after || after.index > 220) return;
  const readAmount = (part: string) => {
    const clean = part.split(/\b(?:otp|pin|nenosiri|password|verification code)\b/i, 1)[0];
    const matches = [...clean.matchAll(/\b(?:(TZS|TSH|KES|UGX|USD|shilingi|sh)\s*)?(\d{1,3}(?:(?:,\d{3})+|(?:[ \u00a0]\d{3})+)(?:\.\d{1,2})?|\d{1,10}(?:\.\d{1,2})?)(?:\s*(TZS|TSH|KES|UGX|USD|shilingi|sh))?\b/gi)];
    if (matches.length !== 1 || /[-−]\s*\d/.test(clean)) return;
    const [, prefix, digits, suffix] = matches[0];
    const value = Number(digits.replace(/[,\s]/g, ''));
    const currency = (prefix ?? suffix)?.toUpperCase().replace(/^(?:TSH|SHILINGI|SH)$/, 'TZS');
    if (Number.isSafeInteger(Math.round(value * 100))) return { value, currency };
  };
  const earlier = readAmount(text.slice(start, start + after.index));
  const later = readAmount(text.slice(start + after.index + after[0].length));
  if (!earlier || !later || earlier.value === later.value ||
      earlier.currency && later.currency && earlier.currency !== later.currency) return;
  return { previous: earlier.value, current: later.value, currency: earlier.currency ?? later.currency };
}

export function balanceComparisonFollowUp(text: string) {
  return /\b(?:imeenda wapi|zimeenda wapi|imepotelea wapi|where (?:did|has) .{0,40}(?:go|gone)|what (?:caused|explains) (?:this|the) difference|(?:kwanini|mbona) .{0,30}(?:imepungua|limepungua))\b/i.test(text) &&
    /\b(?:salio|pesa|hela|fedha|tofauti|buku|elfu|amount|balance|money|funds|difference|thousand)\b/i.test(text);
}

export function balanceComparisonLabels(comparison: BalanceComparison) {
  const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
  const label = (value: number) => (comparison.currency ? comparison.currency + ' ' : '') + number.format(value);
  const difference = Math.abs(Math.round(comparison.previous * 100) - Math.round(comparison.current * 100)) / 100;
  return { previous: label(comparison.previous), current: label(comparison.current), difference: label(difference) };
}

export function voucherCheckoutContext(text: string, support: Conversation['memory']['support']) {
  if (support?.waitingFor !== 'check') return false;
  const system = systemFrom(text);
  if (system && support.system && system !== support.system) return false;
  const symptom = symptomOf(support.problem ?? '');
  return support.guestDebitCheck || symptom === 'voucher_purchase' || symptom === 'guest_checkout_failure';
}

export function duplicatePaymentWithoutAccess(text: string) {
  return /\b(?:analipia|amelipia|kalipia|amekatwa|paid|charged)\s+mara mbili\b|\b(?:paid|charged) twice\b/i.test(text) &&
    /\b(?:hai\s*mconnect|hai\s*mkonekt|hajaunganishwa|hajajiunga|hapati (?:huduma|intaneti)|(?:can.t|cannot) (?:connect|get online)|no internet)\b/i.test(text) &&
    !/\b(?:kama|ikiwa|if|sijui|not sure)\b/i.test(text);
}

export function paidAccessStillMissing(text: string) {
  return /^(?:(?:bado|mteja|simu yake|still|the guest|the customer|they|it)\s+)*(?:hajaunganishwa|hajaunga|haijaunganishwa|haunganishwi|hapati intaneti|(?:hasn.t|isn.t) (?:been )?connected|not connected|can.t get online|no internet)(?:\s+(?:bado|mkuu|kaka|yet))?[.! ]*$/i.test(text.trim());
}

export function voucherPaymentStatus(text: string) {
  const value = text.trim();
  const short = /^(?:(?:muamala|malipo|hali|naona|inaonyesha|yanaonyesha|status|it shows|it says|payment(?: is)?)[\s:]+)*(pending|completed|successful|failed|declined|imekamilika|yamekamilika|inasubiri|yanasubiri|imefeli|imekataliwa)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.exec(value)?.[1];
  if (short) return short;
  if (/[?？]|\b(?:je|kama|ikiwa|iwapo|if|whether|should|huenda|labda|sijui)\b/i.test(value)) return;
  return /\b(?:mu[h]?amala|malipo|transaction|payment)\s+(?:(?:huo|hayo|is|was|shows?|unaonyesha|inaonyesha|yanaonyesha)\s+)*(pending|completed|successful|failed|declined|umekamilika|imekamilika|yamekamilika|inasubiri|yanasubiri|imefeli|imekataliwa)\b/i.exec(value)?.[1];
}

export function voucherCheckoutObservation(text: string, memory: Conversation['memory']) {
  if (!voucherCheckoutContext(text, memory.support) ||
      /[?？]|\b(?:withdrawal|payout|kutoa pesa|notification of withdrawal)\b/i.test(text) ||
      /^(?:je|kama|ikiwa|iwapo|if|what if|how|nikisema)\b/i.test(text.trim())) return;
  if (/\b(?:pesa|hela|fedha)\s+(?:(?:tayari|imesha|tayari imesha)\s*)?(?:imekatwa|zimekatwa|katwa)\b|\b(?:nimekatwa|amekatwa|wamenikata|wamemkata|(?:was|were|got) charged|(?:money|amount) (?:was|has been) deducted)\b/i.test(text) &&
      !/\b(?:sijakatwa|hajakatwa|haijakatwa|hazijakatwa|(?:wasn.t|weren.t|not) charged|(?:wasn.t|not) deducted|no (?:money|amount) (?:was|has been) deducted)\b/i.test(text)) return 'charged';
  if (memory.dashboardQuestion === 'pending_payment_details') {
    return voucherPaymentStatus(text) ? 'status' : undefined;
  }
  if (/\b(?:ombi(?: la malipo)?|sms|ujumbe(?: wa malipo)?|payment prompt|payment request|prompt)\b.{0,30}\b(?:halifiki|haliji|haifiki|haiji|haionekani|hauji|haufiki|never (?:arrives?|shows up|reaches?)|(?:doesn.t|didn.t|does not|did not) (?:arrive|come|show up|reach)|not (?:arriving|received))\b/i.test(text)) return 'missing_prompt';
}
const withdrawalPlatform = {
  sw: 'Unatumia WoteFy au LubFy? Nitakuonyesha sehemu ya kutoa pesa na mahali pa kuhakiki ada kabla ya kuthibitisha.',
  en: 'Are you using WoteFy or LubFy? I can show you where to withdraw and where to check the fee before confirming.',
};

export function withdrawalScreenshotReply(memory: Conversation['memory'], evidenceMediaId: string | undefined, say: Say) {
  return {
    body: evidenceMediaId ? say(
      'Nimepokea picha ya ombi la kutoa pesa. Ili timu ikague ombi sahihi, niandikie tarehe na kiasi cha ombi unalofuatilia.',
      'I received the withdrawal screenshot. Please type the date and amount of the request you’re following up on so the team reviews the correct one.') : say(
      'Sijaweza kufungua picha hapa. Niandikie tarehe na kiasi cha ombi unalofuatilia.',
      'I couldn’t open the screenshot here. Please type the date and amount of the withdrawal you’re following up on.'),
    memory: { ...memory, dashboardQuestion: 'pending_withdrawal_details' as const, withdrawalEvidenceMediaId: evidenceMediaId },
  };
}

export type PaymentHelpContext = {
  kind: 'destination' | 'withdrawal' | 'withdrawal_navigation' | 'balance';
  system: ReturnType<typeof systemFrom>;
  comparison?: BalanceComparison;
  comparisonSubmitted?: true;
};

/** Explain collection and payout from the customer's point in the payment flow. */
export function asksWithdrawalHistory(text: string, previousReply: string) {
  return /\b(?:historia|history)\b/i.test(text) && /\b(?:wapi|sehemu gani|menyu gani|where|which menu)\b/i.test(text)
    && (withdrawal.test(text) || withdrawal.test(previousReply));
}

export function paymentHelp(
  text: string, previousReply: string, system: ReturnType<typeof systemFrom>, say: Say,
  pending?: PaymentHelpContext, payoutPending?: () => boolean,
) {
  if (reportsUnauthorizedPayment(text)) return;
  type Review = 'pending_balance_details' | 'pending_balance_overview' | 'pending_withdrawal_details';
  const answer = (body: string, kind: PaymentHelpContext['kind'], review?: Review):
    { body: string; pending: PaymentHelpContext; review?: Review } =>
    ({ body, pending: { kind, system }, review });
  const asksWithdrawalLocation = withdrawal.test(text) && !fundsArrival.test(text) && !fees.test(text) &&
    /\b(?:wapi|sehemu gani|menyu gani|menu gani|where (?:is|are|do i find|can i find)|which menu)\b/i.test(text);
  if (!reportedIssue.test(text) && (asksWithdrawalLocation || asksWithdrawalHistory(text, previousReply) ||
      pending?.kind === 'withdrawal_navigation' && supportSystemAnswer(text))) {
    system ||= withdrawal.test(previousReply) ? systemFrom(previousReply) : '';
    if (!system) return answer(say('Unaitafuta sehemu ya kutoa pesa kwenye WoteFy au LubFy?',
      'Are you looking for withdrawals in WoteFy or LubFy?'), 'withdrawal_navigation');
    return answer(system === 'wotefy' ? say(
      'Kwenye menyu ya dashboard ya WoteFy, nenda *Sales → Withdrawals*. Ukurasa huo una historia ya maombi yako ya kutoa pesa.',
      'In the WoteFy dashboard menu, go to *Sales → Withdrawals* to find your withdrawal history.') : say(
      'Kwenye dashibodi ya LubFy, nenda *Payments → Withdraw*. Kwenye app ya LubFy, fungua sehemu ya *Wallet → Withdraw*.',
      'In the LubFy web dashboard, go to *Payments → Withdraw*. In the LubFy app, open *Wallet → Withdraw*.'), 'withdrawal');
  }
  const missingDashboardFunds = /\b(?:dashboard|dashibodi|wallet)\b/i.test(text) &&
    /\b(?:hela|ela|pesa|fedha|salio|funds|money|balance)\b/i.test(text) &&
    /\b(?:ha(?:zi|i|li)onekan[ia]|sizioni|sioni|missing|not (?:showing|visible)|aren.t showing)\b/i.test(text);
  const accountDrop = /\b(?:(?:kwenye)?a(?:kaunt|ccount)i?|wallet|mfumo|pochi|salio)\b/i.test(text) &&
    /\b(?:(?:wa|ya)?(?:pesa|fedha|hela)|salio|money|balance)\b/i.test(text) &&
    /\b(?:upunguaji|(?:i|li|zi)(?:me|li|na)pung(?:ua|uzwa)|decreased|dropped|reduced)\b/i.test(text) &&
    !/\b(?:bei|price|speed|kasi|data|mbps|wateja|discount|punguzo)\b/i.test(text);
  const balanceProblem = accountDrop || /\b(?:salio|balan[cs](?:e|y)|wallet balance)\b/i.test(text) &&
    /\b(?:haliko sawa|haiko sawa|sio sawa|si sawa|halilingani|haifanani|limepungua|imepungua|tofauti|(?:is|looks|seems) (?:wrong|off|incorrect)|does(?:n.t| not) (?:add up|match)|missing|lower than expected)\b/i.test(text);
  const balanceText = accountDrop ? text.replace(/\b(?:bila kutoa|without withdrawing)\b/gi, ' ') : text;
  if (!withdrawal.test(balanceText) && !/\b(?:vocha|voucher|bundle|subscription|invoice)\b/i.test(text) &&
      (missingDashboardFunds || balanceProblem || pending?.kind === 'balance' && supportSystemAnswer(text))) {
    if (!system && pending?.kind === 'balance' && accountDrop) return answer(say(
      'Nimeelewa salio limepungua. Angalia historia ya miamala ya siku hiyo, ikiwemo miamala inayosubiri. Ili nikuelekeze kwenye menyu sahihi, ni WoteFy au LubFy?',
      'I understand your balance dropped. Check the transaction history for that day, including pending entries. Which platform are you on, WoteFy or LubFy?'), 'balance');
    if (!system) return answer(say(
      'Salio hilo unaliona kwenye WoteFy au LubFy? Nikijua mfumo nitakuonyesha sehemu ya kulinganisha salio na miamala.',
      'Are you seeing this balance in WoteFy or LubFy? I can show you where to compare it with your transactions.'), 'balance');
    const where = system === 'wotefy' ? say(
      'Kwenye WoteFy, fungua *Withdrawals* na angalia *Available* pamoja na historia ya maombi ya kutoa fedha. Ombi la kutoa fedha linaweza kushikilia sehemu ya salio.',
      'In WoteFy, open *Withdrawals* and compare *Available* with the withdrawal history. A withdrawal request can reserve part of your balance.')
      : say(
        'Kwenye LubFy, linganisha salio la kutoa fedha kwenye *Withdraw* na miamala kwenye *Transactions*. Tumia tarehe zinazolingana unapokagua mauzo na miamala.',
        'In LubFy, compare the available balance under *Withdraw* with the entries in *Transactions*. Use the same dates when checking sales and transactions.');
    return answer(where + '\n\n' + say('Tofauti ni kwenye muamala mmoja au kwenye salio la jumla?',
      'Is the difference from one transaction or in the overall balance?'), 'balance');
  }
  if (pending?.kind === 'balance' && system && !withdrawal.test(text) &&
      /^(?:(?:ni|kwenye|ni kwenye|it.s|it is|in|on)\s+)*(?:muamala (?:mmoja|fulani)|(?:one|a single) transaction|salio (?:la )?jumla|(?:the )?(?:overall|total) balance)(?:\s+(?:mkuu|boss))?[.!? ]*$/i.test(text.trim())) {
    if (/\b(?:jumla|overall|total)\b/i.test(text)) return answer(say(
      'Niandikie “Salio linaloonekana” na “Nilitarajia”, pamoja na kiasi na sarafu ya kila kimoja. Ficha PIN na OTP.',
      'Send the “Shown balance” and “Expected balance”, each with the amount and currency. Keep PINs and one-time codes private.'), 'balance', 'pending_balance_overview');
    return answer(say('Niandikie tarehe na kiasi cha muamala huo kama vinavyoonekana kwenye dashboard. Ficha PIN na OTP.',
      'Send the date and amount of that transaction as shown in your dashboard. Keep PINs and one-time codes private.'), 'balance', 'pending_balance_details');
  }
  const voucherProceeds = withdrawal.test(text) &&
    /\b(?:vocha|vouchers?|(?:ka|a(?:me|li)|wa(?:me|li))lip(?:ia|a)|paid)\b/i.test(text) &&
    /\b(?:(?:kuna)?mteja|wateja|customer|guest|mauzo|sales|earnings)\b/i.test(text) &&
    /\b(?:pesa|h?ela|fedha|earnings|money|proceeds)\b/i.test(text) &&
    !/\b(?:refund|kurudish\w*|kumrudish\w*|chargeback|reverse|nimeshatoa|withdrawal failed|nimejaribu kutoa|imegoma|inakataa|inagoma|error|hitilafu)\b/i.test(text);
  if ((supportQuestion(text) && !voucherProceeds) || reportedIssue.test(text)) return;
  const answeringPlatform = system && supportSystemAnswer(text) &&
    (pending?.kind === 'withdrawal' && !pending.system ||
      previousReply === withdrawalPlatform.sw || previousReply === withdrawalPlatform.en);
  const asksWithdrawalFee = fees.test(text) && (withdrawal.test(text) || withdrawal.test(previousReply) &&
    /\b(?:hiyo|hayo|hivyo|haya|that|those|the fee)\b/i.test(text));
  const asksForWalletFunds = /\b(?:wallet|pochi)\b/i.test(text) && /\b(?:pesa|hela|fedha|money|funds)\b/i.test(text) &&
    /\b(?:(?:na|nita)(?:zi|i)(?:pata|toa|chukua)(?:je|\s+vipi)|nawezaje\s+ku(?:zi|i)?(?:pata|toa|chukua)|nahamishaje|how (?:do|can) (?:i|we) (?:access|get|move|transfer|take out))\b/i.test(text) &&
    !/\b(?:deposit|top up|kuweka|into (?:my |our |the )?(?:(?:wote[ -]?fy|lub[ -]?fy|ss[ -]?domada) )?wallet)\b/i.test(text);
  const procedure = /\b(?:jinsi|namna|nafanyaje|nawezaje|nitoaje|nifanyeje|how (?:do|can|to|(?:i|we) (?:can|do|should))|steps to)\b/i;
  const wantsPayout = /\b(?:(?:i|we) (?:want|need|would like) to (?:withdraw|cash out)|(?:nataka|nahitaji|ningependa) ku(?:zi)?toa (?:pesa|hela|fedha))\b/i;
  const asksWithdrawalSteps = voucherProceeds || asksForWalletFunds || withdrawal.test(text) &&
    (procedure.test(text) || wantsPayout.test(text) && !fees.test(text)) &&
    !/\b(?:failed|refused|can['’]?t|cannot|unable|stuck|error|imegoma|imeshindikana|siwezi|inagoma|inakataa|cancel|refund)\b/i.test(text);
  const minimum = /\b(?:minimum|kiwango cha chini|kiasi (?:cha chini|kidogo zaidi))\b/i.test(text);
  const asksWithdrawalBreakdown = pending?.kind === 'withdrawal' &&
    /\b(?:makato|ada|fee|inakatwa|itakatwa|deduct\w*|napokea|nitapokea|receive|debited|wallet debit|minimum|kiwango cha chini|kiasi cha chini)\b/i.test(text) &&
    !/\b(?:router|wire|cable|waya|access point|plan|subscription|vocha|voucher|order|(?:eap|wr|rb)\s*\d+)\b/i.test(text);
  if (answeringPlatform || asksWithdrawalFee || asksWithdrawalSteps || asksWithdrawalBreakdown || (minimum && withdrawal.test(text))) {
    if (!system) return answer(say(withdrawalPlatform.sw, withdrawalPlatform.en), 'withdrawal');
    if (minimum) return answer(system === 'wotefy' ? say(
      'Kwenye WoteFy, fungua *Withdrawals* na angalia *Minimum request*. Hapo utaona kiwango cha chini cha kutoa kinachoonyeshwa kwenye akaunti yako.',
      'In WoteFy, open *Withdrawals* and check *Minimum request* for the minimum shown on your account.') : say(
      'Kwenye LubFy, fungua *Payments → Withdraw* kwa muuzaji au *Wallet* kwa wakala. Angalia kiwango cha chini cha kutoa kinachoonyeshwa kwenye fomu kabla ya kuendelea.',
      'In LubFy, open *Payments → Withdraw* as a reseller or *Wallet* as an agent. Check the minimum shown on the form before continuing.'), 'withdrawal');
    if (asksWithdrawalSteps || answeringPlatform) {
      if (payoutPending?.()) {
        const page = system === 'wotefy' ? '*Sales → Withdrawals*' : '*Payments → Withdraw*';
        return answer(say(
          `Fungua ${page} kwenye dashboard, kisha chagua ombi lako kwenye historia. Ikiwa bado linaonyesha *Pending*, subiri ombi hilo likaguliwe kabla ya kuwasilisha jingine. Likibadilika, hali mpya itaonekana kwenye historia hiyo.`,
          `Open ${page} in your dashboard and select the request in your history. If it still shows *Pending*, wait for that request to be reviewed before submitting another one. Any status change will appear in that history.`),
        'withdrawal', 'pending_withdrawal_details');
      }
      return answer(system === 'wotefy' ? say(
        'Kwenye WoteFy, fungua *Withdrawals → Request payout*. Ingiza kiasi, chagua *Mobile money* au *Bank*, kisha jaza taarifa za mpokeaji kwenye fomu. Hakiki *Fee* na *Total from wallet* kabla ya kubonyeza *Submit request*. Unaweza kufuatilia hali ya ombi kwenye ukurasa huo.',
        'In WoteFy, open *Withdrawals → Request payout*. Enter the amount, choose *Mobile money* or *Bank*, and fill in the recipient details on the form. Review *Fee* and *Total from wallet* before selecting *Submit request*. You can track the request on the same page.') : say(
        'Kwenye LubFy, kwa akaunti ya muuzaji fungua *Payments → Withdraw*. Kwa akaunti ya wakala fungua *Wallet*. Ingiza kiasi na uhakiki taarifa za mpokeaji kwenye fomu. Angalia *Ada ya Muamala* na jumla itakayokatwa kwenye wallet kabla ya kutuma ombi. Unaweza kufuatilia hali yake kwenye historia ya kutoa fedha.',
        'In LubFy, open *Payments → Withdraw* as a reseller or *Wallet* as an agent. Enter the amount and check the recipient details on the form. Review the transaction fee and wallet debit before submitting. You can track the request in your withdrawal history.'), 'withdrawal');
    }
    const statedAmount = /\b(?:nikiandika|nikiingiza|if i enter)\s+(?:(?:tzs|tsh|sh)\s*)?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?![\d,.\p{L}]|\s*(?:usd|kes|ugx|dollars?|k\b|laki|elfu))/iu.exec(text)?.[1];
    const amount = statedAmount ? money({ currency: 'TZS', amount: Number(statedAmount.replaceAll(',', '')) }) : undefined;
    const example = amount ? say(
      `Ukiingiza ${amount} kwenye fomu, kiasi cha kupokea kinachoonyeshwa kwenye muhtasari kitakuwa ${amount}. `,
      `If you enter ${amount} on the form, the preview will show ${amount} as the payout amount. `) : '';
    if (system === 'wotefy') return answer(example + say(
      'Kwenye *Withdrawals* ya WoteFy, *You receive* ni kiasi utakachopokea. *Fee* ni ada, na *Total from wallet* ni kiasi hicho pamoja na ada. Angalia jumla hiyo kabla ya kuthibitisha.',
      'In WoteFy’s *Withdrawals*, *You receive* is the payout amount. *Fee* is the charge, and *Total from wallet* is the payout plus that fee. Review the total before confirming.'), 'withdrawal');
    return answer(example + say(
      'Kwenye LubFy, fungua *Wallet*, chagua kutoa fedha kisha ingiza kiasi. Kwenye muhtasari, linganisha kiasi utakachopokea, *Ada ya Muamala*, na jumla itakayokatwa kwenye wallet. Jumla ya wallet inajumuisha kiasi utakachopokea pamoja na ada.',
      'In LubFy, open *Wallet*, choose to withdraw and enter the amount. On the preview, compare *You receive*, the transaction fee, and *Wallet debit*. The wallet debit is the payout amount plus the fees.'), 'withdrawal');
  }
  if (pending?.kind === 'destination') {
    const ownGateway = /^(?:(?:ni|natumia|i use|it.s)\s+)*(?:gateway (?:yangu|yetu|binafsi)(?: mwenyewe)?|(?:my|our) own (?:payment )?gateway)(?:\s+(?:mkuu|boss))?[.! ]*$/i.test(text.trim());
    if (ownGateway) return answer(say(
      'Kwa gateway yako mwenyewe, fungua akaunti ya mtoa huduma wa gateway. Tafuta sehemu kama *Settlements* au *Payouts* na uangalie namba au akaunti iliyowekwa kupokea fedha.',
      'Open your gateway provider account and look for a section such as *Settlements* or *Payouts*. Check the phone number or account set to receive the funds.'), 'destination');
    const checkWallet = /\b(?:angalia|kuangalia|naangalia|nione|kuona|naona|check|see|view)\b.{0,35}\b(?:salio|wallet|balance|fedha|pesa|malipo)\b/i.test(text);
    const platformGateway = Boolean(systemFrom(text)) && /^(?:(?:ni|natumia|tunatumia|i use|we use|it.s)\s+)*(?:(?:gateway|njia) (?:ya )?|ya |the )?(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?: gateway| mkuu| boss)?[.! ]*$/i.test(text.trim());
    if (system && (platformGateway || checkWallet)) {
      const section = system === 'wotefy' ? '*Withdrawals → Available*' : '*Wallet*';
      return answer(say(
        `Kwa malipo yanayopitia njia ya ${systemLabel(system)}, angalia salio kwenye ${section}. Ukiamua kuhamisha salio kwenda M‑Pesa, fungua sehemu ya kutoa fedha na kagua ada kabla ya kuthibitisha.`,
        `For payments processed through ${systemLabel(system)}’s payment method, check your balance under ${section}. If you want to move the balance to mobile money, use withdrawals and review the fee before confirming.`), 'destination');
    }
  }
  if (destination.test(text) && fundsArrival.test(text) &&
      (payment.test(text) || payment.test(previousReply)) && !withdrawal.test(text) && !fees.test(text)) {
    const label = system ? systemLabel(system) : say('mfumo', 'the platform');
    return answer(say(
      `Malipo ya mteja yanaingia wapi inategemea gateway na mipangilio yake. Malipo yakipitia njia ya ${label}, angalia salio kwenye wallet. Ukitumia gateway yako mwenyewe, angalia akaunti ya mtoa huduma kujua fedha zinapokelewa wapi. Kwa sasa unatumia njia ya ${label} au gateway yako?`,
      `Where customer payments arrive depends on the gateway and its settings. If you use ${label}’s payment method, check the platform wallet. If you use your own gateway, check the provider account for its settlement destination. Which payment method are you using?`), 'destination');
  }
}

const gatewayNames: Record<string, string> = {
  azampay: 'AzamPay', zenopay: 'ZenoPay', dalipay: 'DaliPay', fimipay: 'FimiPay', snippe: 'Snippe', palmpesa: 'PalmPesa',
};

// Keep uncertain spellings local to the confirmation flow. Never change account settings.
export function gatewayChange(text: string, memory: Conversation['memory'], say: Say) {
  const prior = memory.gatewaySwitch;
  delete memory.gatewaySwitch;
  const line = text.trim().replace(/\s+/g, ' ');
  const system = systemFrom(line) || memory.support?.system || memory.systemInUse || memory.system ||
    (memory.handoffPending ? memory.lastSupport?.system : undefined);
  const guide = /^(?:nielekeze|nifanyeje|hatua gani|how|show me|guide me)(?: mkuu| please)?[?.! ]*$/i.test(line);
  const yes = /^(?:ndio|ndiyo|yes|correct|sahihi)(?:[ ,]+(?:mkuu|kaka|nielekeze|sawa|please|guide me))*[.! ]*$/i.test(line);
  if (prior?.checkingList && !systemFrom(line)) {
    if (/^(?:sioni|haipo|hapana|no|not listed|i can.t see it)[.! ]*$/i.test(line)) {
      return say(`Acha ${prior.from} kama ilivyo. Kama ${prior.to} haipo, timu itahitaji kuhakiki upatikanaji wake kwa akaunti yako. Usitume funguo za API.`,
        `Keep ${prior.from} unchanged. If ${prior.to} is missing, the team will need to verify its availability for your account. Keep API keys private.`);
    }
    if (yes || guide || /^(?:ipo|naiona|it.s listed)[.! ]*$/i.test(line)) {
      return say(`Chagua ${prior.to}. Jaza taarifa za mtoa huduma kwenye fomu pekee, kisha chagua *Test*. Inaonyesha matokeo gani? Usitume funguo za API.`,
        `Select ${prior.to}. Enter the provider credentials only in the form and choose *Test*. What result do you see? Keep API keys private.`);
    }
  }
  let change = prior && (guide || yes || supportSystemAnswer(line)) ? prior : undefined;
  if (!change) {
    if (!/\b(?:\w*badili\w*|\w*hamia|switch|change|move|replace)\b/i.test(line) ||
        /\b(?:withdraw\w*|refund|kutoa pesa|nimelipa|password|nenosiri|package|kifurushi|namba|number|api key)\b/i.test(line)) return;
    const providers = [...line.matchAll(/\b(?:(?:azam|zeno|dali|fimi|fami)[ -]?pay|palm[ -]?pesa|snippe|snep)\b/gi)];
    if (providers.length !== 2) return;
    const [a,b] = providers;
    const direction = line.slice(a.index!+a[0].length,b.index).trim();
    if (!/^(?:mpaka|kwenda|hadi|to|with|badala ya|instead of)$/i.test(direction)) return;
    const aliases:Record<string,string> = {famipay:'FimiPay',snep:'Snippe'};
    const keys = providers.map(p=>p[0].toLowerCase().replace(/[ -]/g,''));
    const names = keys.map(key=>gatewayNames[key] || aliases[key]);
    if (/^(?:badala ya|instead of)$/i.test(direction)) names.reverse();
    if (!names[0] || !names[1] || names[0] === names[1]) return;
    change = {from:names[0],to:names[1],system:system || undefined,confirm:keys.some(key=>Boolean(aliases[key]))};
  } else {
    change = {...change, system:systemFrom(line) || change.system, confirm:change.confirm && !yes};
  }
  delete memory.gatewaySetup;
  delete memory.dashboardQuestion;
  const {from,to}=change;
  if (change.confirm) {
    memory.gatewaySwitch = change;
    const intro = guide ? say('Fungua *Settings → Payment gateways* uangalie majina yaliyopo. ', 'Open *Settings → Payment gateways* to check the listed names. ') : '';
    return intro + say(`Unamaanisha kubadili njia ya malipo kutoka ${from} kwenda ${to}?`,
      `Do you mean switching the payment gateway from ${from} to ${to}?`);
  }
  if (!change.system) {
    memory.gatewaySwitch = change;
    return say(`Unataka kubadili ${from} kwenda ${to} kwenye WoteFy au LubFy?`,`Are you switching from ${from} to ${to} on WoteFy or LubFy?`);
  }
  memory.system = change.system;
  memory.gatewaySwitch = {...change,checkingList:true};
  const label = systemLabel(change.system);
  return say(`Kwenye ${label}, fungua *Settings → Payment gateways*. Angalia kama ${to} ipo kwenye orodha. Ikiwa ipo, ijaze na uijaribu kwa *Test* kabla ya kuacha ${from}. Usitume funguo za API hapa. Unaiona ${to}?`,
    `In ${label}, open *Settings → Payment gateways*. If ${to} is listed, configure it there and use *Test* before switching away from ${from}. Keep API keys private. Is ${to} listed?`);
}

export function gatewaySetup(text: string, memory: Conversation['memory'], say: Say, fromSettings: boolean) {
  const pending = memory.gatewaySetup;
  delete memory.gatewaySetup;
  const provider = /\b(?:(?:azam|zeno|dali|fimi)[ -]?pay|palm[ -]?pesa|snippe)\b/i.exec(text)?.[0];
  const named = provider && gatewayNames[provider.toLowerCase().replace(/[ -]/g,'')];
  const setup = /\b(?:(?:ku|ni|na|nina|nita|tu|mna|naweza)?(?:i)?ung(?:a|anisha|anishe|anishaje)|(?:ku|ni|na)?(?:i)?ongez[ae]|kuweka|nawekaje|connect|link|integrate|configure|add|setup|set up)\b/i.test(text);
  const context = fromSettings && provider && text.trim().replace(/[.! ]+$/, '') === provider;
  const selected = pending && supportSystemAnswer(text);
  if (!selected && !(named && (setup || context))) return;
  if (/\b(?:withdraw\w*|refund|charged|deducted|failed|pending|imegoma|imekataa|nimekatwa|amelipa|nimelipa|error|kutoa pesa|sija(?:pata|pokea))\b/i.test(text)) return;
  const name = named || pending;
  if (!name) return;
  const system = systemFrom(text) || memory.support?.system || memory.systemInUse || memory.system;
  if (!system) {
    memory.gatewaySetup = name;
    return say(`Ili kuunganisha ${name}, fungua *Settings → Payment gateways* kwenye akaunti ya muuzaji. Unatumia WoteFy au LubFy? Usitume funguo za API hapa.`,
      `To connect ${name}, open *Settings → Payment gateways* in your reseller account. Do you use WoteFy or LubFy? Keep API keys private.`);
  }
  memory.system = system;
  if (memory.support?.waitingFor === 'problem' && !memory.support.problem) delete memory.support;
  const fields = name === 'AzamPay' ? say('Jaza App Name kama ilivyo kwenye AzamPay, Client ID na Client Secret kwenye fomu pekee. Weka Webhook URL ya gateway kama Callback URL kwenye AzamPay.',
    'Enter the exact AzamPay App Name, Client ID and Client Secret only in the form. Set the gateway Webhook URL as the Callback URL in AzamPay.')
    : say('Jaza taarifa za mtoa huduma kwenye fomu pekee.', 'Enter the provider credentials only in the form.');
  return say(`Kwenye ${systemLabel(system)}, fungua *Settings → Payment gateways* na uchague ${name} kama ipo kwenye orodha. ${fields} Kisha bonyeza *Test* na uangalie hali ya ombi. Usitume funguo za API hapa.`,
    `In ${systemLabel(system)}, open *Settings → Payment gateways* and select ${name} if listed. ${fields} Then select *Test* and check the request status. Keep API keys out of chat.`);
}

/** The guest already reached authorization. Do not restart checkout or infer a debit. */
export function guestDebitTurn(text: string, memory: Conversation['memory'], say: Say, evidenceMediaId?: string) {
  const system = systemFrom(text);
  const support = memory.support;
  if (guestAuthorizationWithoutDebit(text)) {
    // Keep a description, not the user's PIN or account details.
    const networks = [...new Set((text.match(/\b(?:mixx?(?: by (?:yas|ya))?|airtel(?: money)?|m-?pesa|halopesa|tigo pesa)\b/gi) ?? [])
      .map(name => /^mix/i.test(name) ? 'Mixx' : name))];
    const problem = say('Mteja amethibitisha malipo lakini pesa haijakatwa.', 'Guest approved the payment but was not charged.') +
      (networks.length ? ' (' + networks.join(', ') + ')' : '');
    const manualWorks = /\b(?:vocha|voucher)\b.{0,20}\b(?:ina[ck]on+ect|inafanya kazi|works?)\b/i.test(text);
    const contrast = manualWorks ? say('Kwa kuwa vocha inafanya kazi, tuangalie malipo ya moja kwa moja. ', 'Since vouchers work, let’s check automatic payments. ') : '';
    const body = contrast + say(
      'Mteja tayari ameingiza PIN lakini pesa haijakatwa. Kwenye historia ya malipo, muamala unaonyesha Pending, Failed au haupo kabisa? Usitume PIN. Kama bado unasubiri, usirudie malipo.',
      'The guest approved payment but wasn’t charged. Does the payment history show Pending, Failed, or no entry? Keep the PIN private and avoid another payment while one is pending.');
    memory.support = {system:system || support?.system || memory.systemInUse || memory.system ||
      (memory.handoffPending ? memory.lastSupport?.system : undefined), problem:contrast + problem, evidenceMediaId, waitingFor:'check', checkInstruction:body, guestDebitCheck:true};
    memory.dashboardQuestion = 'pending_payment_details';
    return body;
  }
  if (support?.guestDebitCheck && system && supportSystemAnswer(text) && (!support.system || system === support.system)) {
    const label = systemLabel(system);
    const body = say(
      `Kwenye ${label}, angalia historia ya malipo ya site husika. Unaona jaribio la mteja kwa muda na kiasi hicho, au hakuna rekodi? Usitume PIN.`,
      `In ${label}, check the payment history for that site. Is there an entry matching the time and amount of the guest’s attempt, or no record? Keep the PIN private.`);
    memory.support = {...support, system, checkInstruction:body};
    memory.dashboardQuestion = 'pending_payment_details';
    return body;
  }
  if (support?.waitingFor === 'check' && !support.guestDebitCheck && voucherCheckoutContext(text,support) &&
      /\b(?:ku(?:load|lod)|inaload|inazunguka|loading|spinning)\b/i.test(text) &&
      !/\b(?:haiji|haliji|haifiki|halifiki|never|imekatwa|charged|withdrawal|subscription)\b/i.test(text) &&
      symptomOf(text) === 'guest_checkout_failure') {
    const body = say(
      'Ukurasa unaendelea kupakia. Hilo linatokea kabla ya ombi la kuingiza PIN kufika kwenye simu ya mteja au baada ya mteja kuthibitisha? Usitume PIN.',
      'The page keeps loading. Is that before the prompt reaches the guest’s phone or after the guest approves payment? Keep the PIN private.');
    if (support.checkInstruction === body) return;
    memory.support = {...support,system:system || support.system,checkInstruction:body,
      evidenceMediaId:evidenceMediaId ?? support.evidenceMediaId};
    return body;
  }
  if (!support?.guestDebitCheck || system && support.system && system !== support.system ||
      /\b(?:bei|price|buy|kununua|nataka|invoice|how much|install|installation|setup|ninahitaji|naomba)\b/i.test(text)) return;
  const setup = /\b(?:tp[ -]?link|omada|router|rauter|rauta|mikrotik|cudy)\b/i.test(text) &&
    /^(?:ya nje|ya ndani|(?:sijakuelewa\s+)?(?:mimi )?natumia|i use|i have|outdoor|indoor)/i.test(text.trim());
  if (!setup || voucherPaymentStatus(text) || /\b(?:imekatwa|charged|paid|offline|haifanyi|error)\b/i.test(text)) return;
  const body = /^(?:sijakuelewa|sijaelewa|i don.t understand)/i.test(text.trim()) ? say(
    'Samahani, nilimaanisha simu ya mteja anayelipa, si router. Tukiangalia jaribio lilelile la malipo, mteja alipata ujumbe wa kukataliwa au simu ilikaa kimya?',
    'Sorry, I meant the phone used to pay. On that same attempt, did the guest see a rejection or no message at all?')
    : say('Nimeelewa kuhusu kifaa. Bado tunafuatilia malipo ya mteja. Baada ya kuingiza PIN, simu inaonyesha ujumbe gani? Tuma maneno ya hitilafu tu bila taarifa za siri.',
    'Thanks for the device details. For the guest payment, what message appears on the phone after approval? Share only the error wording, without private details.');
  if (support.checkInstruction === body) return;
  memory.dashboardQuestion = 'pending_payment_details';
  memory.support = {...support, checkInstruction:body};
  return body;
}

// Distinguish an operator's balance from a guest paying for a voucher.
export function sellerBalanceReport(text: string) {
  return /\b(?:sellers?|resellers?|vendors?|wauzaji|muuzaji|mauzo ya wauzaji|mawakala|wakala)\b/i.test(text) &&
    /\b(?:accounts?|wallets?|balances?|salio|akaunti?|pochi)\b/i.test(text) &&
    /\b(?:deducted|debited|dropped|decreased|(?:wa|a|zi|i|li)(?:me|na|li)(?:katwa|punguzwa|pungua))\b/i.test(text) &&
    !/\b(?:not (?:been )?(?:deducted|debited)|never deducted|withdraw\w*|kutoa|checkout|customer|guest|mteja|wateja|otp|pin)\b/i.test(text);
}

export function sellerReference(text: string) {
  const value = text.trim().replace(/^(?:seller name|site name|jina la (?:site|muuzaji))\s*[:=]?\s+/i,'');
  if (!/^[\p{L}][\p{L}.'’-]{1,28}(?: [\p{L}][\p{L}.'’-]{1,28}){0,2}$/u.test(value) ||
      systemFrom(value) || /\b(?:hello|hi|thanks|yes|no|okay|ok|why|what|how|help|please|asante|habari|sawa|ndio|ndiyo|hapana|sijui|bado|nini|mbona|naomba|nataka|pin|otp|password|nenosiri|support)\b/i.test(value)) return;
  if (value === text.trim() && !value.split(' ').every(word => /^\p{Lu}/u.test(word))) return;
  return value;
}
