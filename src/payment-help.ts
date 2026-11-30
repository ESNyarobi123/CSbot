import { supportQuestion, systemLabel, type systemFrom } from './customer-text.js';
import { supportSystemAnswer } from './support.js';

type Say = (sw: string, en: string) => string;

const withdrawal = /\b(?:withdraw(?:als?|ing)?|cash[ -]?out|payout|kutoa|kuto|nikitoa|ukitoa|wakitoa)\b/i;
const fees = /\b(?:makato|ada|fee[s]?|charges?|gharama)\b/i;
const payment = /\b(?:payment[s]?|gateway|malipo|[au]nalipia|[au]nalipa)\b/i;
const destination = /\b(?:m[ -]?pesa|wallet|pochi|akaunti|account|till|paybill|bank)\b/i;
const fundsArrival = /\b(?:(?:i|zi|ya)(?:na|ta)(?:i|ib)?ngia|(?:ya|zi)nakuja|inafika|itafika|moja? kwa\s?moja?|direct(?:ly)?|go(?:es)?|arriv\w*|receiv\w*|land\w*|deposit\w*|settle\w*)\b/i;
const reportedIssue = /\b(?:nimekatwa|zimekatwa|wamenikata|imenikata|nimeshatoa|nimetoa|nimerusha|sijapokea|haijafika|haijaingia|haziingii|zimekwama|hawajapokea|pending|charged me|was (?:charged|deducted)|didn.t (?:arrive|receive)|haven.t received|i (?:already )?withdrew)\b/i;
const withdrawalPlatform = {
  sw: 'Ada halisi inaonekana kwenye muhtasari wa kutoa fedha kabla ya kuthibitisha. Unatumia WoteFy au LubFy? Nitakuonyesha mahali pa kuiangalia.',
  en: 'The withdrawal preview shows the fee before you confirm. Are you using WoteFy or LubFy? I can show you where to check.',
};

/** Explain collection and payout from the customer's point in the payment flow. */
export function paymentHelp(text: string, previousReply: string, system: ReturnType<typeof systemFrom>, say: Say) {
  if (supportQuestion(text) || reportedIssue.test(text)) return;
  const answeringPlatform = system && supportSystemAnswer(text) &&
    (previousReply === withdrawalPlatform.sw || previousReply === withdrawalPlatform.en);
  const asksWithdrawalFee = fees.test(text) && (withdrawal.test(text) || withdrawal.test(previousReply) &&
    /\b(?:hiyo|hayo|hivyo|haya|that|those|the fee)\b/i.test(text));
  if (answeringPlatform || asksWithdrawalFee) {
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
