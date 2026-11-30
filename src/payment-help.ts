import { supportQuestion, systemLabel, type systemFrom } from './customer-text.js';
import { supportSystemAnswer } from './support.js';

type Say = (sw: string, en: string) => string;

const withdrawal = /\b(?:withdraw(?:als?|ing)?|cash[ -]?out|payout|kutoa|kuto|nikitoa|ukitoa|wakitoa)\b|\byakutoa\b/i;
const fees = /\b(?:makato|ada|fee[s]?|charges?|gharama)\b/i;
const payment = /\b(?:payment[s]?|gateway|malipo|[au]nalipia|[au]nalipa)\b/i;
const destination = /\b(?:m[ -]?pesa|wallet|pochi|akaunti|account|till|paybill|bank)\b/i;
const fundsArrival = /\b(?:(?:i|zi|ya)(?:na|ta)(?:i|ib)?ngia|(?:ya|zi)nakuja|inafika|itafika|moja? kwa\s?moja?|direct(?:ly)?|go(?:es)?|arriv\w*|receiv\w*|land\w*|deposit\w*|settle\w*)\b/i;
const reportedIssue = /\b(?:nimekatwa|zimekatwa|wamenikata|imenikata|nimeshatoa|nimetoa|nimerusha|sijapokea|haijafika|haijaingia|haziingii|zimekwama|hawajapokea|pending|charged me|was (?:charged|deducted)|didn.t (?:arrive|receive)|haven.t received|i (?:already )?withdrew)\b/i;
const transaction = /\b(?:m[iu]amala|pesa|fedha|wallet|malipo|makato|transaction|deduction|transfer|payment|withdrawal|payout|charge)\b/i;
const deniedTransaction = /\b(?:siku(?:fanya|idhinisha|ruhusu)|sija(?:idhinisha|ruhusu)|siku(?:toa|tuma)\s+(?:(?:hiyo|hizi|hizo)\s+)?(?:pesa|fedha)|bila (?:idhini|ruhusa)|sitambui (?:huu |hii |hizi )?(?:m[iu]amala|malipo|makato)|simfahamu aliyepokea|unauthori[sz]ed|unrecogni[sz]ed|fraudulent|(?:didn.t|did not|never) (?:make|authorize|approve|send|initiate|request|recogni[sz]e) (?:this|that|the|any|a) (?:charge|transaction|transfer|withdrawal|payout|payment))\b/i;
const hypotheticalDispute = /^(?:what if|how (?:do i|can i|to) report|if (?:i|we)|(?:je\s+)?niki(?:ona|pata)|(?:je\s+)?kama nikiona|jinsi ya kuripoti)\b/i;

export function reportsUnauthorizedPayment(text: string) {
  return transaction.test(text) && deniedTransaction.test(text) && !hypotheticalDispute.test(text.trim());
}

export function paymentDisputeDetails(text: string) {
  const date = /^(?:tarehe|date)\s*:\s*(\d{1,2}[ ./-](?:\d{1,2}|[a-z]{3,9})[ ./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/im.exec(text)?.[1];
  const amount = /^(?:kiasi|amount)\s*:\s*((?:TZS|TSH|USD|KES|UGX|€|\$)\s*\d[\d,. ]{0,17})\b/im.exec(text)?.[1]?.trim();
  const status = /^(?:hali|status)\s*:\s*(pending|completed|successful|failed|processed|canceled|cancelled|inachakatwa|imekamilika)\b/im.exec(text)?.[1];
  return [
    date && 'Tarehe ' + date,
    amount && 'Kiasi ' + amount,
    status && 'Hali ' + status,
  ].filter(Boolean).join(' · ');
}
const withdrawalPlatform = {
  sw: 'Unatumia WoteFy au LubFy? Nitakuonyesha sehemu ya kutoa pesa na mahali pa kuhakiki ada kabla ya kuthibitisha.',
  en: 'Are you using WoteFy or LubFy? I can show you where to withdraw and where to check the fee before confirming.',
};

/** Explain collection and payout from the customer's point in the payment flow. */
export function paymentHelp(text: string, previousReply: string, system: ReturnType<typeof systemFrom>, say: Say) {
  if (supportQuestion(text) || reportedIssue.test(text) || reportsUnauthorizedPayment(text)) return;
  const answeringPlatform = system && supportSystemAnswer(text) &&
    (previousReply === withdrawalPlatform.sw || previousReply === withdrawalPlatform.en);
  const asksWithdrawalFee = fees.test(text) && (withdrawal.test(text) || withdrawal.test(previousReply) &&
    /\b(?:hiyo|hayo|hivyo|haya|that|those|the fee)\b/i.test(text));
  const asksWithdrawalSteps = withdrawal.test(text) &&
    /\b(?:jinsi|namna|nafanyaje|nawezaje|nitoaje|how (?:do|can|to)|steps to)\b/i.test(text);
  if (answeringPlatform || asksWithdrawalFee || asksWithdrawalSteps) {
    if (system === 'wotefy') return say(
      'Kwenye WoteFy, fungua *Withdrawals* kisha ingiza kiasi unachotaka kupokea. Kabla ya kuthibitisha, angalia *Fee* na *Total from wallet*. Hapo utajua ada na jumla itakayotoka kwenye wallet.',
      'In WoteFy, open *Withdrawals* and enter the amount you want to receive. Before confirming, check *Fee* and *Total from wallet* for the fee and the total wallet deduction.');
    if (system === 'lubfy') return say(
      'Kwenye LubFy, fungua *Wallet*, chagua kutoa fedha kisha ingiza kiasi. Kwenye muhtasari wa muamala, angalia *Ada ya Muamala* na jumla itakayokatwa kabla ya kuthibitisha.',
      'In LubFy, open *Wallet*, choose to withdraw and enter the amount. The withdrawal preview shows the transaction fee and total wallet deduction before you confirm.');
    return say(withdrawalPlatform.sw, withdrawalPlatform.en);
  }
  if (destination.test(text) && fundsArrival.test(text) &&
      (payment.test(text) || payment.test(previousReply)) && !withdrawal.test(text) && !fees.test(text)) {
    const label = system ? systemLabel(system) : say('mfumo', 'the platform');
    return say(
      `Malipo ya mteja yanaingia wapi inategemea gateway na mipangilio yake. Malipo yakipitia njia ya ${label}, angalia salio kwenye wallet. Ukitumia gateway yako mwenyewe, angalia akaunti ya mtoa huduma kujua fedha zinapokelewa wapi. Kwa sasa unatumia njia ya ${label} au gateway yako?`,
      `Where customer payments arrive depends on the gateway and its settings. If you use ${label}’s payment method, check the platform wallet. If you use your own gateway, check the provider account for its settlement destination. Which payment method are you using?`);
  }
}
