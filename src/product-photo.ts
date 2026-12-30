import { spawn } from 'node:child_process';
import sharp from 'sharp';
import { catalog, money, readProduct, requestedBrand, searchProducts } from './pos.js';
import type { Conversation } from './store.js';
import type { Outcome } from './assistant.js';
import { understandImage, type UnderstoodImage } from './brain.js';
import { symptomOf, systemFrom, systemLabel } from './customer-text.js';
import { firstSupportStep } from './support.js';

export interface ProductPhotoContext { model?: string; source?: 'customer' }
export type ReplyPhoto = { base64: string; mimetype: string; mediaId?: string };
export type IncomingPhoto = ReplyPhoto | { count: number; images?: ReplyPhoto[] };
type DeviceIdentification = NonNullable<Conversation['memory']['deviceIdentification']>;
type SupportIntake = NonNullable<Conversation['memory']['support']>;
type FleetSnapshot = NonNullable<SupportIntake['fleetSnapshot']>;
type Say = (sw: string, en: string) => string;

const paymentGateway = /\b(?:payment gateways?|payment providers?|mtoa huduma wa malipo)\b/i;

export function asksPaymentGatewayRole(text: string, referringToScreenshot = false) {
  const explanation = /\b(?:maana|maan|nini|kazi gani|kuelewa|ina(?:husika|husik|fanya kazi)|inausik\w*|inasaidia|what|mean|why|how (?:does|is))\b/i;
  if (!explanation.test(text) || /\b(?:bei|fee|price|cost|charges?|balance|salio|hitilafu|error|failed|wapi|where)\b/i.test(text)) return false;
  return paymentGateway.test(text) || (referringToScreenshot &&
    /\b(?:sehemu|sehm|section|hii|hiyo|iyo|picha|this|that)\b/i.test(text));
}

export function paymentGatewayRole(say: Say, referringToScreenshot = false) {
  return say(
    '*Payment gateway* ni huduma inayochakata malipo. Mteja akichagua kifurushi, gateway hupokea ombi la malipo kupitia njia iliyounganishwa, kama mobile money, na kurudisha hali ya muamala kwenye mfumo.',
    'A *payment gateway* processes payments. When a customer selects a Wi-Fi package, it sends the payment request through a connected method such as mobile money and returns the transaction status.') +
    (referringToScreenshot ? say(' Ukurasa huu unahusu kuchagua au kuongeza njia hiyo ya malipo.',
      ' This screen is for choosing or adding a way to accept those payments.') : '');
}

export const paymentSettingsInReply = (text: string) => paymentGateway.test(text) && /\b(?:picha|screenshot)\b/i.test(text);

export function isPaymentSettingsImage(read: UnderstoodImage) {
  return read.kind === 'payment_settings' || (['pricing', 'other'].includes(read.kind) &&
    (paymentGateway.test(read.summary) || /\b(?:mobile.money providers?|orodha ya njia za malipo)\b/i.test(read.summary)));
}

const trafficAlertTitle = /\b(?:heavy\s+data\s+use|possible\s+hotspot\s+sharing)\b/i;

export function trafficAlertQuestion(text: string) {
  if (!trafficAlertTitle.test(text) || /\b(?:invoice|bei gani|price|stock|ninunue|buy|lub[ -]?fy)\b/i.test(text)) return false;
  return /\b(?:msg|message|ujumbe|arifa|alert|notification|wote[ -]?fy|ss[ -]?domada)\b/i.test(text) ||
    /^(?:heavy\s+data\s+use|possible\s+hotspot\s+sharing)$/i.test(text.trim().replace(/^[\s"“]+|[\s"”?.!]+$/g, ''));
}

export function trafficAlertGuidance(say: Say, text = '') {
  if (/\b(?:niandikie|naomba uniandikie|nitengenezee|draft|write (?:a |me a )?)\b/i.test(text) && /\b(?:mteja|customer|guest)\b/i.test(text)) {
    return say('Habari, tumeona matumizi makubwa ya data kwenye muunganisho wako wa Wi-Fi. Je, ulikuwa unapakua faili kubwa, unaangalia video au unashiriki muunganisho na kifaa kingine? Taarifa yako itatusaidia kuelewa matumizi hayo.',
      'Hi, we noticed high data usage on your Wi-Fi connection. Were you downloading a large file, watching video, or sharing the connection with another device? Your reply will help us understand the usage.');
  }
  return say(
    'Arifa ya *Heavy data use* kwenye WoteFy huonyesha kuwa matumizi ya Wi-Fi yana viashiria vya uwezekano wa kushiriki hotspot. Video au kupakua faili kubwa pia kunaweza kuongeza matumizi. Alama iliyo kwenye arifa ni jumla ya viashiria.',
    'WoteFy’s *Heavy data use* alert means the Wi-Fi traffic showed signs of possible hotspot sharing. Video and large downloads can also drive heavy usage. The score adds up the indicators.') + '\n\n' + say(
    'Fungua *Live clients*, chagua mteja aliye kwenye arifa na kagua viashiria pamoja na matumizi yake kabla ya kuamua kumzuia.',
    'Open *Live clients*, find the client shown in the alert, and review the indicators and usage before deciding whether to block them.');
}

export function trafficAlertFollowUp(text: string, previousReply: string, say: Say) {
  if (!trafficAlertTitle.test(previousReply) || !/\bLive clients\b/i.test(previousReply)) return;
  if (/\b(?:kuna\s*)?(?:madhara|athari|hasara|hatari|risks?|harm|consequences?)\b|\b(?:nisipomzuia|nisipomblock|if i do not block|if i don.t block)\b/i.test(text) &&
      !/\b(?:kununua|bei|price|router|umeme|betri|battery|invoice)\b/i.test(text)) {
    return say('Si lazima umzuie kwa arifa hiyo pekee. Matumizi makubwa yanaweza kupunguza kasi kwa wengine kama uwezo wa mtandao umejaa. Kwenye *Live clients*, linganisha matumizi yake na kasi wanayopata wengine. Arifa peke yake haithibitishi kuwa anasambaza Wi-Fi.',
      'You don’t need to block someone based on this alert alone. Heavy usage can slow others down if the connection is saturated. Compare their usage in *Live clients* with other guests’ speeds. The alert alone does not prove sharing.');
  }
  if (/^(?:sawa[, ]+|so[, ]+|je[, ]+)?(?:ni(?:mu?)?\s*(?:block|zuie)|should i block (?:them|the client|this device))(?:\s+(?:mteja|huyu|huyo|hapo|mkuu|sasa))?[.!? ]*$/i.test(text.trim())) {
    return say('Kagua kwanza viashiria kwenye *Live clients* na uthibitishe kifaa kinachohusika. Ukiona kinakiuka masharti ya mtandao wako, unaweza kuamua kukizuia kulingana na masharti hayo.',
      'First check the indicators under *Live clients* and confirm which device is involved. If it violates your network rules, decide whether to block it under those rules.');
  }
}

export function supportScreenFromText(text: string | undefined): UnderstoodImage | undefined {
  const error = errorFromScreenText(text);
  if (error || !text) return error;
  const line = text.replace(/\s+/g, ' ');
  if (trafficAlertTitle.test(line) && /\b(?:sharing indicators|possible hotspot sharing|live clients)\b/i.test(line)) {
    return { kind: 'traffic_alert', screenSystem: 'wotefy', summary: '', brand: '', model: '', confidence: 1 };
  }
  if (/\b(?:add (?:a )?gateway|configure (?:a )?gateway|payment gateways?|payment providers?)\b/i.test(line) &&
      /\b(?:snippe|anypay|m[ -]?pesa|mobile money|credentials?|minimum|configured|configure)\b/i.test(line)) {
    return { kind: 'payment_settings', summary: '', brand: '', model: '', confidence: 1 };
  }
}

export function deviceLabelLocation(say: Say) {
  return say(
    'Angalia stika iliyo chini au nyuma ya kifaa, karibu na sehemu za kuchomeka waya. Tafuta maandishi “Model” au “Model No.”. Unaweza kuniandikia yaliyoandikwa hapo au kutuma picha ya sehemu hiyo ukiwa umeficha nenosiri na QR.',
    'Look for the sticker underneath or on the back of the device, near its ports. Find the line marked “Model” or “Model No.”. Type that line or send a photo of it with any password and QR code covered.');
}

export function deviceIdentificationFromReply(reply: string): DeviceIdentification | undefined {
  if (!/\b(?:modeli?|brand|chapa)\b/i.test(reply) ||
      !/\b(?:lebo|label|unatumia|do you use|using|of your device)\b/i.test(reply) || !/\?/.test(reply)) return;
  return { purpose: /\b(?:bei na stock|price and stock|price and availability|bei sahihi|right price)\b/i.test(reply) ? 'catalog' : 'help' };
}

export function asksWhereOnDevice(text: string) {
  return /^(?:wapi?|where)(?:\s+(?:tena|ten|exactly|again|hapo|mkuu|please))?[?!. ]*$/i.test(text.trim()) ||
    /\b(?:lebo|stika|label|modeli?|model no)\b.{0,35}\b(?:wapi|wap|where|sehemu ipi)\b|\b(?:wapi|wap|where|sehemu ipi)\b.{0,35}\b(?:lebo|stika|label|modeli?|model no)\b/i.test(text);
}

export function asksModelInSettings(text: string) {
  const settings = /\b(?:app|application|settings|mipangilio|dashboard|controller)\b/i.test(text);
  const find = /\b(?:wapi|naiona(?:je)?|naipata(?:je)?|kuiona|kuipata|where|find|locate|see|check)\b/i.test(text);
  return settings && find && /\b(?:modeli?|lebo|stika|label|boksi|box|naiona|naipata|it)\b/i.test(text);
}

export function modelInSettings(say: Say) {
  return say(
    'Kama kifaa kiko kwenye Omada Controller, fungua *Devices*, chagua kifaa hicho na angalia sehemu ya *Model*. Kwa app nyingine, fungua taarifa za kifaa kwenye orodha ya vifaa. Ukiiona *Model* au *Model No.*, niandikie ilivyo.',
    'If the device is managed in Omada Controller, open *Devices*, select it, and look for *Model*. In another app, open the device details. If you see *Model* or *Model No.*, type what it says.');
}

const speedClass = /\b(?:(?:AC|AXE?|BE|N)[ -]?\d{2,5}|WI[ -]?FI[ -]?(?:6E|[4-7]))\b/i;
export function wifiSpeedClassOnLabel(text?: string) {
  return text?.match(speedClass)?.[0];
}

export function isWifiSpeedClass(text: string) {
  const value = text.trim();
  return wifiSpeedClassOnLabel(value) === value;
}

export function identifiedDeviceReply(
  device: ProductPhotoContext, memory: Conversation['memory'], say: Say,
): Outcome {
  const identification: DeviceIdentification = { purpose: 'help', ...memory.deviceIdentification };
  const raw = device.model?.trim();
  const model = raw && /^[\p{L}\p{N} .()/-]{2,48}$/u.test(raw) && /\d/.test(raw) &&
    /[a-z]/i.test(raw) && !isWifiSpeedClass(raw) ? raw : undefined;
  memory = { ...memory, deviceIdentification: { ...identification, model: model ?? identification.model } };
  if (!model) {
    const observed = raw && isWifiSpeedClass(raw)
      ? say(`${raw} kwa kawaida ni daraja la Wi-Fi. `, `${raw} usually indicates a Wi-Fi class. `)
      : '';
    return { memory, body: observed + deviceLabelLocation(say) };
  }
  return { memory, body: say(
    `Modeli uliyoonyesha ni ${model}. Unahitaji msaada wa kuunganisha kifaa, kukiweka kwenye WoteFy au LubFy, au kukagua tatizo lililopo?`,
    `The model shown is ${model}. Do you need help connecting it, setting it up with WoteFy or LubFy, or troubleshooting an issue?`) };
}

const key = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
const family = /\b(?:(?:RG[ -]?)?RAP[ -]?\d{2,5}(?:PRO)?(?:[ -](?:OD|G))?|CF[ -]?WA[ -]?\d{2,5}|(?:EAP|WR|AP|RB|CCR|CRS|ER)[ -]?\d{2,5}[A-Z0-9]*(?:-(?:HD|OUTDOOR|AX|PRO))?|HAP[ -]+(?:AX[ -]?(?:[2-3]|LITE)|AC(?:[ -]?(?:[2-3]|LITE))?|LITE)|ARCHER[ -]+(?:AXE?|BE|C)[ -]?\d{1,5}[A-Z0-9]*)\b/gi;

export function labelModel(text: string) {
  const codes = new Map<string, string>();
  for (const match of text.matchAll(family)) codes.set(key(match[0]), match[0].toUpperCase());
  return codes.size === 1 ? [...codes.values()][0] : undefined;
}

export async function readLabel(bytes: Buffer) {
  const image = await sharp(bytes, { limitInputPixels: 24_000_000 }).rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).grayscale().png().toBuffer();
  // Pipe both ways. No receipt or device photo is written to disk or sent to an AI service.
  return new Promise<string>((resolve, reject) => {
    const ocr = spawn('tesseract', ['stdin', 'stdout', '-l', 'eng', '--psm', '11'], {
      stdio: ['pipe', 'pipe', 'ignore'], timeout: 5000, killSignal: 'SIGKILL',
      env: { ...process.env, OMP_THREAD_LIMIT: '1' },
    });
    let output = '';
    ocr.stdout.setEncoding('utf8');
    ocr.stdout.on('data', (chunk: string) => {
      output += chunk;
      if (output.length > 16000) ocr.kill('SIGKILL');
    });
    ocr.on('error', reject);
    ocr.on('close', code => code === 0 ? resolve(output) : reject(new Error('Unreadable label')));
    ocr.stdin.on('error', () => undefined);
    ocr.stdin.end(image);
  });
}

const refersToPhoto = /\b(hii|hiki|hiyo|hicho|hili|kwenu|hapo|bei|mnauza|mnayo|inapatikana|stock|available|availability|this|that|price|sell|cost)\b/i;
const privateOrSupport = /\b(malipo|lipa|nimelipa|risiti|muamala|receipt|paid|payment|support|tatizo|error|haifanyi|haifunguki)\b/i;

export function photoInquiry(newest: string, stage: Conversation['stage'], identifying = false) {
  if (asksPaymentGatewayRole(newest)) return true;
  if (privateOrSupport.test(newest) || (!identifying && labelModel(newest))) return false;
  const caption = newest.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim();
  if (!caption) return !['ready_to_pay', 'payment_reported', 'paid'].includes(stage);
  return identifying || refersToPhoto.test(caption);
}

export function supportPhotoInquiry(text: string, memory: Conversation['memory']) {
  if (/\b(?:risiti|receipt|nimelipa|nimeshalipa|payment sent|bei|price|stock|nunua)\b/i.test(text)) return false;
  if (memory.support?.waitingFor === 'check') return false;
  return Boolean(memory.support) ||
    symptomOf(text) === 'voucher_stage_unknown' ||
    /\b(?:haifunguki|inagoma|imegoma|imekwama|error|hitilafu|tatizo|shida|(?:can.t|cannot) log ?in|not working)\b/i.test(text);
}

export function reportedGuestConnection(caption: string, memory: Conversation['memory'], say: Say, evidenceMediaId?: string): Outcome | undefined {
  if (symptomOf(caption) !== 'voucher_stage_unknown') return;
  const support: SupportIntake = {
    ...memory.support,
    system: systemFrom(caption) || memory.support?.system || memory.systemInUse,
    problem: caption.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim().slice(0, 500),
    evidenceMediaId: evidenceMediaId ?? memory.support?.evidenceMediaId,
  };
  const step = support.system && firstSupportStep(support, say);
  support.waitingFor = step ? 'check' : 'system';
  support.checkInstruction = step || undefined;
  return { memory: { ...memory, support }, body: say(
    'Nimeelewa hitilafu inatokea unapojaribu kumuunganisha mteja.',
    'I understand the error comes up when you try to connect a customer.') + ' ' + (step || say(
    'Unatumia WoteFy au LubFy?',
    'Are you using WoteFy or LubFy?')) };
}

export function fleetSnapshotReference(text: string) {
  return /\bfleet\s+(?:snapsh(?:ot|ort)|shapshort)\b/i.test(text);
}

export function referencesImageContext(text: string) {
  const reference = text.replace(/\b(?:siku|wiki|mwezi|miezi|saa|dakika)(?:\s+ya\s+\w+)?\s+hii\b/gi, '');
  return asksImageMeaning(reference) || usingPicturedItem(reference) || fleetSnapshotReference(reference) || /\b(?:hii|hiki|hiyo|huyu|this|that)\b/i.test(reference) ||
    /\b(?:kwenye|katika|on|in)\s+(?:(?:the|that)\s+)?(?:picha|screenshot|photo)\b/i.test(text) ||
    /\b(?:picha (?:io|iyo|ile|niliyotuma)|(?:screenshot|photo) i sent)\b/i.test(text) ||
    /\b(?:nabonyeza|bonyeza|tap|click)\b.{0,25}\b(?:hapo|apo|there)\b/i.test(text);
}

export function connectionStatusScreen(text: string | undefined, say: Say) {
  const line = text?.replace(/\s+/g, ' ');
  if (!line || !/\bsignal\b/i.test(line) || !/\b(?:bind|risk|devices?|access points?)\b/i.test(line) ||
      /\b(?:payment|withdrawal|invoice|receipt|malipo|muamala)\b/i.test(line)) return;
  const connected = /\bconnected\s*\(\s*(\d{1,4})\s*\)/i.exec(line)?.[1];
  const pending = /\bpending\s*\(\s*(\d{1,4})\s*\)/i.exec(line)?.[1];
  if (!connected || !pending || !Number(pending)) return;
  return say(
    `Picha inaonyesha *Connected (${connected})* na *Pending (${pending})*. Pending ina maana kuna hatua bado haijakamilika. Picha hii pekee haionyeshi sababu. Ukifungua *Pending*, unaona ujumbe gani? Ficha taarifa za kuingia.`,
    `The screenshot shows *Connected (${connected})* and *Pending (${pending})*. Pending means a step is incomplete. This view alone doesn’t show why. What message appears when you open *Pending*? Keep login details private.`);
}

export function asksImageMeaning(text: string) {
  const caption = text.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim();
  if (/^(?:(?:hii|hili|hiyo|hilo|hivi|tatizo hili|hali hii)\s+)?(?:ina(?:sababishwa|tokana)|lina(?:sababishwa|tokana)|husababishwa)\s+na\s*nin[i]?(?:\s+(?:mkuu|kaka))?[.!? ]*$/i.test(caption) ||
      /^(?:what(?:'s| is)? caus(?:es|ing|ed) (?:this|that)|why (?:is this happening|does this happen))[.!? ]*$/i.test(caption)) return true;
  // The unnamed object is supplied by the attachment. A named question
  // such as "Wi-Fi billing ina maana gani?" stays a text question.
  return /^(?:(?:ikiwa|ikiwa ni|ikionyesha|kama)\s+)?(?:hivi|hii|hiyo|hiki|hicho|hili|hilo|picha hii|kwenye picha)\s+(?:ina\s*maana gani|inamaanisha nini|inaonyesha nini|ni nini|ni kitu gani|inaeleza nini)(?:\s+(?:mkuu|kaka|boss|tafadhali))?[.!? ]*$/i.test(caption) ||
    /^(?:(?:ina\s*maana gani|inamaanisha nini|inaonyesha nini)|what (?:does (?:this|that|the (?:image|photo|screenshot)) (?:mean|show)|is (?:this|that)(?: showing)?))(?:\s+(?:mkuu|boss|please))?[.!? ]*$/i.test(caption);
}

export function referencedPhotoIds(latestInbound: readonly { id: string; kind: string; body: string; occurred_at: Date }[]) {
  const ids: string[] = [];
  let latestImageAt: number | undefined;
  for (const message of latestInbound) {
    if (message.kind === 'album') continue;
    if (message.kind !== 'image' || /\b(?:risiti|receipt|malipo|paid|nimelipa)\b/i.test(message.body)) break;
    const occurredAt = message.occurred_at.getTime();
    latestImageAt ??= occurredAt;
    // A later reference can arrive minutes after an album. Older uploads
    // should only be reused if they were sent together with its newest image.
    if (latestImageAt - occurredAt > 5_000) break;
    ids.push(message.id);
    if (ids.length === 3) break;
  }
  return ids;
}

export function isCaseScreenshot(text: string) {
  const caption = text.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim();
  if (/\b(?:risiti|receipt|nimelipa|nimeshalipa|payment sent|bei|price|stock|nunua|buy)\b/i.test(caption)) return false;
  return !caption || /\b(?:(?:hiyo|iyo|ile|hili|hilo) (?:ishu|issue|shida|tatizo)|(?:the )?same (?:issue|problem|error)|bado (?:hili )?(?:ni )?(?:tatizo|shida))\b/i.test(caption);
}

export function screenshotMediaId(photo?: IncomingPhoto) {
  if (!photo) return;
  return 'count' in photo ? photo.images?.find(image => image.mediaId)?.mediaId : photo.mediaId;
}

export async function printedModel(base64: string) {
  return readPhotoText(base64).then(text => text ? labelModel(text) : undefined);
}

export function readPhotoText(base64: string) {
  return readLabel(Buffer.from(base64, 'base64')).catch(() => undefined);
}

export function usingPicturedItem(text: string) {
  return /^(?:(?:na|ni(?:na)?|tu(?:na)?)tumia\s+(?:hii|hiyo|iyo|hiki|hicho|ile)|(?:hii|hiyo|iyo|hiki|hicho|ile)(?:\s+ndiyo)?\s+(?:ninayotumia|nayotumia)|(?:i am|i['’]m|we are) using (?:this|that)(?: one)?)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
}

export async function albumSupportScreen(images: ReplyPhoto[]) {
  const screens = (await Promise.all(images.slice(0, 3).map(async image => ({
    image, screen: supportScreenFromText(await readPhotoText(image.base64)),
  })))).flatMap(({ image, screen }) => screen ? [{ screen, mediaId: image.mediaId }] : []);
  const first = screens.find(({ screen }) => screen.screenSystem) ?? screens[0];
  if (first && screens.every(({ screen }) => screen.kind === first.screen.kind &&
      screen.screenProblem === first.screen.screenProblem && (!screen.screenSystem || screen.screenSystem === first.screen.screenSystem))) {
    return first;
  }
}

export function fleetSnapshotFromText(text?: string): FleetSnapshot | undefined {
  if (!text) return;
  const line = text.replace(/\s+/g, ' ');
  const fleet = fleetSnapshotReference(line);
  const hardware = /\b(?:APs?|access points?|Omada)\b/i.test(line);
  if (/\b(?:devices\s*(?:&|and)\s*aps|add (?:an? )?ap by mac)\b/i.test(line) &&
      /^\s*(?:no devices(?: match(?: this filter)?)?|hakuna vifaa)[.! ]*$/im.test(text)) return { emptyList: true };
  const summary = /\b(\d{1,4})\s*\/\s*(\d{1,4})\s+online\b/i.exec(line) ??
    (fleet ? /^\s*(\d{1,4})\s*\/\s*(\d{1,4})\s*$/m.exec(text) : null);
  if (summary && (fleet || hardware)) {
    const online = Number(summary[1]);
    const total = Number(summary[2]);
    if (online <= total) return { online, total };
    return;
  }
  const percent = /\b(\d{1,3})\s*%\s+online\s*[-·•]?\s*uptime\b/i.exec(line);
  if (percent && (fleet || hardware) && Number(percent[1]) <= 100) return { percent: Number(percent[1]) };
}

function checkEmptyDeviceList(say: Say) {
  return say(
    'Kwenye *Devices & APs*, chagua site yako, futa maandishi kwenye sehemu ya kutafuta kisha chagua *All*. Je, AP inaonekana hapo, au bado unaona *No devices*?',
    'Under *Devices & APs*, select your site, clear the search field, and choose *All*. Does your AP appear there, or does it still say *No devices*?');
}

export function fleetSnapshotReply(
  snapshot: FleetSnapshot, memory: Conversation['memory'], say: Say, caption: string, evidenceMediaId?: string,
): Outcome {
  const openCase = memory.handoffPending && memory.supportUpdate?.status !== 'resolved' ? memory.lastSupport : undefined;
  const system = systemFrom(caption) || memory.support?.system || memory.systemInUse || openCase?.system || undefined;
  const empty = snapshot.emptyList || snapshot.total === 0;
  const lead = empty ? say('Picha inaonyesha orodha tupu ya vifaa.', 'The screenshot shows an empty device list.')
    : snapshot.online !== undefined
    ? say(`Picha inaonyesha *${snapshot.online}/${snapshot.total} Online* kwenye muhtasari wa vifaa.`,
      `The screenshot shows *${snapshot.online}/${snapshot.total} Online* in the device summary.`)
    : say(`Picha inaonyesha *${snapshot.percent}% Online* kwenye muhtasari wa vifaa.`,
      `The screenshot shows *${snapshot.percent}% Online* in the device summary.`);
  const allOnline = snapshot.total !== undefined && snapshot.total > 0 && snapshot.online === snapshot.total;
  const next = empty ? checkEmptyDeviceList(say)
    : allOnline ? say(
      'Kwa picha hii vifaa vinaonekana Online. Unachokosa kuona ni kifaa kwenye orodha au simu za wateja zilizounganishwa?',
      'The devices show Online in this screenshot. Are you missing a device from the list or looking for connected customer phones?')
    : snapshot.total === undefined ? say(
      'Asilimia pekee haitoshi kujua hali ya AP fulani. Kwenye orodha ya vifaa, AP hiyo inaonekana, na hali yake ni ipi?',
      'The percentage alone doesn’t identify the status of a particular AP. Is the AP listed on the device page, and what status does it show?')
    : system === 'wotefy' ? say(
      'Ili kujua kinachotokea, fungua site hiyo kwenye *Omada Controller → Devices*. AP husika inaonyesha *Connected* au *Offline* huko?',
      'To narrow this down, open that site in *Omada Controller → Devices*. Does the affected AP show *Connected* or *Offline* there?')
    : say('Kwenye orodha ya vifaa, angalia hali ya kifaa hicho. Kifaa kinaonekana *Online*, *Offline* au *Pending*?',
      'Open the device list and check the affected device. Does it show *Online*, *Offline*, or *Pending*?');
  const problem = empty ? say('Orodha ya vifaa inaonyesha No devices', 'The device list shows No devices')
    : say('Hali ya access point kwenye Fleet snapshot', 'Access point status in Fleet snapshot');
  return { body: lead + '\n\n' + next, memory: { ...memory, support: {
    ...memory.support, appScope: undefined, system, problem, fleetSnapshot: snapshot, waitingFor: 'check',
    checkInstruction: next, evidenceMediaId: evidenceMediaId ?? memory.support?.evidenceMediaId,
  } } };
}

export function fleetSnapshotFollowUp(text: string, support: SupportIntake | undefined, say: Say) {
  if (!support?.fleetSnapshot || support.system !== 'wotefy') return;
  const { emptyList, total } = support.fleetSnapshot;
  if ((emptyList || total === 0) &&
      /^(?:naona\s+)?(?:nimeshindwa|sijaweza|siwezi)\s+kutoa[.! ]*$|^(?:i\s+)?(?:can.t|couldn.t) (?:get it out|take it off)[.! ]*$/i.test(text.trim())) return say(
    'Unamaanisha umeshindwa kufunga ujumbe wa usanidi, au unajaribu kutoa pesa? Niambie kitufe ulichobonyeza nikuelekeze.',
    'Do you mean you couldn’t close the setup message, or are you trying to withdraw money? Tell me which button you tapped so I can guide you.');
  const controller = text.split(/\b(?:lakini|ila|but|while)\b/i).find(part => /\b(?:omada|controller)\b/i.test(part));
  if (controller && !/\b(?:wapi|where|niangalie|how (?:do|can) i check)\b/i.test(text)) {
    const offline = /\b(?:offline|disconnected|haipo online|haijaunganishwa|not connected)\b/i.test(controller);
    const online = /\b(?:online|connected)\b/i.test(controller.replace(/\b(?:haipo online|not connected)\b/gi, ''));
    if (offline && !online) return say(
      'Kwa kuwa AP pia inaonekana *Offline* kwenye Omada, anza kwa kuangalia umeme wa AP na waya wa mtandao kwenye switch au PoE injector. Taa za power na link zinawaka?',
      'Since the AP also shows *Offline* in Omada, check its power and Ethernet connection at the switch or PoE injector. Are the power and link lights on?');
    if (online && !offline) return say(
      'Kama AP iko *Connected* kwenye Omada, hakikisha WoteFy imefungua site hiyo hiyo na rekodi ya AP ina MAC ileile. Kisha onyesha upya ukurasa wa *Devices*. Bado WoteFy inaonyesha AP haiko Online?',
      'If the AP is *Connected* in Omada, verify the same site is open in WoteFy and that the AP entry has the same MAC address. Refresh *Devices*. Does WoteFy still show the AP as not Online?');
  }
  if (fleetSnapshotReference(text) ||
      /\b(?:why|causes?|kwa nini|kwanini|sababu|mbona)\b/i.test(text) && /\b(?:APs?|app|access points?|online)\b/i.test(text)) {
    if (emptyList || total === 0) return checkEmptyDeviceList(say);
    if (total === undefined) return support.checkInstruction;
    return say(
      '*Fleet snapshot* inaonyesha idadi ya AP zilizo Online wakati huo. Ili kutambua chanzo, angalia AP hiyo kwenye *Omada Controller → Devices*. Huko inasoma *Connected* au *Offline*?',
      '*Fleet snapshot* shows how many APs are Online at that moment. To narrow down the cause, check that AP in *Omada Controller → Devices*. Does it show *Connected* or *Offline*?');
  }
}

export function portalPreviewControl(text?: string) {
  if (!text) return;
  const line = text.replace(/\s+/g, ' ');
  if (!/\bportal\b/i.test(line) || !/\b(?:kiungo|link|url|vifurushi|packages on portal|packages on this portal)\b/i.test(line)) return;
  const control = text.split(/\r?\n/).map(value => value.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
    .find(value => /^(?:hakiki|preview)$/i.test(value));
  return control && (/^hakiki$/i.test(control) ? 'Hakiki' : 'Preview');
}

export function withdrawalPendingScreen(text?: string) {
  if (!text) return false;
  const line = text.replace(/\s+/g, ' ');
  const pending = /\b(?:pending|inachakatwa|inasubiri)\b/i.test(line);
  const payoutSummary = /\b(?:you receive|utapokea)\b/i.test(line) &&
    /\b(?:total from wallet|wallet debit|jumla.*?wallet)\b/i.test(line) &&
    /\b(?:history|historia|submit request)\b/i.test(line);
  const payoutHistory = /\b(?:withdrawal history|payout history|historia ya kutoa (?:pesa|fedha))\b/i.test(line);
  return pending && (payoutSummary || payoutHistory);
}

export function withdrawalScreenDetails(text?: string, expectedStatus?: 'Pending' | 'Completed') {
  const lines = text?.split(/\r?\n/).map(line => line.trim()).filter(Boolean) ?? [];
  const historyStart = lines.findIndex(line => /^(?:(?:withdrawal|payout) )?history$|^historia(?: ya kutoa (?:pesa|fedha))?$/i.test(line));
  if (historyStart < 0 || !lines.slice(historyStart).some(line =>
    /\b(?:withdrawal|payout|kutoa (?:pesa|fedha))\b|\b(?:fee|ada)\s*:\s*(?:TZS|TSH|USD|KES|UGX)\s+\d/i.test(line))) return;

  const cards: Array<{ amount: string; dates: string[]; statuses: string[] }> = [];
  for (const line of lines.slice(historyStart + 1)) {
    const amount = /^(?:amount|kiasi)?\s*:?\s*((?:TZS|TSH|USD|KES|UGX)\s+\d+(?:[, ]\d{3})*(?:\.\d{1,2})?)$/i.exec(line)?.[1];
    if (amount) {
      cards.push({ amount, dates: [], statuses: [] });
      continue;
    }
    const card = cards.at(-1);
    if (!card) continue;
    const date = /^(?:(?:date|tarehe)\s*:?\s*)?(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.exec(line)?.[1];
    if (date) card.dates.push(date);
    const status = /^(pending|completed|processing|failed|rejected|cancell?ed)$/i.exec(line)?.[1];
    if (status) card.statuses.push(status.toLowerCase());
  }
  if (!cards.length || cards.some(card => card.dates.length !== 1 || card.statuses.length > 1)) return;
  const expected = expectedStatus?.toLowerCase();
  if (cards.length > 1 && (!expected || cards.some(card => card.statuses.length !== 1))) return;
  const matches = expected ? cards.filter(card => !card.statuses.length || card.statuses[0] === expected) : cards;
  if (matches.length !== 1) return;
  const { amount, dates: [date] } = matches[0];
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return;
  return `Tarehe ${date} · Kiasi ${amount}`;
}

export function controllerStatusReply(prompt: string | undefined, answer: string) {
  if (!prompt || !/Omada Controller.*(?:Online au Offline|Online or Offline)\?/i.test(prompt)) return;
  const status = /^(?:(?:ipo|iko|inaonyesha|inaonesha|it is|shows?)\s+)?(online|offline)[.! ]*$/i.exec(answer.trim())?.[1];
  if (!status) return;
  const en = prompt.includes('Online or Offline');
  if (status.toLowerCase() === 'online') return en
    ? 'The access point is visible to the Controller. Try opening the portal on another phone. Does it show the same connection error?'
    : 'Controller inaona access point. Jaribu kufungua ukurasa wa kuingia kwenye simu nyingine. Inaonyesha hitilafu ileile?';
  return en
    ? 'Check whether the access point has power and whether its network cable is connected. Are other access points on that site also offline?'
    : 'Angalia kama access point inapata umeme na waya wa mtandao umeunganishwa. Vifaa vingine vya site hiyo pia vinaonyesha Offline?';
}

export function controllerLossAdvice(raw: string, english: boolean) {
  const line = raw.replace(/\s+/g, ' ');
  if (!/\b(?:connection (?:to|with) (?:the )?omada controller (?:has been |is )?(?:lost|disconnected)|omada controller (?:is |was )?(?:unreachable|disconnected|offline)|lost connection to (?:the )?omada controller)\b/i.test(line)) return;
  if (/\b(?:reconnected|connection restored|back online|resolved)\b/i.test(line)) return;
  return english
    ? 'The portal lost contact with Omada Controller. Open the site in the Controller. Does the access point show Online or Offline?'
    : 'Ukurasa wa kuingia umepoteza mawasiliano na Omada Controller. Fungua site yako kwenye Controller. Access point inaonyesha Online au Offline?';
}

export function errorFromScreenText(text: string | undefined): UnderstoodImage | undefined {
  if (!text) return;
  const line = text.replace(/\s+/g, ' ');
  const screenSystem = systemFrom(line) || undefined;
  const screenProblem = /\b(?:portal|hotspot|wi-?fi login)\b.{0,50}\b(?:error|hitilafu|failed|haifunguki)\b/i.test(line) ? 'portal_error'
    : /\b(?:invalid credentials|incorrect password|(?:login|sign.in|authentication) failed|siwezi kuingia|nenosiri si sahihi)\b/i.test(line) ? 'login_error'
    : /\bpending\b/i.test(line) && /\b(?:connected clients|device details|access point)\b/i.test(line) &&
      /\bretry\b/i.test(line) && /\b(?:adopt|forget|reboot)\b/i.test(line) ? 'device_pending'
    : screenSystem && /\b(?:device|router|access point|kifaa)\b.{0,55}\boffline\b/i.test(line) ? 'device_offline' : undefined;
  if (screenProblem) return { kind: 'error', screenSystem, screenProblem, summary: '', brand: '', model: '', confidence: 1 };
}

export async function photoReply(
  photo: ProductPhotoContext, memory: Conversation['memory'], say: (sw: string, en: string) => string,
): Promise<Outcome> {
  // The photo introduces a new item. A later "ile" must never buy the previous quote.
  const { product, lastQuote, quoteFor, optionQuery, productOptions, awaitingService, ...context } = memory;
  const identification: DeviceIdentification = { ...memory.deviceIdentification, purpose: 'catalog' };
  if (!photo.model) return { memory: { ...context, deviceIdentification: identification }, body: say(
    'Nimepokea picha. Ukiulizia kifaa hiki, unaweza kuniandikia modeli iliyo kwenye lebo? Nitaangalia bei na stock.',
    'I received the photo. If you’re asking about this device, could you type the model on its label? I’ll check its price and stock.') };
  const model = photo.model;
  if (isWifiSpeedClass(model)) return identifiedDeviceReply(photo, { ...context, deviceIdentification: identification }, say);
  try {
    const brand = photo.source === 'customer' && identification.brand ? requestedBrand(identification.brand) : undefined;
    const exact = (item: { type?: string; sku?: string; name: string; brand?: string | null }) =>
      (!brand || brand.test(`${item.name} ${item.brand ?? ''}`)) &&
      item.type !== 'Service' && [item.name, item.sku, labelModel(item.name)].some(value => value && key(value) === key(model));
    let matches = (await catalog(model, 30)).items.filter(exact);
    if (!matches.length) matches = (await searchProducts(model, 30)).items.filter(exact);
    if (matches.length === 1) {
      const { product, stock } = await readProduct(matches[0].id);
      const price = money(product.price);
      const available = stock.available ?? stock.available_to_sell > 0;
      const lead = photo.source === 'customer' ? '' : say(`Kwenye lebo nimesoma ${model}. `, `I can read ${model} on the label. `);
      const body = lead + say(`${product.name} ni ${price}. ${available ? 'Ipo stock kwa sasa.' : 'Imeisha stock kwa sasa.'}`,
        `${product.name} is ${price}. ${available ? 'It’s currently in stock.' : 'It’s currently out of stock.'}`);
      const trace = [`${photo.source === 'customer' ? 'Customer confirmed model' : 'Photo label'}: ${model}`,
        'Checked the exact catalog match, current price and availability'];
      return { body, trace, stage: 'quoted', memory: { ...context, deviceIdentification: undefined, trace,
        facts: { ...context.facts, ...(photo.source !== 'customer' ? { photo: model } : {}), identified: product.name },
        product: { id: product.id, name: product.name },
        quoteFor: 'product', lastQuote: `${product.name} — ${price}` } };
    }
  } catch { /* A catalog outage must not turn the pictured item into a stock claim. */ }
  if (photo.source === 'customer') return { memory: { ...context, deviceIdentification: { ...identification, model } }, body: say(
    `Nimepata modeli ${model}. Bado sijathibitisha bei na stock ya modeli hiyo kwenye katalogi.`,
    `I have the model, ${model}. I couldn’t verify its current price or stock in the catalog.`) };
  return { memory: { ...context, deviceIdentification: identification }, body: say(`Nimesoma ${model} kwenye picha. Bado sijathibitisha bei na stock ya modeli hiyo. Unaweza kuthibitisha modeli kamili iliyo kwenye lebo?`,
    `I read ${model} in the photo. I couldn’t verify the price and stock for that exact model. Could you confirm the full model on the label?`) };
}

export async function explainAttachedImage(
  photo: IncomingPhoto, memory: Conversation['memory'], say: Say, caption: string,
): Promise<Outcome> {
  const image = 'count' in photo ? photo.images?.[0] : photo;
  if ('count' in photo && photo.count > 1) return { memory, body: say(
    'Nimepokea picha kadhaa. Ni ipi unataka nieleze? Unaweza kutaja kilichoandikwa juu yake au kuituma peke yake.',
    'I received several images. Which one should I explain? Tell me its heading or send it on its own.') };
  if (image) {
    const visible = await readPhotoText(image.base64);
    if (visible && /\bwi[ -]?fi\s+users?\b/i.test(visible) && /\bonline\b/i.test(visible) && /\boffline\b/i.test(visible)) {
      return { memory, body: say(
        'Pichani, *Online* inaonyesha mtumiaji mwenye muunganisho unaoonekana kuwa hai kwenye orodha. *Offline* inaonyesha orodha haioni muunganisho hai kwa mtumiaji huyo kwa sasa. Unaulizia mtumiaji aliyeandikwa *Offline*, au kuna sehemu nyingine ya picha ungependa nieleze?',
        'In this screenshot, *Online* means the list shows an active connection for that user. *Offline* means the list currently shows no active connection for that user. Are you asking about a user marked *Offline*, or another part of the screenshot?') };
    }
    if (withdrawalPendingScreen(visible)) return { memory, body: say(
      'Picha inaonyesha ombi la kutoa pesa liko *Pending*. Hali hiyo inaonyesha ombi bado linasubiri kuchakatwa au kuthibitishwa.',
      'The screenshot shows a withdrawal marked *Pending*. That means the request is still awaiting processing or confirmation.') };
    const connectionStatus = connectionStatusScreen(visible, say);
    if (connectionStatus) return { memory, body: connectionStatus };
    const fleet = fleetSnapshotFromText(visible);
    if (fleet) return fleetSnapshotReply(fleet, memory, say, caption, image.mediaId);
    const screen = supportScreenFromText(visible);
    if (screen) return understoodReply(screen, memory, say, caption, image.mediaId);
    const device = labelModel(visible ?? '');
    if (device) return identifiedDeviceReply({ model: device }, memory, say);
    const read = await understandImage(image, memory.language).catch(() => undefined);
    if (read && read.confidence >= 0.75) {
      if (read.kind === 'device') return identifiedDeviceReply({ model: read.model || wifiSpeedClassOnLabel(visible) }, memory, say);
      if (read.kind === 'error' || read.kind === 'traffic_alert' || isPaymentSettingsImage(read)) return understoodReply(read, memory, say, caption, image.mediaId);
      if (read.summary) return { memory, body: read.summary };
      if (read.kind === 'receipt') return { memory, body: say(
        'Picha inaonekana kuwa ya risiti au taarifa ya muamala. Ni sehemu ipi ya risiti unayotaka nieleze?',
        'This appears to be a receipt or transaction record. Which part would you like me to explain?') };
    }
  }
  return { memory, body: say(
    'Nimepokea picha, lakini sijaweza kusoma sehemu unayoulizia vizuri. Niandikie ujumbe unaoonekana kwenye picha au tuma picha ya karibu ya sehemu hiyo.',
    'I received the image, but I couldn’t read the part you’re asking about clearly. Type the message shown or send a close-up of that part.') };
}

/**
 * Reply to an image that is NOT a device photo. The classifier above tells us
 * what the picture actually is, so a Wi-Fi package page is met with a question
 * about packages and a receipt is read as a payment, instead of the old
 * "write the model on the label" that answered every screenshot.
 */
export function understoodReply(
  read: UnderstoodImage, memory: Conversation['memory'], say: (sw: string, en: string) => string,
  caption = '', evidenceMediaId?: string,
): Outcome {
  if (read.kind === 'traffic_alert') return { memory, body: trafficAlertGuidance(say, caption) };
  if (isPaymentSettingsImage(read)) return {
    memory: { ...memory, paymentSettingsPending: true },
    body: asksImageMeaning(caption) || asksPaymentGatewayRole(caption, true) ? paymentGatewayRole(say, true) +
      (/\b(?:(?:ku)?fanya?je|nifanyeje|fanye nini|what (?:do|should) i do)\b/i.test(caption) ? say(
        ' Kama unataka kutumia akaunti yako ya mtoa huduma kupokea malipo, chagua *Add Gateway*. Unataka kutumia mtoa huduma gani?',
        ' To accept payments through your own provider account, select *Add Gateway*. Which provider would you like to use?') : '') : say(
      'Picha inaonyesha sehemu ya *Payment gateways*, ambapo unachagua au kuongeza njia za kupokea malipo. Unataka nikueleze kazi ya gateway au unauliza jinsi ya kuiunganisha?',
      'The screenshot shows *Payment gateways*, where you choose or add ways to accept payments. Would you like to know what a gateway does or how to connect one?'),
  };
  if (read.kind === 'error' && read.confidence >= 0.75) {
    if (!read.screenProblem || read.screenProblem === 'portal_error') {
      const reported = reportedGuestConnection(caption, {
        ...memory, support: { ...memory.support, system: read.screenSystem || memory.support?.system },
      }, say, evidenceMediaId);
      if (reported) return reported;
    }
    const support = { ...memory.support, evidenceMediaId: evidenceMediaId ?? memory.support?.evidenceMediaId };
    const platform = systemFrom(caption) || read.screenSystem || support.system || memory.systemInUse;
    support.system = platform || undefined;
    const observed = read.screenProblem === 'login_error' ? say('Siwezi kuingia kwenye akaunti', 'Account login failed')
      : read.screenProblem === 'portal_error' ? say('Portal ya Wi-Fi inaonyesha hitilafu', 'The Wi-Fi portal shows an error')
      : read.screenProblem === 'device_offline' ? say('Kifaa kinaonekana Offline', 'The device shows Offline')
      : read.screenProblem === 'device_pending' ? say('Kifaa kinaonyesha Pending', 'The device shows Pending') : undefined;
    if (read.screenProblem === 'device_pending') support.problem = observed;
    else support.problem ??= observed;
    if (support.problem && !support.system) {
      support.waitingFor = 'system';
      return { memory: { ...memory, support }, body: read.screenProblem === 'device_pending'
        ? say('Picha inaonyesha kifaa kiko *Pending*. Huo ni uunganishaji wa kifaa. Je, picha ni ya WoteFy au LubFy?',
          'The screenshot shows the device is *Pending*. That is the device enrollment state. Is this on WoteFy or LubFy?')
        : say('Nimeona ujumbe wa hitilafu kwenye picha. Ulikuwa unatumia WoteFy au LubFy?',
          'I can see an error on the screenshot. Were you using WoteFy or LubFy?') };
    }
    const step = read.screenProblem === 'login_error' && support.system && support.problem === observed
      ? say('Ukurasa unaonyesha kuwa kuingia kumekataliwa. Hakikisha umefungua akaunti uliyokusudia, kisha jaribu tena. Je, ujumbe huo bado unaonekana?',
        'The screen shows that sign-in was rejected. Check that you’re using the intended account, then try again. Does the same message still appear?')
      : firstSupportStep(support, say);
    if (step) {
      support.waitingFor = 'check';
      support.checkInstruction = step;
      const label = support.system ? ' ' + systemLabel(support.system) : '';
      const lead = read.screenProblem === 'device_pending' ? say('Picha inaonyesha kifaa kiko *Pending*.', 'The screenshot shows the device is *Pending*.')
        : observed ? say(`Nimeona hitilafu kwenye picha ya${label || ' mfumo'}.`, `I can see the error in your${label} screenshot.`)
        : say('Nimeona picha ya hitilafu.', 'I can see the screenshot.');
      return { memory: { ...memory, support }, body: lead + '\n\n' + step };
    }
    support.waitingFor = 'problem';
    return { memory: { ...memory, support }, body: say(
      'Nimeona picha ya hitilafu. Ulikuwa unajaribu kufanya nini wakati ujumbe huo ulipotokea?',
      'I can see the error on the screenshot. What were you trying to do when it appeared?') };
  }
  // A picture introduces something new, so an old quote must not be bought by "ile".
  const { product, lastQuote, quoteFor, optionQuery, productOptions, awaitingService, ...context } = memory;
  const seen = read.summary ? ' ' + read.summary.replace(/[.\s]+$/, '') + '.' : '';
  if (read.kind === 'pricing' || read.kind === 'portal') {
    const what = read.kind === 'pricing' ? 'ukurasa wa packages (bei) wa Wi-Fi yako' : 'ukurasa wa kuingia (login) wa Wi-Fi yako';
    const whatEn = read.kind === 'pricing' ? 'Wi-Fi package pricing page' : 'Wi-Fi login page';
    return { memory: context, body: say(
      `Nimeiona picha ya ${what}.${seen} Ungependa nibadilishe nini — bei, package mpya, au kuna tatizo kwenye ukurasa?`,
      `I can see your ${whatEn}.${seen} What would you like to do — change a price, add a package, or is something wrong on the page?`) };
  }
  if (read.kind === 'receipt') {
    return { memory: context, stage: 'payment_reported', handoff: true, body: say(
      'Nimeiona risiti ya malipo. Timu yetu itaangalia malipo hayo na kukuthibitishia.',
      'I can see the payment receipt. Our team will check the payment and confirm it.') };
  }
  if (read.kind === 'document') {
    return { memory: context, body: say(
      `Nimeiona hati.${seen} Ungependa nikufanyie nini nayo?`,
      `I can see a document.${seen} What would you like me to do with it?`) };
  }
  if (read.summary) {
    return { memory: context, body: say(
      `Nimeiona picha:${seen} Ukiulizia kifaa, niambie modeli yake; kama ni jambo lingine, nieleze nikuelewe.`,
      `I can see:${seen} If it's a device, tell me the model; if it's something else, tell me what you need.`) };
  }
  return { memory: context, body: say(
    'Nimepokea picha. Ukiulizia kifaa hiki, unaweza kuniandikia modeli iliyo kwenye lebo? Nitaangalia bei na stock.',
    'I received the photo. If you’re asking about this device, could you type the model on its label? I’ll check its price and stock.') };
}
