import { modelQuery, systemName } from './pos.js';

/**
 * Reading the customer's message: who they are, what language they used, and
 * whether it is small talk, a support report or a device enquiry. These are pure
 * functions with no database or network, so the conversation flow in
 * `assistant.ts` and the support intake in `support.ts` can both use them.
 */

export const modelName = /\b(?:cudy|eap|omada|mikrotik|ruijie|reyee|cambium|unifi|router|switch|access point|gateway|sku)\b|\b(?:eap|er|wr|rb)[- ]?\d+/i;

/**
 * True only when the message brings a model or a vendor, so a generic word
 * ("router", "access point") or a cable length is not mistaken for a new device
 * the customer wants priced.
 */
export function namesNewDevice(text: string) {
  const stripped = text
    .replace(/\b\d{1,3}(?:,\d{3})+\b|\b(?:tzs|tsh|sh)\s*\d+\b/gi, ' ')
    .replace(/\b(?:mita|metres?|meters?|mtr)\s*\d{1,3}\b/gi, ' ')
    .replace(/\b\d{1,3}\s*(?:mita|metres?|meters?|mtr)\b/gi, ' ');
  return Boolean(modelQuery(stripped))
    || /\b(?:cudy|omada|mikrotik|ruijie|reyee|cambium|unifi|ubiquiti|comfast)\b/i.test(stripped);
}

const platformAliases = { wotefy: /\b(?:wote[ -]?fl?y|ss[ -]?domada)\b/i, lubfy: /\blub[ -]?[iy]?fy\b/i };

export function withoutSystemNames(text: string, removeLocationPrefix = false) {
  const prefix = removeLocationPrefix ? '(?:\\b(?:kwenye|katika|on|in)\\s+)?' : '';
  return systemName.options.reduce((value, name) => value.replace(new RegExp(prefix + platformAliases[name].source, 'gi'), ' '), text);
}

export const systemFrom = (text: string) => {
  const systems = systemName.options.filter(name => platformAliases[name].test(text));
  return systems.length === 1 ? systems[0] : '';
};

export function platformSelection(text: string) {
  if (!systemFrom(text)) return false;
  const rest = withoutSystemNames(text).trim().replace(/^[.,! ]+|[.,! ]+$/g, '').replace(/\s+/g, ' ');
  return /^(?:(?:ni|ndi(?:y)?o|kwa|kwenye|katika|on|in|it['’]s|it is|i use|(?:nimekuambia )?(?:mimi )?natumia|linatokea kwenye|inatokea kwenye|happens (?:on|in))\s*)?(?:mfumo wa)?(?:\s*(?:mkuu|kaka|boss|ndugu))?$/i.test(rest);
}

export const systemLabel = (system: string) => system === 'wotefy' ? 'WoteFy' : system === 'lubfy' ? 'LubFy' : '';

export function confirmsSystemUse(text: string) {
  return /^(?:(?:ndio|ndiyo|yes|mimi|wewe|sisi|mkuu|kaka)[ ,]+)*(?:(?:na|tuna)(?:endelea ku)?tumia|nimeshaweka|nimeweka|i (?:already )?use|we (?:already )?use|i(?:'m| am) already using|we(?:'re| are) already using)\b/i.test(text.trim()) &&
    !/[?]|\b(?:au|or|kubadili|kuhamia|switch(?:ing)?|change to|compare|linganisha|naweza)\b/i.test(text);
}

/**
 * A broken system is a support case, not a price request. Kept narrow enough
 * that a stock question ("haipatikani?") does not become one.
 */
const supportWords = /\b(shida|tatizo|matatizo|haifanyi kazi|haifanyi vizuri|haifunguki|haionekani|haiongei|haifikii|umesimama|imesimama|imekwama|imegoma|imefeli|imefail|imekataliwa na mtandao|siwezi kuingia|sijaweza kuingia|haikubali|inaleta error|naipata error|imebadilika ghafla|sina internet|hakuna internet|haipati internet|problem|issue|not working|doesn't work|does not work|can't log ?in|cannot log ?in|can't login|cannot login|failed|stuck|support|troubleshoot)\b/i;

/** A first-line technical report, e.g. "Portal haifunguki kwenye simu". */
export function missingGuestSignIn(text: string) {
  const line = text.replace(/\s+/g, ' ');
  return /\b(?:haini?letei|hainiletei|haileti|haionyeshi|sioni|hakuna|doesn.t show|won.t show|can.t see|no)\b.{0,48}\b(?:ku)?sign[ -]?in\b/i.test(line) &&
    /\b(?:vocha|voucher|wi[ -]?fi|hotspot|portal|(?:niweke|kuweka|kuingiza|enter) (?:the )?(?:code|kodi|msimbo))\b/i.test(line) &&
    !/\b(?:otp|password|admin|dashboard|verification|email)\b/i.test(line);
}

const portalFailure = /\b(?:portal|captive portal)\b.{0,60}\b(?:haifunguki|haifungui|haionekani|inachelewa|inachukua muda|nzito kufunguka|inafunguka taratibu|haitokei|inaonyesha hitilafu|shows an error|(?:doesn.t|won.t) (?:open|load|appear))\b|\b(?:haitoi|hakitoi|haitokei|haimpeleki|haileti|doesn.t open|doesn.t redirect)\b.{0,55}\bportal\b/i;
const joinAction = /\b(?:(?:uki|niki|waki)(?:bonyeza|jiunga|unganisha)|baada ya ku(?:jiunga|unganisha)|tap(?:s|ping)?|select\w*|(?:after|when) .{0,24}(?:join\w*|connect\w*))\b/i;
const wifiNetwork = /\b(?:wi-?fi|ssid|mtandao|network)\b/i;
const wifiJoinBlocked = /\b(?:wanashindwa|hawawezi|[an]ashindwa|siwezi|haziwezi|haiwezi|inakataa|zinakataa|hazikubali|haikubali)\s+ku(?:jiunga|unganisha|connect|rudi)\b|\b(?:can.t|cannot|unable to|won.t|doesn.t|don.t|(?:does|do) not|fail(?:s|ed)? to)\s+(?:reconnect|connect|join)\b/i;
const joinsWifi = /\b(?:ku(?:jiunga|unganisha|connect|rudi)|reconnect|connect|join)\s+(?:(?:na|kwenye|kwa|to)\s+)?(?:(?:the|my|our|site.s|jina la)\s+)?(?:wi[ -]?fi|ssid|mtandao|(?:wireless )?network)\b/i;
const wifiRejoin = /\b(?:wakitolewa|wakikatishwa|baada ya kukatika|kuconnect tena|kuunganisha tena|kujiunga tena|kurudi(?: tena)?|reconnect|join again|after (?:being )?disconnected)\b/i;
const signInPage = /\b(?:(?:ukurasa|sehemu).{0,20}(?:vocha|kuingia|login)|(?:kwa|kwenye) (?:(?:kuweka|kuingiza) )?(?:vocha|portal)|(?:voucher|sign[ -]?in|login) (?:page|screen)|captive portal)\b/i;
const signInDelay = /\b(?:ha(?:i|u)(?:ku|ni|m|tu|wa)?peleki|ha(?:i|u)funguki|haiendi|haitoki|haionekani|inachelewa|inachukua (?:muda|mda)|(?:doesn.t|won.t) (?:open|appear|load|redirect|pop up)|never (?:opens?|appears?|loads?|redirects?|pops? up)|(?:takes? (?:too long|a long time)|slow to (?:open|appear|load)))\b/i;
const slowPortalOpening = /\b(?:kuchelewa|inachelewa|kinachelewa|unachelewa|haifunguk[ia]|slow (?:opening|loading|to (?:open|load)))\s+(?:(?:ku|i)funguka\s+|(?:the|this)\s+)?(?:portal|(?:voucher|sign[ -]?in|login) (?:page|screen))\b/i;
const joinNetworkName = /\b(?:jina(?:\s+(?:lako|langu|lake))? la (?:site|wi[ -]?fi|mtandao)|network name|ssid)\b/i;
const issueOnRedirect = /\b(?:tatizo (?:linakuja|linatokea)|shida (?:inakuja|inatokea)|ina(?:kuja|tokea) (?:hivyo|iv[y]?o|vile)|something (?:goes wrong|happens))\b/i;
export const voucherCreationRequested = (text: string) =>
  /\b(?:ku(?:tengeneza|unda|zalisha)|tengeneza|(?:na|ni)(?:tengeneza|unda|zalisha)je|create|creating|generat(?:e|ing)|add)\b[^.!?\n]{0,48}\b(?:vocha|vo?ucher|vocher)s?\b/i.test(text);
const voucherCreationBlocked = /\b(?:can't|cannot|can not|unable|fail(?:s|ed|ing)?|siwezi|nashindwa|imeshindwa|inagoma|error|hitilafu)\b/i;
const paymentPage = /\b(?:(?:sehemu|ukurasa)\b.{0,24}\b(?:malipo|kulipi[ae])|(?:payment|checkout) (?:page|screen))\b/i;
const pageBlocked = /\b(?:ha(?:zi|i)fung(?:ui|uki)|haziwezi kufungua|haionekani|hautokei|(?:won.t|doesn.t|don.t|cannot|can.t|does not|do not) (?:open|load|show|see|reach)|not (?:opening|loading|appearing)|never (?:opens?|loads?|appears?))\b/i;
const unableToPay = /\b(?:(?:wa|a|ni|tu)(?:na|li|me)shindwa|ha(?:wa|tu)?wezi|siwezi)\s+ku(?:lipa|lipia)\b|\b(?:can.t|can not|cannot|couldn.t|could not|unable to|fail(?:s|ed)? to)\s+pay\b/i;
const hotspotCheckout = /\b(?:wa(?:teja|geni)|mteja|guest(?:s)?|customers?|portal|vocha|voucher(?:s)?|wi-?fi|hotspot)\b/i;
const clientCurrency = /\bclients?\b/i;
const checkoutAmount = /\b(?:tzs|tsh|shilingi)\s*\d|\b\d[\d,.]*\s*(?:tzs|tsh|shilingi)\b/i;
const trialFailure = /\b(?:free[ -]?trial|jaribio la bure)\b/i;
const failure = /\b(?:haiwa[ -]?connect|hai[ -]?connect|inakuja (?:hivyo|kama)|haifanyi|haifunguki|haitokei|haikubali|haianzi|inagoma|error|failed|unavailable|not working)\b/i;
const powerCycle = /\b(?:i|ki|vi|zi)na\s*waka\s*(?:(?:na|halafu|kisha)\s+)?(?:ku|(?:i|ki|vi|zi)na\s*)?zima\b/i;
const reportsPayment = /\b(?:(?:(?:ni|a|wa|tu)(?:me(?:sha)?|sha)|ka(?:sha)?)lip(?:a|ia)|(?:wa|a)na\s*lip(?:a|ia)|malipo|(?:pesa|fedha|h?ela) (?:imekatwa|zimekatwa)|salio limekatwa|paid|payment|charged)\b/i;
const accessAfterPayment = /\b(?:(?:wi[ -]?fi|wif) (?:inakuwa |inakua )?(?:bado )?haijakubal[ia]?|hajajiunga|haija\s*(?:connect(?:i|ed)?|conneckti)|ha(?:i(?:ja)?|ja|a)unganish\w*|ha(?:i)?pat(?:i)? (?:intaneti|internet|wi-?fi|huduma)|(?:didn.t|did not|can.t|cannot|couldn.t|could not) (?:connect|get online)|(?:hamna|hakuna|hawana) (?:mtandao|intaneti|internet)|no internet(?: access)?|(?:isn.t|is not) connected)\b/i;
const hotspotPaymentTaken = /\b(?:wanaunga|anaunga|wanaunganishwa|ananunua)\s+(?:(?:vocha|kifurushi)(?:\s+cha)?\s+)?\d[\d,.]*\b/i;
const fundsLeft = /\b(?:hela|pesa|fedha)\s+(?:inaenda|imeenda|zimeenda|ina(?:katwa|toka)|imekatwa|zimekatwa)\b/i;

export function wifiConnectedWithoutInternet(text: string) {
  return /\b(?:connected[,. ]+(?:(?:but )?no|without) internet(?: access)?|connects? (?:to (?:the )?wi-?fi )?(?:but (?:has )?no|without) internet|(?:i|zi|wa)?meunganishwa (?:kwenye wi[ -]?fi )?(?:lakini )?(?:bila|hakuna|haina|hazina) (?:intaneti|mtandao)|(?:ina|wana)connect (?:kwenye wi[ -]?fi )?(?:ila|lakini) ha(?:i|wa)pat(?:i)? (?:internet|intaneti|mtandao))\b/i.test(text) ||
    /\b(?:wi[ -]?fi?|waif) (?:inafunguka|inaungana|ina(?:jiunga|connect))\s+(?:ila|lakini)\s+(?:h?aisomi|h?aitumiki|h?aifanyi kazi|h?aipati (?:intaneti|internet))\b/i.test(text) ||
    /\b(?:ina|zina|una|wana)(?:jiunga|unganishwa)(?: vizuri)?(?: kwenye wi[ -]?fi)? (?:ila|lakini) (?:hakuna|haina|hazina) (?:intaneti|internet)\b/i.test(text) ||
    /\b(?:watu|wateja|simu)\b[^.!?]{0,24}\b(?:nilio\s*waunga|niliowaunganisha|wameunganishwa)\b[^.!?]{0,16}\b(?:intan[ea]ti?|internet)\s+h?aifanyi\b/i.test(text);
}

export function wantsPaidGuestsOnline(text: string) {
  const goal = /^(?:nahitaji|naitaji|nataka)\s+(?:simu|wateja|watu)\s+(?:zinazo|zilizo|wanao|walio)\s*(?:nunua|nunulia|lipia)\s+(?:wi[ -]?fi?|waif|intaneti)\s+(?:zisome|ipatikane|zipate intaneti|wapate intaneti|ifanye kazi)[.!? ]*$/i;
  return goal.test(text.trim());
}

export function voucherCheckStage(text: string) {
  const answer = /^(?:ni\s+)?(kabla|baada|before|after)(?:\s+ya)?(?:\s+(?:(?:kuingiza|kuweka) (?:vocha|code)|(?:entering|submitting) (?:the )?(?:voucher|code)))?(?:[,. ]+(?:mkuu|kaka|boss))?[.! ]*$/i.exec(text.trim())?.[1];
  if (answer) return /^(?:kabla|before)$/i.test(answer) ? 'before' : 'after';
}

export function guestAccessObservation(text: string) {
  if (/[?？]/.test(text) || /^(?:kama|ikiwa|je|what if|if)\b/i.test(text.trim())) return;
  const portalOnly = /\b(?:anaona|wanaona|inafunguka|inaonyesha|it opens|shows?|sees?|loads?)\b.{0,35}\b(?:portal|ukurasa wa vocha|voucher page|sign-in page)\b|\b(?:portal|ukurasa wa vocha|voucher page|sign-in page)\b.{0,18}\b(?:inafunguka|unafunguka|loads?|opens?)\b/i.test(text);
  const cannotBrowse = /\b(?:ha(?:wezi|fungui|ifungui|ifunguki|ipati|zifunguki)|hawa(?:wezi|fungui|pati)|bila intaneti|no internet|(?:can.t|cannot|doesn.t|does not) (?:browse|open|load|get online))\b/i.test(text);
  const browsing = /\b(?:anafungua|wanafungua|inafungua|zinafunguka|inatumia|wanapata|anapata|(?:can )?(?:open|load|browse|use)(?:s|ing)?)\b.{0,40}\b(?:tovuti|google|youtube|intaneti|internet|websites?)\b|\b(?:tovuti|google|youtube|websites?)\b.{0,18}\b(?:inafunguka|zinafunguka|loads?|opens?)\b/i.test(text);
  if (browsing && !cannotBrowse) return 'browsing';
  if (cannotBrowse) return 'limited';
  if (portalOnly) return 'portal_visible';
  if (/^(?:(?:ina|ime|ana|ame|wana|wame)(?:connect|jiunga|unganishwa)|(?:it|they|the phone) (?:joins?|connects?))(?:\s+(?:kwenye wi-?fi|to wi-?fi))?\s+(?:tu|only)[.! ]*$/i.test(text.trim())) return 'joined_only';
}

export function referencesSupportScreenshot(text: string) {
  return /\b(?:(?:hiyo|iyo|ile) picha|picha (?:niliyotuma|niliyokutumia)|nilivyokutumia|(?:the|that) screenshot|screen(?:shot)? i sent)\b/i.test(text);
}

export function usageCarryover(text: string) {
  return /\b(?:data (?:ya )?usage|matumizi ya data|data used|usage report|usage total)\b/i.test(text) &&
    /\b(?:jana|yesterday|previous day)\b/i.test(text) && /\b(?:leo|today|current day)\b/i.test(text) &&
    /\b(?:imeendelea|yalipoishia|alipoishia|inaendelea|inabeba|imebeba|imejumlisha|siyo|sio|carri(?:es|ed) over|includes?|adds?|still count\w*)\b/i.test(text);
}

export function paidUsageFeedback(text: string) {
  if (usageCarryover(text)) return 'issue';
  const usage = /\b(?:data usage|matumizi ya data|usage report|usage total)\b/i;
  const payment = /\b(?:mobile pay(?:ment)?s?|mobile money|kwa simu|walipa|wana(?:po)?lipia|amelipia|paid|paying|payment|checkout)\b/i;
  const period = /\b(?:siku|leo|jana|tarehe|(?:to|yester)day|date|daily|day|period)\b/i;
  if (!usage.test(text) || !payment.test(text) || !period.test(text)) return;
  if (/\b(?:inaonyesha|inasoma|inachukua|shows?|display(?:s|ing)?)\s+(?:(?:matumizi ya|data ya|ya|usage for|usage from|the)\s+)?(?:jana|siku (?:nyingine|iliyopita)|yesterday|(?:wrong|previous|another) day)\b/i.test(text) ||
      /\b(?:haionyeshi|haisomi|haifanani|inakosea|incorrect|wrong|doesn.t show|does not show|mismatch)\b/i.test(text)) return 'issue';
  if (/\b(?:isome|ionyeshe|yaonyeshe|iweze|ingeonyesha|should (?:show|count)|please (?:show|add)|fanyeni marekebisho|make (?:it|the report) show)\b/i.test(text)) return 'proposal';
}

export function earlyPackageDisconnect(text: string) {
  const disconnected = /\b(?:disconnected|cut off|logged out|kicked off|umemtoa|ametolewa|amekatwa|anakatwa|wanakatwa|imekatika|kimemtoa|wamekatika|wanatolewa|anakatika)\b/i;
  const early = /\b(?:kabla (?:ya )?(?:mu?da|kuisha|kifurushi)|mu?da (?:wake |wao )?haujaisha|before (?:expiry|expiration|(?:it|the|my|their|his|her)\b.{0,32}\b(?:expire[sd]?|ends?|ended|runs? out))|ended early)\b/i;
  const duration = /\b(?:combo|kifurushi|vifurushi|packages?|bundles?|vocha|vouchers?)\b/i;
  const customer = /\b(?:mteja|wateja|guests?|customers?|users?)\b/i;
  const payment = /\b(?:paid|alilipia|amelipia|malipo|kalipia)\b/i;
  return disconnected.test(text) && (early.test(text) && (customer.test(text) || duration.test(text)) ||
    duration.test(text) && payment.test(text) && /\b(?:week[s]?|wiki|siku|days?|hours?|saa|mwezi|months?)\b/i.test(text));
}

export function guestAuthorizationWithoutDebit(text: string) {
  const guest = /\b(?:mteja|wateja|kifurushi|vocha|guest|customer|voucher|package)\b/i.test(text);
  const noDebit = /\b(?:haukatwi|haikatwi|hazikatwi|haijakatwa|hazijakatwa|hajakatwa|hakatwi|hakukatwa|(?:not|wasn.t|isn.t) (?:charged|debited|deducted)|no (?:money|funds) (?:was |were )?(?:deducted|debited))\b/i.test(text);
  const authorized = /\b(?:akiingiza|ameingiza|wakiingiza|baada ya|akiweka|ameweka|entered|entering|enters|after)\b.{0,28}\bpini?\b|\b(?:confirmed|approved|amethibitisha) (?:the )?(?:payment|prompt|malipo)\b/i.test(text);
  return guest && noDebit && authorized && !/\b(?:subscription|withdrawal|kutoa pesa|refund|invoice)\b/i.test(text);
}

export function addressAcquisitionFailed(text: string) {
  const line = text.replace(/\s+/g,' ');
  return /\b(?:failed to (?:obtain|get) (?:an? )?ip address|ip (?:address )?(?:configuration failure|allocation failed)|(?:haipati|inashindwa kupata) ip(?: address)?|(?:stuck|kwama|imekwama|inakwama|inaishia|inabaki).{0,45}obtaining (?:an? )?ip address|obtaining ip address.{0,60}(?:saved|failed|inagoma))\b/i.test(line) &&
    !/\b(?:now connected|now working|imeunganishwa sasa|sasa imekubali)\b/i.test(line);
}

export function symptomOf(text: string) {
  if (addressAcquisitionFailed(text)) return 'wifi_join';
  if (guestAuthorizationWithoutDebit(text)) return 'guest_checkout_failure';
  if (/^(?:vocha (?:yangu |hii )?(?:inakataa|haikubali|imekataliwa)|(?:my |the )?voucher (?:is )?(?:rejected|invalid))[.!? ]*$/i.test(text.trim())) return 'voucher_redemption';
  const line = text.replace(/\n/g, ' ');
  if (paidUsageFeedback(line) === 'issue') return 'paid_usage_period';
  if (voucherCreationRequested(line) && voucherCreationBlocked.test(line)) return 'voucher_creation';
  if (/\b(?:omada|eap)\b/i.test(line) &&
      /\b(?:(?:google|intaneti|internet|tovuti)\b.{0,45}\b(?:bila|without) (?:the )?(?:guest )?portal|(?:skip\w*|bypass\w*) (?:the )?(?:guest )?portal|portal haiwaki)\b/i.test(line)) return 'omada_portal_bypass';
  if (/\b(?:wateja|mteja|wageni|mgeni|guests?|customers?|users?)\b/i.test(line) &&
      /\b(?:(?:wa|a)na\s*(?:connect|jiunga|ung[a-z]*|tumia|pata|fungua)|(?:can\s+)?(?:connect(?:ing)?|join(?:ing)?|browse(?:s|d|ing)?|get online|use the internet))\b/i.test(line) &&
      /\b(?:bila(?: hata)?\s+(?:ku\s*lip(?:ia|a)|malipo|(?:kuingiza\s+)?vocha)|without(?: even)?\s+(?:paying|(?:entering\s+)?(?:a\s+)?voucher)|(?:skip\w*|bypass\w*) (?:the )?(?:guest )?portal)\b/i.test(line) &&
      !/\b(?:naweza kupata|nawezaje|how (?:do|can) i|get free wi-fi)\b/i.test(line)) return 'unexpected_guest_access';
  const returningGuest = /\b(?:aki(?:rudi|toka)|niki(?:rudi|toka)|waki(?:rudi|toka)|akirud|kurudi|amerudi|reconnect\w*|return(?:s|ed|ing)?|came back|join(?:s|ed)? again)\b/i.test(line);
  const askedToRepay = /\b(?:(?:(?:a|wa|ni|ku)?lip(?:a|ia|e|ie)|malipo|kutozwa)\s+tena|(?:pay|payment)\s+again|(?:asks?|prompts?|asked|prompted) .{0,20}(?:repay|pay again))\b/i.test(line);
  const hadPaid = /\b(?:ka(?:sha)?lip(?:a|ia)|(?:ni|a|wa|tu)(?:li|me)(?:sha)?lip(?:a|ia)|paid|previous payment|(?:vocha|voucher|kifurushi|package)\s+(?:(?:ya |was )?(?:awali|previous|active)|bado))\b/i.test(line);
  const runningSession = /\b(?:online|active|(?:muda|masaa|saa) (?:bado )?(?:yanaenda|unaenda|unaendelea|yanaendelea)|(?:time|timer) (?:is )?(?:still )?running)\b/i.test(line);
  const prompt = askedToRepay || /\b(?:tena (?:a|wa|ni|ku)?lip(?:a|ia|e|ie)|(?:sign[ -]?in|authori[sz]ation|login) required)\b/i.test(line);
  if (hadPaid && hotspotCheckout.test(line) && (returningGuest && askedToRepay ||
      runningSession && prompt && !/\b(?:offline|not online|not active|refund|subscription|invoice)\b/i.test(line))) return 'paid_access_rejoin';
  if (/\b(?:vifurushi|kifurushi|packages?)\b/i.test(line) &&
      /\b(?:haihifadhi|havihifadhi|haijasave|nashindwa ku(?:hifadhi|hariri)|siwezi ku(?:hifadhi|hariri)|(?:won.t|doesn.t|can.t|cannot|unable to) (?:save|edit|update)|(?:save|update|edit) (?:fails?|shows an error))\b/i.test(line)) return 'package_edit';
  if (/\b(?:can.t|cannot|unable to|siwezi|nimeshindwa)\s+(?:ku[ -]?)?(?:add|sajili|ongeza|ingiza)\s+(?:(?:my|a|the|another|new|omada)\s+){0,3}(?:device|router|access?\s*point|AP|EAP|kifaa|vifaa)\b/i.test(line)) return 'device_enrollment';
  if (/\b(?:kifaa|device|router|access point|eap)\b.{0,34}\b(?:kinaonyesha|kinaandik(?:a|ia|wa)|kiko|kipo|iko|ipo|shows?|is|stays?|(?:still )?shows)\s+(?:(?:as|hali ya)\s+)?pending\b/i.test(line)) return 'device_pending';
  if (hotspotPaymentTaken.test(line) && fundsLeft.test(line) &&
      /\b(?:haifany[ai](?: kazi)?|hazifany[ai](?: kazi)?|haingii|hawajaunganishwa|hawapati (?:intaneti|internet|wi-?fi))\b/i.test(line)) return 'access_payment';
  if (/\b(?:akiingiza|wakiingiza|anayoingiza|after (?:entering|submitting))\b/i.test(line) &&
      /\b(?:tokeni?s?|vocha|vouchers?)\b/i.test(line) &&
      /\b(?:haikubali|haifunguki|inakataa|imekataliwa|invalid|rejected|doesn.t work)\b/i.test(line)) return 'voucher_redemption';
  if (earlyPackageDisconnect(line)) return 'early_package_disconnect';
  const connectedWithoutInternet = wifiConnectedWithoutInternet(line);
  if (reportsPayment.test(line) && (connectedWithoutInternet || accessAfterPayment.test(line) ||
      (/\b(?:internet|intaneti|wi-?fi|portal|hotspot|voucher|package|kifurushi|subscription)\b/i.test(line) &&
       /\b(?:haijafunguka|haijaanza|haijaingia|haijaactivate|haipati|bado|pending|still|not activated)\b/i.test(line)))) return 'access_payment';
  if (connectedWithoutInternet) return 'wifi_no_internet';
  if (paymentPage.test(line) && pageBlocked.test(line)) return 'checkout_page';
  if (/\b(?:haletewi|hapokei|hajapokea|ha(?:ja)?fiki|(?:doesn.t|didn.t) receive)\b.{0,55}\b(?:ujumbe|ombi|sms|prompt)\b/i.test(line) &&
      /\b(?:kulipia?|malipo|payment|pay)\b/i.test(line) &&
      /\b(?:simu|mteja|phone|customer|guest)\b/i.test(line)) return 'guest_checkout_failure';
  if ((hotspotCheckout.test(line) || clientCurrency.test(line) && checkoutAmount.test(line)) && unableToPay.test(line)) {
    return 'guest_checkout_failure';
  }
  const guestPaying = /\b(?:mteja|wateja|mgeni|wageni|customers?|guests?|vifurushi|kifurushi|vocha|vouchers?|hotspot|portal)\b/i.test(line) &&
    /\b(?:malipo|(?:wa|a|ni|tu)(?:ki|na|napo)lip(?:a|ia)|kulip(?:a|ia)|payments?|pay(?:ing|s)?|checkout)\b/i.test(line);
  if (/\bussd\b/i.test(line) && /\b(?:inagoma kuleta|haiji|haliji|haifiki|doesn.t (?:arrive|appear))\b/i.test(line) ||
      /\b(?:kununua|nkinunua|nikinunua|buying)\b.*\b(?:kifurushi|package)\b/i.test(line) &&
      /\binazunguka\b.*\b(?:paswed|password|pin)\b.*\bhaiji\b/i.test(line)) return 'guest_payment_prompt_missing';
  const stuckLoading = /\b(?:(?:ina|ku)(?:load|lod|road)|ina\s+(?:load|road)|loading|spinner|spinning|[iu]nazunguka|inachukua (?:muda|mda) mrefu|(?:takes?|taking) too long)\b/i.test(line) &&
    !/\b(?:haichelewi|inapita vizuri|works fine|loads normally|already fixed|imetatuliwa)\b/i.test(line);
  const guestBlocked = /\b(?:wateja|mteja|customers?|guests?)\b/i.test(line) &&
    /\b(?:(?:wa|a)nakwama|wanashindwa|anashindwa|can.t|cannot|unable to|stuck)\s+(?:kulip(?:a|ia)|pay(?:ing)?|at checkout)\b/i.test(line);
  if (guestPaying && (stuckLoading || guestBlocked) && !/\b(?:withdrawal|subscription|invoice|kutoa pesa)\b/i.test(line)) return 'guest_checkout_failure';
  if (/\b(?:malipo|payments?|checkout)\b[^.!?]{0,40}\b(?:yanakwama|yanagoma|yamekwama|hayakamiliki|yanakataliwa|hayako sawa|hayafanyi kazi|fail(?:s|ed|ing)?|(?:gets?|is) stuck|won.t go through|declined)\b/i.test(line)) return 'checkout_failure';
  if (/\b(?:mfumo wa malipo|payment system)\b/i.test(line) &&
      /\b(?:haupo sawa|hauko sawa|unasumbua|not working|is broken)\b/i.test(line)) return 'payment_issue_unspecified';
  if (/\b(?:kununua|anununua|atanunua|buy(?:ing)?|purchas\w*)\b.{0,36}\b(?:kifurushi|vifu(?:ru)?shi|vocha|voucher|packages?)\b/i.test(line) &&
      /\b(?:(?:ina|kina|vina)\s*sumbua|kinakataa|inakataliwa|inakataa|kinagoma|anakosa intaneti|haunganishwi|fails?|can.t connect|doesn.t connect|gets? stuck|declined)\b/i.test(line)) return 'voucher_purchase';
  if (trialFailure.test(line) && failure.test(line)) return 'trial';
  if (/\b(?:wanatolewa|anatolewa|tunatolewa|natolewa)\b.{0,42}\b(?:mfumo|portal|wi-?fi|mtandao)\b/i.test(line) &&
      /\b(?:kabla ya muda|muda haujaisha|muda wao haujaisha)\b/i.test(line)) return 'voucher_session';
  if (/\b(?:vouchers?|vocha)\b/i.test(line) &&
      /\b(?:inamu?toa|unamtoa|anamtoa|inamrudisha|inawarudisha|unamrudisha|inakatika|inakata|anakatika|anakatwa|inaisha|inaexpire|ina(?:m|mu|wa|ni)?(?:dai|omba).{0,18}tena|(?:asks?|prompts?) .{0,20}pay again|disconnect\w*|kicks? (?:me|them|users?) out|logs? (?:me|them|users?) out|asks? for (?:a |another )?voucher again|expires? early)\b/i.test(line)) return 'voucher_session';
  if (/\b(?:mtandao|intaneti|wi-?fi|internet|connection)\b.{0,24}\b(?:unayumba|inayumba|hautulii|haitulii|is unstable|keeps fluctuating)\b/i.test(line)) return 'intermittent_connection';
  if (/\b(?:wi-?fi|[il]nt(?:ernet|aneti|anet)|mtandao|vifaa|routers?|access points?|devices?)\b/i.test(line) &&
      /\b(?:(?:[il]na|vina|i)kat(?:a|ika)|inakosekana|drops?|disconnect\w*|goes offline)\b/i.test(line) &&
      /\b(?:(?:[il]na|vina|i)rudi|returns?|comes back|reconnect\w*|intermittent(?:ly)?|sometimes|every now and then|mara kwa mara|saa (?:nyingine|zingine)|wakati (?:mwing\w*|mwingine)|keeps?)\b/i.test(line)) return 'intermittent_connection';
  const stuckOnJoin = joinAction.test(line) && signInPage.test(line) &&
    ((wifiNetwork.test(line) && signInDelay.test(line)) || (joinNetworkName.test(line) && issueOnRedirect.test(line)));
  const slowSignIn = /\b(?:portal|(?:voucher|sign[ -]?in|login) (?:page|screen))\b/i.test(line) &&
    /\b(?:(?:is|has been|still) slow to (?:open|appear|load)|takes? (?:too long|a long time) to (?:open|appear|load))\b/i.test(line);
  if (missingGuestSignIn(line)) return 'redirect';
  if (portalFailure.test(line) || slowPortalOpening.test(line) || slowSignIn || stuckOnJoin) {
    return 'redirect';
  }
  const guestCannotJoin = /\b(?:mteja|wateja|simu?|wageni|mgeni)\b.{0,25}\b(?:h?aungi|h?ajiungi|h?awaungi|h?awajiungi|hai(?:ji)?ungi|hazi(?:ji)?ungi|h?aunganishwi|h?awaunganishwi)\b/i.test(line);
  const somePhonesFail = /\b(?:some phones?|some devices?|baadhi ya simu|simu? za mkopo)\b/i.test(line) &&
    /\b(?:can.t connect|cannot (?:join|connect)|fail to (?:join|connect)|zinagoma|zinakataa)\b/i.test(line) &&
    /\b(?:portal|wi[ -]?fi|hotspot|kuunga|kujiunga|kuconnect)\b/i.test(line);
  if ((guestCannotJoin || somePhonesFail) &&
      !/\b(?:malipo|amelipa|kulipa|vocha|voucher|paid|payment|bluetooth|automatic|printer|invoice|subscription)\b/i.test(line)) return 'wifi_join';
  if (wifiNetwork.test(line) && /\bku(?:unganisha|jiunga|connect)\s+(?:inagoma|inakataa|haikubali)\b/i.test(line)) return 'wifi_join';
  if (wifiJoinBlocked.test(line)) {
    if (wifiRejoin.test(line) && wifiNetwork.test(line)) return 'wifi_rejoin';
    if (joinsWifi.test(line)) return 'wifi_join';
  }
  const guestJoinFailure = /\b(?:wateja|mteja|wageni|mgeni|guests?|customers?)\b/i.test(line) &&
    /\b(?:wanashindwa (?:ku|ki)jiunga|hauwa?connect|haiwa?connect|(?:can.t|cannot) (?:join|connect))\b/i.test(line) &&
    /\b(?:automatic|automatically|kiotomatiki|kulipia|portal|vocha|voucher|wi-?fi)\b/i.test(line);
  if (guestJoinFailure) return 'voucher_stage_unknown';
  const guestConnection = /\b(?:ku(?:mu)?ung(?:a|anisha) (?:mtu|mteja|simu)|connect(?:ing)? (?:a |the |my )?(?:guest|customer|(?:their )?phone))\b/i.test(line);
  const connectionReport = referencesSupportScreenshot(line) ||
    /\b(?:ujumbe (?:huu|huo|kama huu)|this (?:message|error|screenshot))\b/i.test(line);
  const deviceAccessFailure =
    /\b(?:simu|devices?|vifaa)\b.{0,28}\b(?:zina\s*gom[aq]|zinakwama|hazi(?:ingii|wezi kuingia)|(?:can.t|cannot|fail to) (?:join|connect|sign in))\b.{0,34}\b(?:kuingia|kujiunga|kwenye mfumo|wi-?fi|(?:the )?(?:system|network|portal))\b/i;
  if (deviceAccessFailure.test(line)) return 'voucher_stage_unknown';
  if (connectionReport && (guestConnection || signInPage.test(line) && /\bwi-?fi\b/i.test(line)) &&
      (failure.test(line) || /\b(?:inakuja (?:tena|hivyo|iv[y]?o|vile)|tatizo|shida|problem|doesn.t work|happens again)\b/i.test(line))) return 'voucher_stage_unknown';
  if (/\b(?:offline|kimepoteza connection|disconnected)\b/i.test(line) &&
      /\b(?:device|router|kifaa|gateway|ap|eap\d*|access point|mikrotik|cudy)\b/i.test(line)) return 'offline';
  if (/\b(?:router|kifaa|vifaa|access point|switch|eap|devices?)\b.{0,55}\b(?:haiwaki|hakiwaki|hakina umeme|no power|won.t power on|keeps? restarting|turns? on and off)\b/i.test(line)) return 'power';
  const cycling = powerCycle.exec(line);
  if (cycling) {
    const subject = line.slice(0, cycling.index).trim().replace(/^(?:mkuu|kaka|boss)[,.! ]*$/i, '');
    if (!subject || /\b(?:router|kifaa|vifaa|access point|switch|eap|taa|power)\b/i.test(subject)) return 'power';
  }
  return undefined;
}

export function supportQuestion(text: string) {
  return supportWords.test(text) || Boolean(symptomOf(text));
}

/** Remove a campaign block while keeping any message written around it. */
export function stripPromotionalNotice(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const greeting = /^\s*[“"']?(?:habari|hello|hi)[!.]\s*$/i;
  const action = /^\s*(lipia sasa|jiunge sasa|renew now|pay now|subscribe now|pakua sasa|pakua app|download now|get the app)\s*:\s*https?:\/\/[^\s”"]+[”"]?(?:\s+(.+))?\s*$/i;
  for (let start = 0; start < lines.length - 1; start++) {
    if (!greeting.test(lines[start])) continue;
    for (let end = start + 1; end < lines.length && end <= start + 8; end++) {
      if (greeting.test(lines[end])) break;
      const cta = action.exec(lines[end]);
      if (!cta) continue;
      const campaign = lines.slice(start + 1, end).join('\n');
      if (/[?？]|\b(?:naomba|nahitaji|nashindwa|nimejaribu|i need|i can.t|can you)\b/i.test(campaign)) break;
      const download = /^(?:pakua|download|get the app)/i.test(cta[1]);
      const marketing = download
        ? /\b(?:app|application|programu)\b/i.test(campaign) &&
          /\b(?:ofa(?:\s+maalum)?|special offers?|exclusive (?:offers?|deals?))\b/i.test(campaign) &&
          /\b(?:simamia|fuatilia|nunua|manage|track|buy)\b/i.test(campaign)
        : /\b(?:tumekumiss|tumekukosa|we miss you|we missed you)\b/i.test(campaign) &&
          /\b(?:furahia|enjoy|rudi|come back)\b/i.test(campaign);
      if (!marketing) break;
      const trailing = lines.slice(end + 1);
      if (/^\s*[”"']\s*$/.test(trailing[0] ?? '')) trailing.shift();
      const remainder = [...lines.slice(0, start), cta[2] ?? '', ...trailing].join('\n').trim();
      return stripPromotionalNotice(remainder) ?? remainder;
    }
  }
}

/** Notifications and automated messages are excluded from customer turns. */
export function platformNotice(text: string) {
  const body = text.trim();
  if (/^\[WhatsApp template\]$/i.test(body)) return true;
  if (stripPromotionalNotice(body) === '') return true;
  if (/^\*?auto[ -]?reply\*?\s*\r?\n/i.test(body) &&
      /\b(?:thank(?:s| you) for (?:contacting|reaching out)|asante kwa kuwasiliana)\b/i.test(body) &&
      /\n\s*(?:https?:\/\/)?whatauto\.ai\/?$/i.test(body)) return true;
  if (/^hi there!\s*(?:👋\s*)?thanks for reaching out to us\./i.test(body) &&
      /this channel is used for sharing exciting offers and updates\./i.test(text) &&
      /please reach us on\b/i.test(text) && /we look forward to assisting you![\s]*$/i.test(text.trim()) &&
      (text.match(/https?:\/\/[^\s]+/gi)?.length ?? 0) >= 2) return true;
  if (!/lubfy\.online\/admin\/(?:reseller|resellers|withdrawal|agent|onboarding)/i.test(text)) return false;
  if (!/\b(?:new reseller|withdrawal request|agent request|self registration)\b/i.test(text)) return false;
  // A person who forwards the alert and then asks a question still gets an answer.
  if (/\?/.test(text) || supportQuestion(text)) return false;
  return true;
}

/** Remove the app-generated trip details and keep anything the customer wrote. */
export function stripRideShare(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const header = /(?:\b(?:i['’]m|i am) on my way\s*[-–—:]\s*)?\bfollow my Bolt ride:\s*https:\/\/ride\.bolt\.eu\/[^\s]+\s*$/i;
  const start = lines.findIndex(line => header.test(line));
  if (start < 0) return;
  let end = start + 1;
  for (; end < lines.length; end++) {
    const next = lines[end].trim();
    if (next && !/^(?:estimated arrival|drop[ -]?off|vehicle):\s+.+$/i.test(next)) break;
  }
  const prefix = lines[start].replace(header, '').trim();
  return [...lines.slice(0, start), ...(prefix ? [prefix] : []), ...lines.slice(end)].join('\n').trim();
}

export function rideShareReceipt(language: 'sw' | 'en' | undefined) {
  return language === 'sw' ? 'Asante kwa taarifa. Safari njema!' : 'Thanks for the update. Safe travels!';
}

const languageName = '(kiswahili?|swahili?|english|kiingereza)';
const bareLanguage = new RegExp(`^(?:(?:in|kwa)\\s+)?${languageName}(?:[ ,]+(?:uhakika|tafadhali|please|basi|tu))?[.!? ]*$`, 'i');
const spokenLanguage = new RegExp(
  `^(?:(?:in|kwa)\\s+)?${languageName}(?:\\s+language?)?(?:[ ,]+(?:tafadhali|please))?(?:[ ,]+(?:kwa sababu|maana|because|since|co[sz]|cuz)\\s+[^\\n]+)?[.!? ]*$`, 'i',
);
const swLanguageChoice = /^(?:(?:mimi|mm|tafadhali)\s+)?(?:naongea|ninazungumza|(?:unaweza|tunaweza) (?:kuongea|kuzungumza|kujibu)|tuongee|tuzungumze|tuendelee|nijibu|jibu)\s+(?:kwa\s+)?/i;
const enLanguageChoice = /^(?:(?:can|could|may|shall) (?:we|you)|(?:we|you) (?:can|could)|let['’]s|please|i)\s+(?:use|speak|reply|write|talk|chat|discuss?|communicate|continue)\s+(?:(?:in|using)\s+)?/i;

const enStatedLanguage = /^(?:i['’]m|i am)\s+(?:speaking|talking|writing|replying)\s+(?:in\s+)?/i;

export function asksForLocalLanguage(text: string) {
  return /^(?:(?:can|could|may|shall) (?:we|you)|let['’]s|please)\s+(?:use|speak|chat|talk|continue)(?: in)?\s+(?:(?:our|my|the) )?(?:mother (?:language|tongue)|local language)(?: please)?[\s!?,.\p{S}\uFE0F]*$/iu.test(text.trim());
}

export function languagePreference(text: string): 'sw' | 'en' | undefined {
  const value = text.trim().replace(/[\p{S}\uFE0F]+$/u, '').trim();
  const ability = /^(?:do you (?:know|speak|understand)|can you (?:understand|speak)|una(?:jua|elewa|ongea))\s+(kiswahili|swahili|english|kiingereza)[?!. ]*$/i.exec(value);
  if (ability) return /swahili/i.test(ability[1]) ? 'sw' : 'en';
  const bare = bareLanguage.exec(value);
  const conversation = swLanguageChoice.exec(value) ?? enLanguageChoice.exec(value) ?? enStatedLanguage.exec(value);
  const requested = conversation && spokenLanguage.exec(value.slice(conversation[0].length));
  const chosen = bare?.[1] ?? requested?.[1];
  if (chosen) return /^(?:english|kiingereza)$/i.test(chosen) ? 'en' : 'sw';
}

/**
 * "Where do I create the customer account?" is a dashboard question. The word
 * "gateway" in the same sentence is the device they are configuring, not a
 * model they want to buy.
 */
export function accountQuestion(text: string) {
  if (platformNotice(text) || supportQuestion(text)) return false;
  if (/\b(?:bei|price|nunua|buy|order|stock)\b/i.test(text)) return false;
  return /\b(?:accounts?|akaunti|akaunt)\b/i.test(text)
    && /\b(?:wapi|where|jinsi|namna|how|tunafung\w*|tunamtengenez\w*|kufungua|kuunda|create|fungua|inafunguliwa)\b/i.test(text);
}

/**
 * "Does WoteFy work across all of East Africa?" is about where the system
 * operates — a region, country or currency — not about the customer's own site
 * size. The stored "coverage_m" (their 1 km) must not be dragged into this
 * answer, otherwise the bot "remembers but answers the wrong question".
 */
export function regionQuestion(text: string) {
  if (/\b(?:mita|metres?|meters?|mtr|km|kilomit\w*|kilomet\w*)\b/i.test(text)) return false;
  const region = /\b(?:africa|afrika|mashariki|east africa|nchi|country|countries|region|mkoa|currency|currencies|sarafu)\b/i.test(text);
  if (!region) return false;
  return /\b(?:wotefy|lubfy|mfumo|system|billing|malipo|payment|mobile money|mpesa|airtel|orange money|mtn|nafanya kazi|inafanya kazi|unafanya kazi|works?|operate|runs?|supported)\b/i.test(text);
}

/**
 * "Can I make a profit from this business?" is about the viability of the Wi-Fi
 * billing business, not about buying a device. The phrase "naweza pata" must
 * not turn it into a product-availability question ("which product?").
 */
export function profitQuestion(text: string) {
  if (/\b(?:faida|mapato|profit\w*|income|revenue)\b/i.test(text)) {
    return /\b(?:biashara|business|wi[ -]?fi|hotspot|billing|vocha|intaneti|internet|mfumo|system|wotefy|lubfy)\b/i.test(text);
  }
  return /\b(?:biashara|business|wi[ -]?fi|hotspot|billing|vocha)\b/i.test(text) &&
    /\b(?:inalipa|it pays|worth (?:it|starting))\b/i.test(text) &&
    !/\b(?:unalipa(?:je| wapi)|nalipa(?:je| wapi)|kulipia|payment method)\b/i.test(text);
}

export const emailPattern = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u;

/** Email the customer typed, used to find their account. */
export function emailOf(text: string) {
  return emailPattern.exec(text)?.[0]?.toLowerCase();
}

/**
 * A customer telling the bot to stop. Proactive follow-ups must honour this or
 * the number gets reported and banned, so the message is short and unambiguous.
 */
const optOutPhrases = /^(?:(?:tafadhali|please) )?(?:acha|niachie|achana na mimi|stop|leave me alone|unsubscribe|opt[ -]?out|mute|sitaki (?:ujumbe|kuendelea|kupokea ujumbe)|acha (?:kunijibu|kunitumia(?: ujumbe)?|kunitaarifu)|usinijibu|usinitumie(?: ujumbe)?|stop (?:messaging|contacting|texting)(?: me)?|stop sending me messages)(?:\s+(?:tena|tafadhali|please))?$/i;
export function optOutRequest(text: string) {
  const normalized = text.trim().replace(/^(?:bye|goodbye|kwaheri|kwa heri)(?:[,.!]+\s*|\s+)/i, '')
    .replace(/[.!]+$/, '').replace(/\s+/g, ' ');
  return optOutPhrases.test(normalized);
}

/** Evaluate each original message before the debounce batch is joined or truncated. */
export function latestConsent(messages: { body: string }[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = messages[i].body.trim();
    if (optOutRequest(text)) return 'stop';
    if (/^(?:anza|endelea|start|resume|nirudishe|anza kunijibu|resume replies)[.! ]*$/i.test(text)) return 'resume';
  }
}

// Not everyone on this number is buying. "Mambo", "vipi" or "poa" is a person
// saying hello, and answers itself — a pitch there reads like a call centre and
// loses the friendly chats that later turn into customers.
const smallTalkWords = new Set([
  'mambo', 'mamboo', 'mamboz', 'vipi', 'vpp', 'vip', 'niaje', 'sasa', 'habari', 'hujambo', 'sijambo',
  'shikamoo', 'marahaba', 'salama', 'poa', 'safi', 'fresh', 'nzuri', 'sana', 'asante', 'ahsante', 'shukran', 'uko', 'mko',
  'thank', 'you', 'thanks', 'thx',
  'karibu', 'ok', 'okay', 'sawa', 'ndio', 'yes', 'hello', 'hi', 'hey', 'yo', 'sup', 'good',
  'morning', 'afternoon', 'evening', 'night', 'asubuhi', 'mchana', 'jioni', 'usiku', 'mwema', 'chief', 'mzee', 'bro',
  'brother', 'dada', 'kaka', 'mkuu', 'ndugu', 'yako', 'za', 'tu', 'je', 'basi', 'haya', 'aisee', 'dah', 'vizuri',
]);
const greetingWord = /^(mambo+|vipi|vpp|niaje|habari|hujambo|sijambo|shikamoo|salama|poa|safi|nzuri|hello+|hi+|hey+|yo|sup|sasa|morning|afternoon|evening|asubuhi|mchana|jioni|usiku|night|a[h]?sante|shukran|thanks|thank|thx|kaka|dada|mkuu|boss|bro|brother|chief|mzee)$/;
export function normalizedSmallTalk(text: string) {
  return text.toLowerCase().replace(/\b(?:hbar|habar|habali)\b/g, 'habari')
    .replace(/\bmamb\b/g, 'mambo').replace(/\b(?:vp|vpp|vip)\b/g, 'vipi')
    .replace(/\b(?:pow|powa)\b/g, 'poa').replace(/\b(?:usku|usik)\b/g, 'usiku')
    .replace(/\b(?:kiongoz[i]?|bosi|kamanda|tajiri|mheshimiwa)\b/g, 'mkuu')
    .replace(/\boky\b/g, 'okay').replace(/\bkwema\b/g, 'salama').replace(/\bhellow\b/g, 'hello');
}

export function conversationalReaction(text: string) {
  if (/^(?:🤝[🏻-🏿\uFE0F]?\s*)+$/u.test(text.trim())) return 'receipt';
  const plain = text.trim().replace(/[\s,.!\u2026\p{S}\uFE0F]+$/u, '');
  if (/^(?:(?:sawa|ok(?:ay)?|poa)[, ]+)?(?:(?:ni?|tu)ta(?:ku|wa)(?:ambia|julisha|jibu)|(?:ni?|tu)takwambia|i(?:['’]ll| will) (?:let you know|get back to you))(?:[, ]+(?:baadaye|baadae|kesho|later|tomorrow|mkuu|kaka|boss|asante|thanks))*$/i.test(plain)) return 'deferred';
  if (/^(?:sawa|ok(?:ay)?|got it)(?:\s+(?:mkuu|kaka|ndugu|dada|boss))?$/i.test(plain)) return 'receipt';
  if (/^(?:h?m{2,}h?|a{2,}h+|eh+)(?:\s+(?:mkuu|kaka|ndugu|dada|boss))?$/i.test(plain)) return 'hesitation';
}

export function isFarewell(text: string) {
  return /^(?:(?:poa|sawa|okay|ok)[, ]+)?(?:usiku mwema|good night)(?:[, ]+(?:mkuu|kaka|dada|boss|ndugu))?[.! ]*$/i.test(normalizedSmallTalk(text).trim());
}

/** A message that is only a greeting, an acknowledgement or a thank-you. */
export function smallTalkOnly(text: string) {
  const words = normalizedSmallTalk(text).replace(/[^\p{L}\p{N}\s]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return false;
  if (!words.every(word => smallTalkWords.has(word))) return false;
  return words.some(word => greetingWord.test(word));
}

/** Answer in the same register the person used, then leave the door open. */
export function smallTalkReply(text: string, say: (sw: string, en: string) => string, last?: string) {
  if (isFarewell(text)) return say('Asante, usiku mwema pia!', 'Good night to you too!');
  const lower = normalizedSmallTalk(text);
  const base = (() => {
    if (/^(?:uko|mko)\s+(?:poa|safi|salama|vizuri)(?:\s+(?:je|mkuu|kaka))?[.!? ]*$/i.test(lower.trim())) {
      return say('Niko poa, asante! Nikusaidie nini leo?', 'I’m well, thanks! How can I help today?');
    }
    if (/^(?:(?:ok(?:ay)?|sawa|poa)[, ]+)?(?:a[h]?sante|shukran|thank you|thanks|thx)\b/.test(lower.trim())) {
      return say('Karibu sana!', 'You’re welcome!');
    }
    if (/\bshikamoo\b/.test(lower)) {
      return say('Marahaba! Karibu — niambie, nikusaidie nini leo?',
        'Hello! Welcome — tell me, what can I help you with today?');
    }
    if (/\b(poa|safi|fresh|nzuri)\b/.test(lower) && !/\b(mambo|vipi|habari)\b/.test(lower)) {
      return say('Vizuri! Karibu — niambie unahitaji nini.',
        'Good to hear! Welcome — tell me what you need.');
    }
    if (/\b(mambo|vipi|vpp|niaje|sup|yo|hi|hey|hello)\b/.test(lower)) {
      return say('Mambo! Poa sana, karibu. Niambie — nikusaidie nini leo?',
        'Hey! All good here. Tell me — what can I help you with today?');
    }
    if (/\b(habari|hujambo|salama|asubuhi|mchana|jioni|morning|afternoon|evening)\b/.test(lower)) {
      return say('Habari! Nzuri, asante. Karibu — nikusaidie nini leo?',
        'Hello! Very well, thanks. Welcome — what can I help you with today?');
    }
    if (/^(sawa|ok|okay|haya|ndio|yes)\b/.test(lower.trim())) {
      return say('Sawa! Nipo hapa — niambie unahitaji nini.',
        'Alright! I’m here — tell me what you need.');
    }
    return say('Karibu! Niambie — nikusaidie nini leo?',
      'Welcome! Tell me — what can I help you with today?');
  })();
  // A returning customer greets again weeks later; picking the thread up is what
  // makes the memory feel like a person rather than a database.
  const thanks = /^(asante|shukran|thank you|thanks|thx)\b/.test(lower.trim());
  return !last || thanks ? base
    : base + say(`\n\nTulikuwa tunaangalia ${last} — ungependa tuendelee na hiyo?`,
      `\n\nWe were looking at ${last} — would you like to continue with it?`);
}

/** What the customer said about their own site, kept between turns. */
export type CustomerProfile = { equipment?: string; budget?: string; useCase?: string };

/** Only use readable contact names and handles. Never derive a name from a JID or email. */
export function customerAddress(value: string | null | undefined) {
  const name = value?.normalize('NFC').replace(/\p{Extended_Pictographic}|[\uFE0E\uFE0F\u200D]/gu, '')
    .trim().replace(/\s+/g, ' ');
  if (!name || name.length > 45 || /^(?:unknown|customer|mteja|business|whatsapp|user|admin|support|shop|connect solution|csbot)(?:\s|$)/i.test(name)) return;
  if (/^@[\p{L}][\p{L}\p{N}_.]{1,24}$/u.test(name) ||
      /^[\p{L}][\p{L}\p{N}]{1,14}[_\.][\p{L}\p{N}_]{1,10}$/u.test(name)) return name;
  if (!/^[\p{L}\p{M}][\p{L}\p{M}'’-]*(?: [\p{L}\p{M}][\p{L}\p{M}'’-]*){0,2}$/u.test(name)) return;
  return name.split(' ')[0];
}

export function introducedName(text: string) {
  return customerAddress(/^(?:(?:habari|hello|hi|mambo)[!, ]+)?(?:naitwa|jina langu ni|niite|my name is|call me)\s+([^.!?\n]{2,45})[.! ]*$/iu.exec(text.trim())?.[1]);
}

export function deviceIdentificationPrompt(say: (sw: string, en: string) => string) {
  return say('Ukiweza, tuma picha ya kifaa au lebo iliyo chini au nyuma yake. Kama bado unachagua, niambie unataka kifaa kifanye nini.',
    'If you can, send a photo of the device or the label underneath or on the back. If you’re still choosing, tell me what you need it to do.');
}

export function customerProfile(text: string, previous: CustomerProfile | undefined) {
  const profile: CustomerProfile = { ...previous };
  for (const line of text.split(/\n+|(?<=[.!?])\s+/)) {
    const statement = line.trim();
    if (!statement || statement.endsWith('?')) continue;
    if (/\b(?:bajeti (?:yangu|yetu|ni|ya)|my budget|our budget|budget is)\b/i.test(statement) &&
        /\d/.test(statement)) profile.budget = statement.slice(0, 160);
    if (/\b(?:sasa natumia|natumia|tunatumia|ninatumia|nina|tuna|tayari nina|i have|we have|i use|we use)\b/i.test(statement) &&
        modelName.test(statement)) profile.equipment = statement.slice(0, 200);
    if (/\b(?:nataka|ninataka|tunahitaji|lengo langu|i want|we want|i need|we need)\b.*\b(?:hotspot|wifi|wi-fi|wageni|hotel|shule|biashara|guest|guests|school)\b/i.test(statement)) {
      profile.useCase = statement.slice(0, 200);
    }
  }
  return Object.keys(profile).length ? profile : undefined;
}

// Kiswahili and English markers. A bare model name carries neither, so the chat
// keeps the language it started in instead of flipping to English mid-order.
const swMarkers = /\b(naomba|nahitaji|ninahitaji|natak(?:a)?|kuadd|bei|gani|ngapi|tafadhali|a[h]?sante|sawa|ndio|habari|mambo|vipi|je|kwa|ya|za|nini|wapi|lini|kwanini|niletee|nipe|niambie|nijibu|tafuta|ipo|zipo|haipo|hauna|mna|una|nina|sina|kama|lakini|bado|hii|hiyo|hizo|zile|wanangu|mimi|wewe|zote|yote|kifaa|bidhaa|pamoja|maelezo|sifa|hadi)\b/i;
// "details" and "specs" are typed by Kiswahili speakers too ("niambie details zote"),
// so they say nothing about the language. Only unambiguously English words do.
const enMarkers = /\b(the|please|how|what|which|where|when|why|price|cost|stock|available|need|want|does|can|could|would|thanks|thank|hello|hi|hey|are|your|more|other|my name is|call me|won.t|shows? an error)\b/i;

/** The language the customer just wrote, when the message makes it obvious. */
export function messageLanguage(text: string): 'sw' | 'en' | undefined {
  const explicit = languagePreference(text);
  if (explicit) return explicit;
  if (smallTalkOnly(text)) {
    const greeting = normalizedSmallTalk(text);
    if (/\b(?:habari|mambo|vipi|niaje|salama|hujambo|sijambo|shikamoo|usiku mwema|(?:uko|mko)\s+(?:poa|safi|vizuri))\b/.test(greeting)) return 'sw';
    if (/\b(?:good night|hello)\b/.test(greeting)) return 'en';
  }
  // The support link can supply the English prefix independently of the sender's language.
  const content = text.replace(/^(?:hi|hello)[, ]+(?:(?:ss[ -]?domada|wote[ -]?fy|lub[ -]?fy)\s+)?support[,!: ]+i need help with\b[\s:,.-]*/i, '');
  const prefilled = content !== text;
  text = content;
  const sw = swMarkers.test(text) || powerCycle.test(text) ||
    /\b(?:anakatwa|wanakatwa|akilipia|akilipa|makato|malipo|mteja h?aungi|wateja h?awaungi|kuunga simu?|nmetoa|nimetoa|nilitoa|najaribu|ninajaribu|nashindwa|inakataa|imekataa|kutoa (?:pesa|fedha|h?ela)|mda mrefu|(?:shida|tatizo) (?:nin|nn))\b/i.test(text);
  const en = enMarkers.test(text) || /\b(?:phones?|devices?)\b.{0,30}\b(?:can.t|cannot) (?:join|connect)\b/i.test(text) ||
    /^(?:about\s+(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)\b|(?:i|we)\s+(?:already\s+)?(?:use|have)\b|(?:i(?:'m| am)|we(?:'re| are))\s+(?:already\s+)?using\b)/i.test(text.trim());
  if (sw && !en) return 'sw';
  if (en && !sw) return 'en';
  if (prefilled && !sw && !en) return 'en';
  return undefined;
}

export function adEnquiry(text: string) {
  return /\b(?:tangazo|advertisement|saw your ad|your ad|came from (?:facebook|instagram)|naomba maelezo zaidi|(?:i(?:'m| am) )?interested|more (?:info|information))\b/i.test(text);
}

// A prospective fee question is different from a debit dispute or a failed payment.
export function asksGuestCheckoutFee(text: string) {
  if (/\b(?:mara mbili|bila idhini|haja\w+|haija\w+|hakuna|imeshindwa|imegoma|inagoma|failed|twice|unauthori[sz]ed|not received|but|lakini|ninachopokea|my payout|refund)\b/i.test(text)) return false;
  const sw = /\b(?:mteja|wateja)\b/i.test(text) &&
    /\b(?:malipo|akilipa|wakilipa|analipia|anapolipa|akilipia|wakilipia|wanapolipa)\b/i.test(text) &&
    /\b(?:anakatwa|wanakatwa|atakatwa|watakatwa|hukatwa|makato|ada ya ziada)\b/i.test(text);
  const en = /\b(?:guest|customer|customers|guests)\b/i.test(text) &&
    /\b(?:charged extra|pay extra|charged a fee|pay a fee|checkout fee|payment fee)\b/i.test(text);
  return (sw || en) && /\?|\b(?:je|mbona|kwanini|ngapi|kiasi gani|akifanya|akilipa|how|does|will|why|is the customer)\b/i.test(text);
}
