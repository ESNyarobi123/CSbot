import { cableQuote, installationOptions, money, readPlans, type systemName } from './pos.js';
import { systemFrom, systemLabel } from './customer-text.js';

type Say = (sw: string, en: string) => string;
type System = typeof systemName.options[number];
export type OmadaCapacityCheck = {
  system?: System;
  added?: number;
  registered?: number;
  registeredSites?: number;
  newSite: boolean;
  plan?: string;
};
export type OmadaSubscription = { count: number; systems: readonly System[] };
type Price = { amount: number; currency: string };
type Device = { id?: string; name: string; category?: string | null; type?: string; price: Price };
type QuoteProgress = 'supply' | 'cable' | 'system' | 'plan';
export type OrderLine = { productId: string; name: string; quantity: number; unitPrice: number; role: 'device' | 'cable' | 'installation' };
export type OrderPlan = { name: string; cycle: string; amount: number; setup: number };
export type OrderPreview = { currency: string; lines: OrderLine[]; plan?: OrderPlan };

export function orderLines(order: OrderPreview, say: Say) {
  return order.lines.map(line => {
    const label = line.role === 'installation' ? say('Ufungaji', 'Installation') :
      line.role === 'cable' ? say(`${line.name}, mita ${line.quantity}`, `${line.name}, ${line.quantity} m`)
        : `${line.name} × ${line.quantity}`;
    return `• ${label} — ${money({ amount: line.unitPrice * line.quantity, currency: order.currency })}`;
  });
}

export interface InstallationQuoteContext {
  productId?: string;
  quantity?: number;
  cableMeters?: number;
  wantsCable?: boolean;
  supply?: 'shop' | 'customer';
  wantsPlan?: boolean;
  system?: System;
  awaiting?: QuoteProgress;
  compatibilityChoice?: true;
  planNames?: string[];
  fitting?: boolean;
  planName?: string;
  order?: OrderPreview;
}

const capacityRequest = /\b(?:plan|mpango|subscription|package|kifurushi)\b.{0,45}\b(?:vifaa|devices?)\s*(\d+|mbili|viwili|tatu|vitatu|nne|vinne|moja|kimoja)\b|\b(?:plan|mpango|subscription|package|kifurushi)\b.{0,45}\b(\d+|mbili|viwili|tatu|vitatu|nne|vinne|moja|kimoja)\s*(?:vifaa|devices?)\b/i;
const counts: Record<string, number> = { moja: 1, kimoja: 1, mbili: 2, viwili: 2, tatu: 3, vitatu: 3, nne: 4, vinne: 4, one: 1, two: 2, three: 3, four: 4 };
const planCharge = /\b(?:unalipia|nalipia|tunalipia|italipiwa|ada|subscription|monthly|per month|kwa mwezi|(?:plan|package|mpango)\b.{0,25}\b(?:bei|price|cost))\b/i;
const wotefyNamed = /\b(?:wote[ -]?fy|ss[ -]?domada)\b/i;
const lubfyNamed = /\blub[ -]?fy\b/i;
const omadaDevices = /\b(?:omada|eaps?|eap[ -]?\d+|aps?|access points?)\b/i;
const deviceCount = /\b(?:aps?|eaps?|access points?|vifaa?|devices?)\s*(?:vi\s*)?(\d{1,3}|viwili|mbili|vitatu|tatu|vinne|nne|kimoja|moja)\b|\b(\d{1,3}|viwili|mbili|vitatu|tatu|vinne|nne|kimoja|moja|one|two|three|four)\s*(?:eaps?|aps?|access points?|devices?)\b/i;

function countedDevices(match: RegExpExecArray | null) {
  const value = (match?.[1] ?? match?.[2])?.toLowerCase();
  if (value) {
    const count = counts[value] ?? Number(value);
    if (count > 0 && count <= 500) return count;
  }
}

export async function checkOmadaExpansionCapacity(
  text: string, say: Say, pending?: OmadaCapacityCheck, context?: { system?: System; site: 'same' | 'different' },
) {
  const planCheck = /\b(?:plan|mpango|kifurushi|subscription)\b/i.test(text) &&
    /\b(?:ita(?:tosha|weza|kubali)|inatosha|inaruhusu|nafasi|can (?:it|my|our)|enough|handle|room|capacity)\b/i.test(text);
  const adding = /\b(?:nitaongeza|ninaongeza|nikiongeza|kuongeza|ongeza|add(?:ing)?|extra|another|more)\b/i.test(text);
  const startsCheck = planCheck && adding && omadaDevices.test(text);
  if (!startsCheck && !pending) return;
  const explicitSystem = systemFrom(text);
  const newSite = /\b(?:site (?:mpya|tofauti|nyingine)|(?:new|another|different) site)\b/i.test(text);
  const registeredClause = /\b(?:tayari nina|nimesajili|vilivyosajiliwa|nina sasa|sasa nina|already (?:have|registered)|currently (?:have|registered))\s+([^,.!?;]+)/i.exec(text)?.[1];
  const addingClause = /\b(?:nitaongeza|ninaongeza|nikiongeza|kuongeza|ongeza|add(?:ing)?)\s+([^,.!?;]+)/i.exec(text)?.[1];
  const extraCount = /\b(\d{1,3}|one|two|three|four)\s+(?:more|extra|additional)\s+(?:aps?|eaps?|access points?)\b/i.exec(text);
  const addedCount = countedDevices(addingClause ? deviceCount.exec(addingClause) : extraCount);
  const registeredCount = registeredClause ? countedDevices(deviceCount.exec(registeredClause)) : undefined;
  const sitesCount = /\b(?:site(?:s|\(s\))?\s*(\d{1,3}|moja|mbili|tatu|nne)|(\d{1,3}|one|two|three|four)\s+sites?)\b/i.exec(registeredClause ?? text);
  const numberOnly = pending && /^(\d{1,3}|moja|mbili|tatu|nne)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.exec(text.trim())?.[1];
  const bareCount = numberOnly ? counts[numberOnly.toLowerCase()] ?? Number(numberOnly) : undefined;
  const differentSystem = Boolean(explicitSystem && pending?.system && explicitSystem !== pending.system);
  const before = differentSystem ? undefined : pending;
  const currentCountReply = pending && !adding && !registeredClause &&
    /^(?:(?:ni|nina|zipo|vipo|i have)\s+)?(?:(?:ap[s]?|eaps?|vifaa?|access points?)\s+)?(?:\d{1,3}|mbili|viwili|moja|kimoja|tatu|vitatu|nne|vinne)(?:\s+(?:ap[s]?|eaps?|vifaa?|access points?))?(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim())
    ? countedDevices(deviceCount.exec(text)) : undefined;
  const capacity: OmadaCapacityCheck = {
    system: explicitSystem || pending?.system || context?.system,
    added: addedCount ?? pending?.added ?? (pending?.added === undefined ? bareCount ?? currentCountReply : undefined),
    registered: registeredCount ?? before?.registered ?? (before?.added !== undefined && before.registered === undefined ? bareCount ?? currentCountReply : undefined),
    registeredSites: sitesCount ? countedDevices(sitesCount) : before?.registeredSites ??
      (before?.registered !== undefined ? bareCount : undefined),
    newSite: newSite || pending?.newSite || context?.site === 'different',
    plan: before?.plan,
  };
  const allPlans = capacity.system && (startsCheck || !capacity.plan || adding || registeredClause || explicitSystem)
    ? await readPlans(capacity.system, 'subscription').catch(() => undefined) : undefined;
  const matching = allPlans?.items.filter(plan => mentionsPlan(text, plan.name)) ?? [];
  if (matching.length === 1) {
    capacity.plan = matching[0].name;
    if (pending?.added !== undefined && capacity.registered === undefined && !adding) {
      capacity.registered = countedDevices(deviceCount.exec(text));
    }
  }
  const platformOnly = explicitSystem && /^(?:(?:ni|kwenye|on)\s+)?(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
  if (!startsCheck && !adding && registeredCount === undefined && !sitesCount && bareCount === undefined &&
      currentCountReply === undefined && !platformOnly && capacity.plan === pending?.plan) return;
  const questions = [
    !capacity.system && say('Unatumia WoteFy au LubFy?', 'Are you using WoteFy or LubFy?'),
    !capacity.plan && say('Jina la mpango wako wa sasa ni lipi?', 'What’s the name of your current plan?'),
    capacity.added === undefined && say('Unaongeza AP ngapi?', 'How many APs are you adding?'),
    capacity.registered === undefined && say(capacity.system === 'lubfy' ? 'Una AP ngapi za Omada tayari zimesajiliwa?' : 'Una vifaa vingapi tayari vimesajiliwa?',
      capacity.system === 'lubfy' ? 'How many Omada APs are already registered?' : 'How many devices are already registered?'),
    capacity.newSite && capacity.registeredSites === undefined && say('Una site ngapi tayari?', 'How many sites do you already have?'),
  ].filter(Boolean).join(' ');
  if (!capacity.system || !capacity.plan || capacity.added === undefined || capacity.registered === undefined ||
      (capacity.newSite && capacity.registeredSites === undefined)) return { body: questions, capacity };

  const { items } = allPlans ?? await readPlans(capacity.system, 'subscription').catch(() => ({ items: [] }));
  const plan = items.find(item => item.name === capacity.plan);
  const limit = capacity.system === 'lubfy' ? plan?.omada_limit : plan?.device_limit;
  const total = capacity.registered + capacity.added;
  const sites = capacity.newSite ? (capacity.registeredSites ?? 0) + 1 : undefined;
  if (limit === undefined || (sites !== undefined && plan?.site_limit === undefined)) return { body: say(
    `Sijaweza kuthibitisha kikomo cha ${capacity.plan} kwenye orodha ya sasa ya ${systemLabel(capacity.system)}. Unaweza kukiangalia kwenye dashboard ya akaunti yako.`,
    `I couldn’t verify the limit for ${capacity.plan} in the current ${systemLabel(capacity.system)} plan list. You can check it in your account dashboard.`), capacity };
  const siteLimit = plan?.site_limit ?? 0;
  const countsMatch = total <= limit && (sites === undefined || sites <= siteLimit);
  const tally = say(`Vifaa ${capacity.registered} vilivyosajiliwa + ${capacity.added} vipya = ${total}. Kikomo cha ${capacity.plan} ni vifaa ${limit}.`,
    `${capacity.registered} registered devices + ${capacity.added} new = ${total}. ${capacity.plan} allows ${limit} devices.`);
  const siteTally = sites === undefined ? '' : say(` Jumla ya site itakuwa ${sites}, na kikomo ni ${siteLimit}.`,
    ` You’ll have ${sites} sites, and the limit is ${siteLimit}.`);
  return { body: tally + siteTally + ' ' + (countsMatch
    ? say('Kwa idadi uliyotoa, mpango huo unatosha.', 'Based on the counts you gave, that plan is enough.')
    : say('Kwa idadi uliyotoa, mpango huo hautoshi.', 'Based on the counts you gave, that plan isn’t enough.')) };
}

function omadaSubscriptionCount(text: string) {
  const statedPrice = (wotefyNamed.test(text) || lubfyNamed.test(text)) && /\b(?:fee|cost|how much|bei|gharama|malipo)\b/i.test(text);
  if (!omadaDevices.test(text) || (!planCharge.test(text) && !statedPrice) ||
      /\b(?:nunua|buy|purchase|hardware only|vifaa pekee)\b/i.test(text) || cableWords.test(text) || installationWords.test(text)) return;
  return countedDevices(deviceCount.exec(text));
}

export function omadaSubscriptionInquiry(
  text: string, previousText: string | undefined, systemInUse: System | undefined, previous?: OmadaSubscription,
): OmadaSubscription | undefined {
  const direct = omadaSubscriptionCount(text);
  const simpleFollowup = /^(?:(?:niambie|naomba|na|so|and|what about|kwa)\s+)?(?:bei yake(?: yake)?(?: inakuwa je)?|how much(?: is it)?|(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?: je)?)(?:\s+(?:mkuu|boss|please))?[.!? ]*$/i.test(text.trim());
  const lastCount = previous?.count ?? (previousText && omadaSubscriptionCount(previousText));
  const transition = /^(?:(?:na|au|and|what about|instead(?: with)?|vipi kwa)\s+)?(?:(?:(?:u|ni|tu)kiwa na|ikiwa ni|if (?:i|we) have)\s+)|^(?:na|au|and|what about|instead(?: with)?|vipi kwa)\s+/i;
  const adjustment = transition.exec(text.trim());
  const comparison = adjustment && text.trim().slice(adjustment[0].length)
    .replace(/\s+(?:kwenye|kwa|on|with)\s+(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)(?:\s+je)?(?=[.!? ]*$)/i, '')
    .replace(/\s+(?:vya|of)\s+(?:omada|eaps?)(?=[.!? ]*$)/i, '')
    .replace(/\s+(?:je|mkuu|instead)[.!? ]*$/i, '').replace(/[.!? ]+$/, '');
  const size = lastCount && comparison && deviceCount.exec(comparison);
  const changedCount = size && size[0] === comparison ? countedDevices(size) : undefined;
  const count = direct ?? changedCount ?? (simpleFollowup && lastCount);
  if (!count) return;
  const named = systemFrom(text);
  if (named) return { count, systems: [named] };
  if (wotefyNamed.test(text) && lubfyNamed.test(text)) return { count, systems: ['wotefy', 'lubfy'] };
  if (previous) return { count, systems: previous.systems };
  const compares = !direct && previousText && wotefyNamed.test(previousText) && lubfyNamed.test(previousText);
  const system = compares ? undefined : (!direct && previousText && systemFrom(previousText)) || systemInUse;
  return { count, systems: system ? [system] : ['wotefy', 'lubfy'] };
}

export async function omadaSubscriptionAnswer(
  request: OmadaSubscription, say: Say,
) {
  const replies = await Promise.all(request.systems.map(async system => {
    const label = systemLabel(system);
    try {
      const plans = (await readPlans(system, 'subscription')).items;
      const monthly = plans.filter(plan => plan.price && /month|mwezi/i.test(plan.billing_period ?? ''));
      const capacity = (plan: (typeof monthly)[number]) => system === 'wotefy' ? plan.device_limit : plan.omada_limit;
      const valid = monthly.filter(plan => (capacity(plan) ?? -1) >= request.count);
      const choice = new Set(valid.map(plan => plan.price!.currency)).size === 1
        ? [...valid].sort((a,b) => a.price!.amount - b.price!.amount)[0] : undefined;
      if (choice) {
        const price = money(choice.price!);
        const limit = capacity(choice);
        const setup = choice.setup_fee ? say(` + ada ya kuanza ${money(choice.setup_fee)}`, ` + setup fee ${money(choice.setup_fee)}`) : '';
        return say(`• *${label}* ${choice.name} · ${price} kwa mwezi · hadi vifaa ${limit} vya Omada${setup}`,
          `• *${label}* ${choice.name} · ${price} per month · up to ${limit} Omada devices${setup}`);
      }
      if (monthly.length && monthly.every(plan => capacity(plan) !== undefined && capacity(plan)! < request.count)) {
        return say(`• *${label}* Hakuna mpango wa mwezi uliopatikana unaotosha vifaa ${request.count}.`,
          `• *${label}* The current monthly list has no plan for ${request.count} devices.`);
      }
    } catch {
      // The other platform can still return a verified price.
    }
    return say(`• *${label}* Sijaweza kuthibitisha bei ya mpango unaotosha vifaa hivyo kwa sasa.`,
      `• *${label}* I couldn’t verify the current price of a plan that fits those devices.`);
  }));
  return [say(`Kama unasajili AP ${request.count} za Omada, hii ndiyo ada ya mfumo:`,
    `If you’re registering ${request.count} Omada APs, these are the subscription fees:`), ...replies].join('\n');
}

export function asksPlanCapacity(text: string) {
  const match = capacityRequest.exec(text);
  const value = (match?.[1] ?? match?.[2])?.toLowerCase();
  return value ? counts[value] ?? Number(value) : undefined;
}

export const installationWords = /\b(installation|instalation|installationi|install|kufunga|kufungwa|kufungia|kusanikisha|kusanikua|kusanikwa|kuweka mfumo|kuniwekea|kutuwekea|kukuwekea|setup|kuset|ufungaji)\b/i;
export const cableWords = /\b(?:waya|cables?|wires?|kebo|nyaya|cat\s?-?\s?6|ethernet cable)\b/i;

export async function hardwareCableOrder(product: Device, details: InstallationQuoteContext): Promise<OrderPreview | undefined> {
  if (!product.id || !details.cableMeters) return;
  const cable = await cableQuote(details.cableMeters);
  if (!cable || product.price.currency !== cable.currency) return;
  return { currency: product.price.currency, lines: [
    { productId: product.id, name: product.name, quantity: details.quantity ?? 1,
      unitPrice: product.price.amount, role: 'device' },
    { productId: cable.product.id, name: cable.product.name, quantity: cable.meters,
      unitPrice: cable.product.price.amount, role: 'cable' },
  ] };
}

export function cableMeters(text: string) {
  const match = /\b(?:mita|mtr|metres?|meters?)\s*(\d{1,3})\b/i.exec(text)
    ?? /\b(\d{1,3})\s*(?:mita|mtr|metres?|meters?)\b/i.exec(text)
    ?? /\b(\d{1,3})\s*m\b/i.exec(text);
  const value = match ? Number(match[1]) : NaN;
  return Number.isFinite(value) && value > 0 && value <= 300 ? value : undefined;
}

export function quoteSupply(text: string) {
  // Normalize separated Swahili tense and object markers only for purchase verbs.
  text = text.replace(/\b(na|nina|nita|tuta|tuna|niki|ku)\s*(?:vi|ki)\s*nunua\b/gi, 'nunua');
  const short = text.trim().replace(/[.!]+$/, '').trim()
    .replace(/\s+(?:mkuu|kaka|dada|boss|tafadhali|please)[.! ]*$/i, '');
  if (/^(?:kwenu|kwako|from you|nitachukua kwenu)$/i.test(short)) return 'shop';
  if (/^(?:tayari ninavyo|tayari ninacho|nayo tayari|ninavyo|ninacho|i already have (?:it|them)|my own)$/i.test(short)) return 'customer';
  if (/\b(?:nina|nimesha(?:nunua|pata)|nilishanunua|tayari nina|nayo tayari)\b.{0,30}\b(?:kifaa|vifaa|router|access point|ap|eap|mikrotik)\b|\b(?:kifaa changu|kifaa chetu|vifaa vyangu|vifaa vyetu|chenyewe ninacho|already (?:have|own)|own equipment)\b/i.test(text) &&
      !/\b(?:niki|nita|tuta|na)?nunua\b.{0,24}\b(?:kwenu|kwako|from you)\b/i.test(text)) return 'customer';
  if (/\b(?:niki|nita|tuta|na|ku)?nunua\b.{0,24}\b(?:kwenu|kwako|from you)\b|\b(?:(?:kifaa|vifaa) kutoka kwenu|vifaa vyenu|kifaa chenu|buy(?:ing)?(?: the .{0,24})? from you|purchase from you|nikichukua (?:vifaa )?kwenu|kifaa ni cha dukani|kwenu tu)\b/i.test(text)) return 'shop';
  return undefined;
}

export function asksSubscriptionInQuote(text: string) {
  return /\b(?:mfumo|system|subscription|billing|wotefy|lubfy)\b/i.test(text) &&
    /\b(?:kulipia|kulipa|nalipia|nitalipia|malipo|ada|usajili|subscription|kwa mwezi|kwa mwaka|mara ya kwanza|first time|first payment|pay|(?:bei|gharama) ya (?:mfumo|wotefy|lubfy)|(?:price|cost) of (?:wotefy|lubfy))\b/i.test(text);
}

export function updateInstallationQuote(context: InstallationQuoteContext, text: string) {
  const length = cableMeters(text);
  const noCable = /\b(?:bila|sitaki|sihitaji|ondoa|without|no need for|remove)\s+(?:waya|nyaya|cables?)\b/i.test(text);
  const system = systemFrom(text) || context.system;
  return {
    ...context,
    supply: quoteSupply(text) ?? context.supply,
    wantsCable: !noCable && (context.wantsCable || cableWords.test(text) || Boolean(length)),
    cableMeters: noCable ? undefined : (length ?? context.cableMeters),
    wantsPlan: context.wantsPlan || asksSubscriptionInQuote(text),
    system,
    planName: system === context.system ? context.planName : undefined,
  };
}

export function followsInstallationQuote(text: string, context?: InstallationQuoteContext) {
  if (!context?.awaiting) return false;
  if (context.awaiting === 'cable') return Boolean(cableMeters(text)) &&
    !/\b(?:coverage|range|umbali wa wi-?fi|wifi ifike|fikia|inafika|reach)\b/i.test(text);
  if (context.awaiting === 'supply') return text.trim().split(/\s+/).length <= 9 && Boolean(quoteSupply(text));
  if (context.awaiting === 'system') {
    return Boolean(systemFrom(text)) && text.trim().split(/\s+/).length <= 7
      || Boolean(context.system) && /^(?:ndio|ndiyo|sawa|naam|yes|endelea|go ahead)[.! ]*$/i.test(text.trim());
  }
  return Boolean(asksPlanCapacity(text)) || (context.planNames?.some(name => mentionsPlan(text, name)) ?? false);
}

function mentionsPlan(text: string, name: string) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const term = normalize(name).replace(/^(?:lubfy|wotefy|ssd)\s+/, '');
  return Boolean(term) && ` ${normalize(text)} `.includes(` ${term} `);
}

export async function installationQuote(product: Device, text: string, say: Say, details: InstallationQuoteContext) {
  delete details.awaiting;
  delete details.order;
  delete details.compatibilityChoice;
  // A physical fitting fee must not imply portal compatibility, even on invoice refresh.
  if (details.system === 'wotefy' && /\b(?:cudy|ruijie|reyee|cambium|unifi|ubiquiti|mikrotik)\b/i.test(product.name) &&
      /\b(?:access point|ap\s*\d*|rap[- ]?\d+)\b/i.test(product.name + ' ' + (product.category ?? ''))) {
    details.compatibilityChoice = true;
    return say(
      `Kwa WoteFy, tunatumia access point ya Omada inayosimamiwa na Omada Controller. Sijathibitisha kama ${product.name} inaweza kutumia portal hiyo. Kabla ya kukokotoa gharama za ufungaji, ungependa tuangalie Omada kwa WoteFy au tuhakiki kama modeli hii inafaa kwa LubFy?`,
      `WoteFy uses an Omada access point managed by Omada Controller. I can’t confirm that ${product.name} supports that portal. Before quoting installation, should we look at Omada for WoteFy or check this model for LubFy?`);
  }
  if (details.fitting === false && details.wantsPlan && !installationWords.test(text)) {
    const order = await hardwareCableOrder(product, details).catch(() => undefined);
    if (!order) {
      if (!details.cableMeters) details.awaiting = 'cable';
      return details.cableMeters
        ? say('Sijaweza kuhakiki bei ya kifaa na waya kwa sasa. Timu itathibitisha gharama za oda.',
          'I couldn’t verify the equipment and cable prices. The team will confirm your order costs.')
        : say('Utahitaji waya wa mita ngapi ili nijumlishe pamoja na kifaa na ada ya mfumo?',
          'How many metres of cable should I include with the device and subscription?');
    }
    const subtotal = order.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
    return subscriptionQuote(product, text, say, details, { lines: orderLines(order, say), subtotal, currency: order.currency, order });
  }
  details.fitting = true;
  const cable = details.wantsCable && details.cableMeters
    ? await cableQuote(details.cableMeters).catch(() => undefined) : undefined;
  const cableLine = cable && say(
    `• Waya ${cable.product.name}, mita ${cable.meters} × ${money(cable.product.price)} = ${money(cable)}`,
    `• ${cable.product.name} cable, ${cable.meters} m × ${money(cable.product.price)} = ${money(cable)}`,
  );
  if (!details.supply) {
    details.awaiting = 'supply';
    const ask = say('Vifaa utavinunua kwetu au tayari unavyo? Hilo ndilo huamua gharama ya ufungaji.',
      'Will you buy the equipment from us, or do you already have it? That determines the fitting fee.');
    return [cableLine, ask].filter(Boolean).join('\n\n');
  }

  const rates = await installationOptions(product).catch(() => undefined);
  const matching = rates?.options.filter(option => option.withOurEquipment === (details.supply === 'shop')) ?? [];
  if (matching.length !== 1) {
    return say(`Timu itathibitisha gharama ya kufunga ${product.name} kwa mpangilio huu.`,
      `Our team will verify the fitting fee for ${product.name} for this setup.`);
  }
  const [rate] = matching;
  const quantity = details.quantity ?? 1;
  const equipmentCost = details.supply === 'shop' ? product.price.amount * quantity : 0;
  const fee = { amount: rate.fee, currency: rate.currency };
  const lines = [
    details.supply === 'shop' && `• ${product.name}, ${quantity} × ${money(product.price)} = ${money({ amount: equipmentCost, currency: product.price.currency })}`,
    say(`• Ufungaji ${money(fee)} kwa kazi`, `• Fitting ${money(fee)} per job`),
    cableLine,
  ].filter((line): line is string => Boolean(line));
  if ((details.supply === 'shop' && rate.currency !== product.price.currency) || (cable && cable.currency !== rate.currency)) {
    return [...lines, say('Bei hizi ziko kwenye sarafu tofauti. Timu itathibitisha jumla utakayolipa.',
      'These lines use different currencies. Our team will verify your final total.')].join('\n');
  }
  const subtotal = equipmentCost + rate.fee + (cable?.amount ?? 0);
  const total = (amount: number) => money({ amount, currency: rate.currency });
  if (details.wantsCable && !cable) {
    if (!details.cableMeters) details.awaiting = 'cable';
    return [...lines,
      say(`Jumla kabla ya waya ni ${total(subtotal)}.`, `The subtotal before cable is ${total(subtotal)}.`),
      details.cableMeters
        ? say('Bei ya waya haikupatikana kwa sasa. Timu itathibitisha gharama yake.', 'We couldn’t retrieve the cable price. Our team will verify it.')
        : say('Utahitaji waya wa mita ngapi?', 'How many metres of cable do you need?'),
    ].join('\n');
  }
  if (!details.wantsPlan) {
    if (product.id) details.order = order(product.id);
    return [...lines, say(`*Jumla* ${total(subtotal)}`, `*Total* ${total(subtotal)}`)].join('\n');
  }

  function order(productId: string): OrderPreview {
    const items: OrderLine[] = [];
    if (details.supply === 'shop') items.push({ productId, name: product.name, quantity,
      unitPrice: product.price.amount, role: 'device' });
    if (cable) items.push({ productId: cable.product.id, name: cable.product.name, quantity: cable.meters,
      unitPrice: cable.product.price.amount, role: 'cable' });
    items.push({ productId: rate.id, name: say('Ufungaji', 'Installation'), quantity: 1,
      unitPrice: rate.fee, role: 'installation' });
    return { currency: rate.currency, lines: items };
  }

  return subscriptionQuote(product, text, say, details, {
    lines, subtotal, currency: rate.currency, order: product.id ? order(product.id) : undefined,
  });
}

async function subscriptionQuote(product: Device, text: string, say: Say, details: InstallationQuoteContext,
  base: { lines: string[]; subtotal: number; currency: string; order?: OrderPreview }) {
  const { lines, subtotal, currency, order } = base;
  const total = (amount: number) => money({ amount, currency });
  const partial = say(`*Jumla kabla ya ada ya mfumo* ${total(subtotal)}`, `*Subtotal before subscription* ${total(subtotal)}`);
  if (!details.system) {
    details.awaiting = 'system';
    return [...lines, partial, '', say('Unachagua WoteFy au LubFy? Nikijua mfumo, nitakagua ada ya mpango kutoka kwenye mfumo huo.',
      'Are you choosing WoteFy or LubFy? I can check its current subscription price.')].join('\n');
  }
  const system = systemLabel(details.system);
  const plans = (await readPlans(details.system, 'subscription').catch(() => undefined))?.items ?? [];
  const priced = plans.filter(plan => plan.price && plan.price.currency === currency &&
    (!plan.setup_fee || plan.setup_fee.currency === currency));
  if (!priced.length) {
    return [...lines, partial, '', say(`Timu itathibitisha ada ya ${system} kabla ya kukupa jumla kamili.`,
      `Our team will verify the ${system} subscription price before confirming the full total.`)].join('\n');
  }
  const capacity = asksPlanCapacity(text);
  const omada = /\b(?:omada|eap\s*\d)/i.test(product.name);
  const feasible = capacity ? priced.filter(plan => {
    const limit = details.system === 'lubfy' ? (omada ? plan.omada_limit : undefined) : plan.device_limit;
    return limit !== undefined && limit >= capacity;
  }) : [];
  const suggested = feasible.length && new Set(feasible.map(plan => plan.billing_period)).size === 1
    ? [...feasible].sort((a, b) => (a.price!.amount + (a.setup_fee?.amount ?? 0)) -
      (b.price!.amount + (b.setup_fee?.amount ?? 0)))[0] : undefined;
  const named = priced.filter(plan => mentionsPlan(text, plan.name));
  const selected = named.length === 1 ? named[0] : capacity ? suggested :
    priced.find(plan => plan.name === details.planName) ?? (priced.length === 1 ? priced[0] : undefined);
  details.planName = selected?.name;
  const show = (selected ? [selected] : priced).slice(0, 4);
  if (!selected) {
    details.awaiting = 'plan';
    details.planNames = show.map(plan => plan.name);
  } else if (order) {
    details.order = { ...order, plan: { name: selected.name, cycle: selected.billing_period ?? '',
      amount: selected.price!.amount, setup: selected.setup_fee?.amount ?? 0 } };
  }
  function planLine(plan: (typeof priced)[number]) {
    const rate = plan.price!;
    const cycle = plan.billing_period ?? '';
    const interval = /month|mwezi/i.test(cycle) ? say('kwa mwezi', 'monthly')
      : /year|annual|mwaka/i.test(cycle) ? say('kwa mwaka', 'yearly') : cycle;
    const period = interval ? ` (${interval})` : '';
    const setup = plan.setup_fee ? say(` + ada ya kuanza ${money(plan.setup_fee)}`, ` + setup fee ${money(plan.setup_fee)}`) : '';
    return `• ${plan.name} ${money(rate)}${period}${setup} → ${say('pamoja na oda', 'with your order')} ${total(subtotal + rate.amount + (plan.setup_fee?.amount ?? 0))}`;
  }
  if (capacity && suggested && selected === suggested) return [
    say(`Kwa vifaa ${capacity} vya aina hii, ningependekeza mpango huu:`,
      `For ${capacity} devices of this type, I’d suggest this plan:`),
    planLine(selected),
  ].join('\n');
  return [
    ...lines, partial, '', `*${system}*`,
    ...show.map(planLine),
    ...(!selected ? [capacity ? say(
      `Nitahitaji kuthibitisha ni mpango upi wa ${system} unaokubali vifaa ${capacity} vya aina hii. Je, una jina la mpango unaotaka?`,
      `I’ll need to verify which ${system} plan supports ${capacity} of these devices. Do you have a specific plan in mind?`,
    ) : say('Unachagua mpango upi?', 'Which plan would you like?')] : []),
  ].join('\n');
}
