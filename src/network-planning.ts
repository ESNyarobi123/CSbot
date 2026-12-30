import type { PoolClient } from 'pg';
import { siteDistance } from './brain.js';
import { money, readProduct, searchProducts } from './pos.js';
import { sheetFor, specKeys, specsForMany, type DeviceSpec } from './specs.js';
import { cableWords } from './installation-quote.js';
import type { Conversation } from './store.js';

type Memory = Conversation['memory'];
type Say = (sw: string, en: string) => string;
type Option = NonNullable<Memory['productOptions']>[number];
type Item = Awaited<ReturnType<typeof searchProducts>>['items'][number];

export type CoverageExtension = { distance?: number; checking?: 'cable' | 'line_of_sight'; unitRange?: [number, number] };

export function extendCoverage(text: string, pending: CoverageExtension | undefined, say: Say) {
  const network = /\b(?:wi[ -]?fi|hotspot|signal|internet|intranet|intaneti|mtandao|coverage|access[ -]?points?)\b/i;
  const extending = /\b(?:kuongeza (?:umbali|urefu|eneo|signal)|kufikia eneo (?:lingine|jingine)|extend(?:ing)? (?:my |the |our )?(?:wi[ -]?fi|coverage|range|signal|network)|expand(?:ing)? (?:my |the )?coverage|boost(?:ing)? (?:my |the )?(?:wi[ -]?fi|signal))\b/i;
  const asksForReach = /\b(?:kifaa gani|AP gani|which (?:device|equipment|AP)|what (?:device|equipment|AP))\b/i.test(text) &&
    /\b(?:umbali|inaweza kwenda|inafikia|reach\w*|cover\w*)\b/i.test(text);
  const acknowledgement = /^(?:ndy|ndiyo|ndio|ndo|yes|yeah|sawa|ok(?:ay)?)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
  const mixedRange = asksForReach &&
    /\b(?:kilomita|kilometa|kilomera|kilomet(?:er|re)s?|km)\s*(\d{1,5})\s*(?:hadi|mpaka|to|[-–])\s*(?:mita|mia|met(?:er|re)s?)\s*(\d{1,5})\b|\b(\d{1,5})\s*(?:km|kilomet(?:er|re)s?)\s*(?:to|[-–])\s*(\d{1,5})\s*(?:m|met(?:er|re)s?)\b/i.exec(text);
  const first = mixedRange ? Number(mixedRange[1] ?? mixedRange[3]) : 0;
  const last = mixedRange ? Number(mixedRange[2] ?? mixedRange[4]) : 0;
  const mixedUnits = first > 0 && last > 0 && first * 1000 > last;
  const unitRange: CoverageExtension['unitRange'] = mixedUnits ? [first, last] : pending?.unitRange;
  const units = /^(?:(?:ni|kwa|in)\s+)?(mita|met(?:er|re)s?|kilomita|kilomet(?:er|re)s?|km)(?:\s+(?:tu|mkuu|kaka|boss))?[.! ]*$/i.exec(text.trim())?.[1];
  if (unitRange && (mixedUnits || acknowledgement || units)) {
    const span = [...unitRange].sort((a, b) => a - b).join('–');
    if (!units) return { body: say(`Unamaanisha *mita ${span}* au *kilomita ${span}*? Aina ya kifaa inategemea kipimo hicho.`,
      `Do you mean *${span} metres* or *${span} kilometres*? The equipment depends on that unit.`), pending: { unitRange } };
    if (/^k/i.test(units)) return { body: say(`Kwa kilomita ${span}, tunahitaji kuchunguza njia ya kuunganisha maeneo hayo kupitia mtoa huduma au kiungo kilichosanifiwa kwa umbali huo. Ni maeneo gani mawili unayotaka kuunganisha?`,
      `At ${span} kilometres, we need to assess a provider connection or a link engineered for that route. Which two locations are you connecting?`) };
    return { body: say(`Kwa mita ${span}, unataka kuunganisha maeneo mawili au kusambaza Wi-Fi kwa simu katika eneo lote? Hilo litaamua kama tuangalie kiungo cha *point-to-point* au mpangilio wa access point.`,
      `For ${span} metres, are you linking two locations or providing phone Wi-Fi throughout the area? That determines whether to look at a *point-to-point* link or access point placement.`), pending: { distance: Math.max(...unitRange) } };
  }
  // A reply consisting of a number uses the metres requested in the previous
  // question. Outside that step the same number might be a quantity or model.
  const distanceReply = pending && !pending.distance && !pending.checking && !pending.unitRange
    ? /^(?:(?:kama|takribani|about|around)\s+)?(\d{1,5})(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.exec(text.trim())?.[1]
    : undefined;
  const oneKilometre = pending && !pending.checking && !pending.unitRange &&
    /^(?:(?:kama|takribani|about|around)\s+)?(?:(?:km|kilomita|kilometa) (?:moja|mmoja)|one kilomet(?:re|er))(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
  const statedDistance = siteDistance(text) ?? (oneKilometre ? 1000 : Number(distanceReply) || undefined);
  const longLink = statedDistance && statedDistance >= 1000 && /\b(?:mtambo|mikrotik|link|daraja)\b/i.test(text) && !/\b(?:sku|eap\s*\d+|rb\d+)\b/i.test(text);
  const requested = !cableWords.test(text) && (longLink || network.test(text) && extending.test(text));
  const distance = statedDistance ?? pending?.distance;
  const sameBuilding = /\b(?:jengo (?:moja|hilohilo)|nyumba (?:moja|ileile)|(?:the )?same (?:building|house)|one building)\b/i.test(text);
  const separateBuilding = /\b(?:jengo (?:jingine|jengine)|nyumba (?:nyingine|nyengine)|majengo mawili|maeneo mawili|(?:another|a different|second) building|two (?:buildings|locations))\b/i.test(text);
  const wholeArea = /^(?:ni |kwa |for )?(?:eneo lote|simu za wateja|the whole area|phone coverage)[.! ]*$/i.test(text.trim());
  const layout = sameBuilding !== separateBuilding;
  const no = /^(?:hapana|no)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
  const blockedView = /\b(?:kuna (?:miti|mti|ukuta|kuta|jengo|majengo|vizuizi?) (?:katikati|njiani)|hayaonani|si(?:oni|yaoni)|there (?:are|is) (?:trees|a tree|buildings|a building|a wall) (?:in between|in the way)|(?:can.t|cannot) see (?:it|the other building))\b/i.test(text);
  const clearView = /\b(?:yanaonana|naona (?:la pili|jengo la pili)|(?:njia|sehemu) (?:iko|ipo) wazi|(?:i|we) can see (?:it|the other building)|clear line of sight)\b/i.test(text);
  if (pending?.checking === 'line_of_sight' && (acknowledgement || no || blockedView || clearView)) return { body: no || blockedView ? say(
    'Kama njia ya mawimbi imezibwa, angalia mahali pengine pa kuweka vifaa ambako majengo yanaonana, au tumia kiungo cha waya kama njia ipo.',
    'If the path is blocked, check for different mounting points with a clear view, or use a wired link if there is a suitable route.') : say(
    'Kwa njia iliyo wazi kati ya majengo, kiungo cha point-to-point kinafaa kuangaliwa. Chagua vifaa vya nje kulingana na umbali kati ya sehemu za kufungia, na panga access point kwenye jengo la pili.',
    'With a clear path between buildings, a point-to-point bridge is worth checking. Size the outdoor link for the distance between mounts and plan an access point at the second building.') };
  const blockedCable = /\b(?:siwezi|hatuwezi|haiwezekani|hakuna njia ya)\s+(?:ku)?(?:pitisha|vuta|pitia na)\s+(?:waya|kebo|nyaya)\b|\b(?:can.t|cannot|unable to|no way to)\s+(?:run|route)\s+(?:a |the )?(?:cable|wire)\b/i.test(text);
  const clearCable = /\b(?:naweza|tunaweza|inawezekana|kuna njia ya)\s+(?:ku)?(?:pitisha|vuta|pitia na)\s+(?:waya|kebo|nyaya)\b|\b(?:can|able to)\s+(?:run|route)\s+(?:a |the )?(?:cable|wire)\b/i.test(text);
  if (pending?.checking === 'cable' && (acknowledgement || no || blockedCable || clearCable)) return { body: no || blockedCable ? say(
    'Kama huwezi kupitisha waya, angalia mesh inayooana na vifaa vyako. Weka kifaa cha pili mahali ambapo bado kinapata mawimbi mazuri kutoka kifaa cha kwanza.',
    'Without a cable route, consider a mesh system compatible with your hardware. Place the second unit where it still receives a strong signal from the first.') : say(
    'Basi unaweza kuunganisha access point kwa waya kwenye router uliyonayo. Chagua AP ya ndani au ya nje kulingana na mahali pa kuifunga.',
    'Then you can wire an access point to your existing router. Choose an indoor or outdoor AP to suit the mounting location.') };
  if (!requested && !(pending && !cableWords.test(text) && (acknowledgement || statedDistance || layout || wholeArea))) return;
  if (wholeArea) return { body: say(
    'Kwa Wi-Fi kwenye eneo lote, panga access point karibu na sehemu ambazo watu watatumia simu. Gawa eneo kulingana na kuta, miti na uwepo wa umeme. Umbali pekee hautoshi kukadiria idadi ya AP.',
    'For Wi-Fi throughout the area, plan access points near the places people will use their phones. Divide the site around walls, trees and power availability. Distance alone cannot determine the AP count.') };
  if (distance && distance >= 1000 && !layout) return { body: say(
    `Kwa kilomita ${distance / 1000}, nataka kujua kama unaunganisha maeneo mawili au unahitaji simu zipate Wi-Fi katika eneo lote. Kuunganisha maeneo mawili kunaweza kuhitaji kiungo cha *point-to-point*. Kusambaza Wi-Fi katika eneo lote kunahitaji kupanga AP karibu na watumiaji.`,
    `At ${distance / 1000} km, are you linking two locations or providing phone Wi-Fi throughout the area? A link between two locations may need a *point-to-point* bridge. For coverage throughout the area, plan APs near the users.`), pending: { distance } };
  if (layout && separateBuilding) return { body: say(
    'Kwa jengo lingine, ikiwa hakuna njia ya kupitisha waya, angalia vifaa vya kiungo cha *point-to-point*. Kiungo kinaleta mtandao kwenye jengo la pili, halafu access point huko inatoa Wi-Fi kwa watumiaji. Je, ukiwa mahali pa kuweka kifaa kwenye jengo la kwanza, unaona la pili bila kizuizi?',
    'For a separate building with no cable route, consider a *point-to-point* bridge. It brings the network to the second building, where an access point provides Wi-Fi. Is there clear line of sight between the two mounting points?'), pending: { distance, checking: 'line_of_sight' as const } };
  if (layout && sameBuilding) return { body: say(
    'Kwa jengo moja, ningependekeza *access point (AP)* kwenye sehemu yenye mawimbi dhaifu, ikiunganishwa kwa waya kwenye router uliyonayo. Mpangilio wa kuta na sakafu utaamua mahali pa kuiweka. Una njia ya kupitisha waya hadi hapo?',
    'For one building, I’d add an *access point (AP)* near the weak spot and wire it to your existing router. Walls and floors will determine the best position. Can you run a cable to that spot?'), pending: { distance, checking: 'cable' as const } };
  const question = distance ? say(`Kwa mita ${distance}, hiyo ni sehemu ya jengo hilohilo au jengo lingine?`,
    `At ${distance} m, is the target in the same building or a separate one?`) : say(
    'Sehemu unayotaka kufikisha Wi-Fi iko umbali wa takribani mita ngapi kutoka kwenye router?',
    'Roughly how far is the spot you want to cover from the router?');
  const advice = requested ? say('Kwa sehemu yenye Wi-Fi dhaifu, mara nyingi unaweza kuongeza *access point (AP)* kwenye router uliyonayo. Jengo tofauti linaweza kuhitaji kiungo kati ya majengo.',
    'For a weak spot, you can often add an *access point (AP)* to the router you already have. A separate building may need a link between the buildings.') + '\n\n' : '';
  return { body: advice + question, pending: { distance } };
}

export function cleanSpecs(text?: string | null) {
  return (text ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
}

/** Only a distance explicitly described as wireless coverage qualifies. */
export function coverageOf(text?: string | null) {
  const match = /\b(?:cover(?:age|ing|s)?|range|radius|reach(?:es)?|umbali|inafikia)\b[^.;\d]{0,32}(?:mita\s+)?(\d{1,5})(?:\s*(?:[-–]|to|hadi)\s*(\d{1,5}))?\s*(metres?|meters?|mtr|mita|m)?(?![a-z0-9²])/i.exec(cleanSpecs(text));
  if (!match || (!match[3] && !/mita\s+\d/i.test(match[0]))) return undefined;
  const low = Number(match[1]), high = Number(match[2] ?? match[1]);
  if (!low || high < low) return undefined;
  return { low, high };
}

export function optionOf(item: { id: string; name: string; sku?: string; description?: string | null;
  price?: { amount: number; currency: string } }): Option {
  return { id: item.id, name: item.name, sku: item.sku, price: item.price && money(item.price),
    coverage: coverageOf(item.description)?.high };
}

export function optionLine(item: Option, say: Say) {
  return `• ${item.name}${item.price ? ' — ' + item.price : ''}`
    + (item.coverage ? say(` · hadi mita ${item.coverage}`, ` · up to ${item.coverage} m`) : '');
}

export function listedChoice(text: string, memory: Memory) {
  const normalized = text.trim().toLowerCase().replace(/[.?!]+$/, '');
  const listed = memory.productOptions ?? [];
  const exact = listed.find(item => [item.name, item.sku].some(value => value?.toLowerCase() === normalized));
  if (exact) return exact;
  const index = listedPosition(text);
  if (!index) return;
  const id = (memory.lastOptionIds ?? listed.map(item => item.id))[index - 1];
  return listed.find(item => item.id === id);
}

export function listedPosition(text: string) {
  const normalized = text.trim().toLowerCase().replace(/[.?!]+$/, '').replace(/\s+/g, ' ');
  const ordinal = /^(?:(?:bei ya|picha ya|naomba|nataka|nipe|price of|show me)\s+)?(?:namba|number|option|modeli?|chaguo|ile|hiyo|hicho|kile|cha|the)\s+(?:(?:ya|la|cha)\s+)?(\d{1,2}|kwanza|pili|tatu|nne|tano|sita|first|second|third|fourth|fifth|sixth)(?:\s+(?:one|je|ni bei gani|bei gani|mkuu))?$/.exec(normalized)?.[1];
  if (!ordinal) return;
  return Number(ordinal) || ['kwanza', 'pili', 'tatu', 'nne', 'tano', 'sita'].indexOf(ordinal) + 1
    || ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].indexOf(ordinal) + 1;
}

export function listedPositions(text: string, shownCount: number) {
  const normalized = text.trim().replace(/[.!?]+$/, '').trim();
  if (shownCount === 2 && /^(?:both(?: of them)?|zote mbili|vyote viwili)$/i.test(normalized)) return [1, 2];
  if (!/^(?:(?:both|options?|numbers?|namba|chaguo|zote)\s+)?\d{1,2}(?:(?:\s+(?:and|na)\s+|\s*[,/&]\s*)\d{1,2})+$/i.test(normalized)) return [];
  return [...new Set(normalized.match(/\d+/g)!.map(Number))];
}

export function listedCapabilityQuestion(text: string) {
  const question = text.trim().replace(/^(?:je|does|is|can)\s+/i, '');
  const howFar = /^how far (?:can|does) (.+?) (?:reach|cover)\b/i.exec(question);
  if (howFar) return { subject: howFar[1], kind: 'range' as const };
  const predicate = /\s+(?:(?<range>(?:inafika|inafikia|inaenda) (?:umbali gani|mita ngapi)|(?:range|coverage) (?:yake|ni gani))|(?<wifi>(?:ina(?:toa|weza kutoa)?|has|have|broadcasts?|supports?) (?:built[ -]in )?wi[ -]?fi(?: (?:ndani|yake))?)|(?<deployment>(?:inafaa|inaweza kutumika|izuri|works?|be used|suitable|for) (?:kwa |kutumika )?(?:ndani|nje|indoors?|outdoors?)))\b/i.exec(question);
  const subject = predicate && question.slice(0, predicate.index).replace(/^[, ]+|[, ]+$/g, '');
  const kind = predicate?.groups?.range ? 'range' : predicate?.groups?.wifi ? 'wifi' : 'deployment';
  if (subject) return { subject, kind } as const;
}

export async function recommendListedAccessPoint(client: PoolClient, shown: string[], memory: Memory, say: Say, brand?: RegExp) {
  const req = memory.requirements;
  const distance = req?.coverageMeters;
  if (!distance) return say('Kabla sijapendekeza modeli, unataka Wi-Fi ifike mita ngapi kutoka kwenye AP?',
    'Before I recommend a model, how far from the AP do you need Wi-Fi to reach?');
  const results = await Promise.allSettled(shown.slice(0, 6).map(id => readProduct(id)));
  const products = results.flatMap(result => result.status === 'fulfilled' &&
      result.value.stock.available !== false && result.value.stock.available_to_sell > 0 ? [result.value.product] : []);
  const specs = await specsForMany(products, client).catch(() => new Map());
  const ranked = products.flatMap(product => {
    const sheet = sheetFor(specs, product);
    const outdoor = sheet?.verified && sheet.deployment
      ? ['outdoor', 'both'].includes(sheet.deployment)
      : /\boutdoor\b/i.test(`${product.name} ${product.category ?? ''} ${cleanSpecs(product.description)}`);
    const reach = (sheet?.verified ? sheet.coverage_m : undefined) ?? coverageOf(product.description)?.high;
    if (!reach || reach < distance || (brand && !brand.test(`${product.name} ${product.brand ?? ''}`)) ||
        (req.environment === 'outdoor' && !outdoor) ||
        (req.environment === 'indoor' && sheet?.verified && sheet.deployment === 'outdoor') ||
        (memory.facts?.fleet === 'omada' && !/\beap[ -]?\d/i.test(product.name))) return [];
    return [{ product, reach }];
  }).sort((a, b) => a.product.price.amount - b.product.price.amount || b.reach - a.reach);
  const candidate = ranked[0];
  if (!candidate) return say(
    `Kwa mita ${distance}, sijathibitisha modeli iliyo stock kwenye orodha hii inayolingana na mahitaji yako. Tunaweza kuangalia chaguo nyingine au mpangilio wa AP zaidi ya moja.`,
    `For ${distance} m, I couldn’t verify an in-stock model from this list that fits your requirements. We can check other options or look at a multi-AP layout.`);
  const { product, reach } = candidate;
  const price = money(product.price);
  const budgetText = /^([\d,]+)(?:\s+(k|elfu|milioni|million))?$/i.exec(memory.facts?.budget ?? '');
  const budget = budgetText ? Number(budgetText[1].replaceAll(',', '')) *
    (/^m/i.test(budgetText[2] ?? '') ? 1_000_000 : budgetText[2] ? 1000 : 1) : undefined;
  const description = say(`*${product.name}* — ${price}. Ipo stock na ina umbali uliorekodiwa wa hadi mita ${reach}.`,
    `*${product.name}* — ${price}. It is in stock and records a range of up to ${reach} m.`);
  const recommendation = product.price.currency === 'TZS' && budget !== undefined && product.price.amount > budget
    ? say(`Hakuna chaguo lililothibitishwa ndani ya bajeti hiyo kwa mita ${distance}. Hii ndiyo modeli ya bei ya chini inayolingana kwa vipimo kwenye orodha:`,
      `I couldn’t verify an option within that budget for ${distance} m. This is the lowest-priced recorded match on your list:`)
    : say(`Kwa mita ${distance}, ningependekeza hii. Ndiyo ya bei ya chini kwenye orodha inayolingana kwa vipimo:`,
      `For ${distance} m, I’d recommend this one. It’s the lowest-priced option on your list that meets the recorded requirements:`);
  return [recommendation, description, say('Umbali wa vitendo hutegemea vizuizi na mahali pa kufunga AP.',
    'Actual range depends on obstacles and where the AP is mounted.')].join('\n');
}

async function verifiedSheets(client: PoolClient, items: Item[]) {
  const keys = [...new Set(items.flatMap(specKeys))];
  if (!keys.length) return new Map<string, DeviceSpec>();
  const { rows } = await client.query<DeviceSpec>('SELECT * FROM device_specs WHERE verified AND model_key=ANY($1)', [keys]);
  return new Map(rows.map(sheet => [sheet.model_key, sheet]));
}

const meshMention = /\bmesh(?:ing)?\b/i;
export function mentionsMesh(text: string) {
  return meshMention.test(text);
}

function meshDocumented(item: Item, sheet?: DeviceSpec) {
  const text = cleanSpecs([item.description, sheet?.notes].filter(Boolean).join(' '));
  return meshMention.test(text) && !/\b(no|not|without|unsupported|hakuna|haina|haisaidii|haitumii|haikubali)\b[^.;]{0,40}\bmesh|\bmesh\b[^.;]{0,15}\b(no|unsupported|haipo|not supported|optional|requires verification)\b/i.test(text);
}

function nextQuestion(memory: Memory, say: Say, hasModels: boolean) {
  const req = memory.requirements ?? {};
  if (!req.coverageMeters) return say('Unataka Wi-Fi ifike umbali wa mita ngapi kutoka kwenye AP?', 'How far from the AP do you need Wi-Fi to reach?');
  if (!req.obstacles) return say('Eneo hilo ni la wazi au kuna vizuizi kama kuta na miti?', 'Is that area open, or are there walls or trees in the way?');
  if (!req.users) return say('Unatarajia watu wangapi watumie Wi-Fi kwa wakati mmoja?', 'How many people will use Wi-Fi at the same time?');
  return hasModels ? say('Ungependa nikague stock ya modeli ipi?', 'Which model would you like me to check for stock?')
    : say('Ungependa nikuunganishe na mhudumu akusaidie kukagua eneo na vifaa?', 'Would you like a team member to help check the site and equipment?');
}

/** Use live catalog prices and one batch of verified datasheets for the whole shortlist. */
export async function offerModels(client: PoolClient, query: string, memory: Memory, say: Say,
  planning?: Memory['planning'], more = false) {
  const req = planning ? memory.requirements ?? {} : {};
  const paragraphs: string[] = [];
  if (planning === 'mesh' && !more) {
    paragraphs.push(say('Kwa mesh, unahitaji router yenye intaneti na AP zinazokubali kufanya mesh pamoja. Unganisha AP ya kwanza kwenye router kwa waya. AP ya pili inahitaji umeme na sehemu inayopokea signal nzuri kutoka ya kwanza.',
      'For mesh, you need an internet router and APs that can form a mesh together. Wire the first AP to the router. The second needs power and a spot where it still receives a good signal from the first.'));
  }
  const { items } = await searchProducts(query, 60);
  const equipment = items.filter(item => item.type !== 'Service' && item.available !== false && item.available_to_sell !== 0);
  const sheets = planning ? await verifiedSheets(client, equipment) : new Map<string, DeviceSpec>();
  const models = equipment.flatMap(item => {
    const sheet = specKeys(item).map(key => sheets.get(key)).find(Boolean);
    if (planning === 'mesh' && !meshDocumented(item, sheet)) return [];
    if (req.environment && req.environment !== 'mixed' && sheet?.deployment && sheet.deployment !== 'both' && sheet.deployment !== req.environment) return [];
    const option = optionOf(item);
    if (sheet?.coverage_m) option.coverage = sheet.coverage_m;
    return [{ option, users: sheet?.users }];
  });
  const qualified = models.filter(({ option, users }) =>
    (!req.coverageMeters || (option.coverage ?? 0) >= req.coverageMeters)
    && (!req.users || (users ?? 0) >= req.users));
  const hasRequirements = Boolean(req.coverageMeters || req.users);
  const candidates = hasRequirements && qualified.length ? qualified : models;
  const prior = more ? (memory.productOptions ?? []) : [];
  const seen = new Set(prior.map(item => item.id));
  const page = candidates.filter(({ option }) => !seen.has(option.id)).slice(0, 6);
  if (more && !page.length) {
    return say(`Sijapata modeli nyingine za ${query} kwenye matokeo haya. Unatafuta modeli gani hasa?`,
      `I couldn’t find any further ${query} models in these results. Which model did you have in mind?`);
  }
  const preferences = [req.coverageMeters && say(`mita ${req.coverageMeters}`, `${req.coverageMeters} m`),
    req.users && say(`watumiaji ${req.users} kwa pamoja`, `${req.users} concurrent users`),
    req.obstacles === 'obstructed' && say('eneo lenye vizuizi', 'an obstructed site'),
    req.obstacles === 'open' && say('eneo la wazi', 'an open site')].filter(Boolean).join(', ');
  if (page.length) {
    const lead = more ? say('Hizi ni model zingine kwenye katalogi', 'Here are more models from the catalog')
      : hasRequirements && qualified.length ? say(`Kwa ${preferences}, hivi ni vifaa vya kuanzia kulingana na vipimo vilivyorekodiwa`,
        `For ${preferences}, these are candidates based on recorded specifications`)
      : say('Hizi ni baadhi ya modeli kwenye katalogi', 'Here are models from the catalog');
    paragraphs.push(lead + '\n' + page.map(({ option, users }) => optionLine(option, say)
      + (req.users && users ? say(` · hadi watumiaji ${users}`, ` · up to ${users} users`) : '')).join('\n'));
  }
  if (planning) {
    if (!page.length && planning === 'mesh') {
      paragraphs.push(say('Bado sijapata modeli yenye mesh iliyothibitishwa kwenye maelezo ya vifaa nilivyokagua.',
        'I couldn’t verify mesh support for the models I checked.'));
    } else if (!page.length) {
      paragraphs.push(say('Sijapata kifaa kinacholingana kwenye katalogi.', 'I couldn’t find a matching device in the catalog.'));
    }
    if (hasRequirements && !qualified.length) {
      const highest = Math.max(0, ...models.map(({ option }) => option.coverage ?? 0));
      paragraphs.push(req.coverageMeters && highest && highest < req.coverageMeters
        ? say(`Kwenye orodha hii coverage inayotajwa ni hadi mita ${highest}. Kwa mita ${req.coverageMeters}, huenda ukahitaji AP zaidi ya moja.`,
          `The highest stated range here is ${highest} m. Covering ${req.coverageMeters} m may need more than one AP.`)
        : say(`Kwa ${preferences}, sijapata vipimo vinavyothibitisha kwamba kifaa kimoja kinatosha.`,
          `For ${preferences}, I couldn’t verify that one device meets the stated requirements.`));
    } else if (req.coverageMeters) {
      paragraphs.push(say('Umbali kwenye vipimo ni wa eneo la wazi. Kuta, miti na mahali pa kuweka AP huathiri signal.',
        'Range figures assume open space. Walls, trees and AP placement affect the signal.'));
    }
    paragraphs.push(nextQuestion(memory, say, Boolean(page.length && qualified.length)));
  } else if (page.length) {
    paragraphs.push(say('Ungependa maelezo ya modeli ipi?', 'Which model would you like details about?'));
  } else {
    paragraphs.push(say(`Sijapata modeli za ${query} kwenye katalogi. Una jina la modeli au SKU?`,
      `I couldn’t find a ${query} model in the catalog. Do you have a model name or SKU?`));
  }
  memory.productOptions = [...prior, ...page.map(({ option }) => option)];
  memory.lastOptionIds = page.map(({ option }) => option.id);
  memory.optionQuery = query;
  memory.planning = planning;
  delete memory.awaitingService;
  delete memory.product;
  delete memory.lastQuote;
  delete memory.quoteFor;
  return paragraphs.join('\n\n');
}
