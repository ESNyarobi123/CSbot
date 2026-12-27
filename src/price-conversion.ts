import type { ReplyHistoryLine } from './reply-policy.js';

type Rate = { date: string; rate: number };
let cached: Rate | undefined;
function today() {
  return new Date().toISOString().slice(0, 10);
}

async function kesRate(): Promise<Rate | undefined> {
  if (cached?.date === today()) return cached;
  // Only the currency pair leaves the server. Never send a quote or customer data.
  const response = await fetch('https://api.frankfurter.dev/v2/rate/KES/TZS', {
    redirect: 'error', signal: AbortSignal.timeout(4000)
  });
  if (!response.ok) return;
  const data = await response.json() as Rate & {base:string; quote:string};
  if (data.base !== 'KES' || data.quote !== 'TZS' || data.date !== today() ||
      !Number.isFinite(data.rate) || data.rate <= 0) return;
  return cached = {date:data.date, rate:data.rate};
}

const kenya = /\b(?:kes|kshs?|kenyan? shillings?|shilingi (?:za )?kenya)\b/i;
function asksForKes(text: string) {
  return kenya.test(text) && !/\d/.test(text) && !/\b(?:invoice|proforma|withdraw\w*|payment|kulipa|malipo|usd|ugx|refund)\b/i.test(text)
    && (/\b(?:prices?|costs?|convert|how much|bei|badili\w*|gharama)\b/i.test(text) ||
        /^(?:(?:in|kwa) )?(?:kes|kshs?|kenyan? shillings?|shilingi (?:za )?kenya)[?!. ]*$/i.test(text.trim()));
}

export async function convertedPrices(text: string, history: ReplyHistoryLine[], language: 'sw'|'en') {
  if (!asksForKes(text)) return;
  let source = history.at(-1);
  // A retry may immediately follow a clarification, but never cross a topic change.
  if (source?.direction === 'outbound' && history.at(-2)?.direction === 'inbound' &&
      asksForKes(history.at(-2)!.body) && !/\bTZS\s*\d/i.test(source.body)) source = history.at(-3);
  // Worker history is clipped at 700 characters. Never convert a partial amount.
  if (source?.direction !== 'outbound' || source.body.length >= 700 || /\b(?:invoice|proforma|withdrawal|muamala|receipt|risiti)\b/i.test(source.body)) return;
  const rows = source.body.split('\n').flatMap(line => {
    const match = /^(.{2,90}?)(?:\s+[—–-]|:)\s*TZS\s+([\d,]+)(?:\s+·.*)?$/i.exec(line.trim());
    if (!match || !/^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(match[2])) return [];
    const amount = Number(match[2].replaceAll(',', ''));
    if (!Number.isSafeInteger(amount) || amount <= 0) return [];
    return [{name:match[1], amount}];
  });
  if (!rows.length || rows.length !== (source.body.match(/\bTZS\s*\d/gi) ?? []).length) return;
  const rate = await kesRate().catch(()=>undefined);
  if (!rate) return language === 'en'
    ? 'I can see the TZS prices above, but I couldn’t verify today’s KES rate. Please use the original TZS prices for now.'
    : 'Ninaona bei za TZS hapo juu, ila sijapata kiwango cha leo cha KES. Kwa sasa tumia bei za awali za TZS.';
  const converted = rows.map(({name,amount}) =>
    name + ' — KES ' + Math.round(amount / rate.rate).toLocaleString('en-US'));
  return [language === 'en' ? 'Estimated prices in Kenyan shillings' : 'Makadirio kwa shilingi za Kenya',
    ...converted, '', 'Frankfurter · ' + rate.date + ' · 1 KES ≈ TZS ' + rate.rate,
    language === 'en' ? 'The original TZS prices still apply.' : 'Bei halisi zinabaki zile za TZS.'].join('\n');
}
