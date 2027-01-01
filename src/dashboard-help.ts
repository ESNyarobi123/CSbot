import { platformSelection, supportQuestion, symptomOf, systemFrom, systemLabel, voucherCreationRequested } from './customer-text.js';

export const dashboardTopics = ['guest_unblock', 'site_inventory', 'site_performance', 'site_sales', 'sales_payment', 'sales_demand', 'site_discovery', 'arrival_sms', 'join_wifi_qr', 'guest_access_control', 'package_change', 'portal_packages', 'voucher_creation', 'voucher_creation_package', 'voucher_availability', 'subscription_change', 'renewal_scope', 'guest_renewal', 'subscription_renewal', 'subscription_renewal_timing', 'account_password', 'agent_referral', 'agent_application', 'speed_change', 'guest_speed_scope', 'client_speed_limit', 'package_speed', 'speed_mismatch', 'connection_speed', 'bandwidth', 'live_rate', 'data_usage', 'qr', 'portal_qr', 'access_qr', 'network_address', 'controller_address', 'device_address', 'wan_address', 'capabilities'] as const;
type DashboardTopic = typeof dashboardTopics[number];
export type DashboardQuestion = 'guest_unblock_platform' | 'connected_clients_platform' | 'qr_purpose' | 'usage_measure' | 'speed_scope' | 'guest_speed_scope' | 'client_speed_platform' | 'sales_step' | 'sales_checkout' | 'package_kind' | 'site_discovery' | 'site_inventory_platform' | 'online_devices_platform' | 'voucher_creation_platform' | 'voucher_creation_package' | 'network_address' | 'controller_platform' | 'renewal_scope' | 'renewal_platform' | 'renewal_timing_platform' | 'guest_access_platform' | 'password_scope' | 'referral_platform' | 'agent_application_platform' | 'pending_payment_type' | 'pending_withdrawal_details' | 'pending_payment_details' | 'pending_balance_details' | 'pending_balance_overview' | 'pending_status_screen';
type System = 'wotefy' | 'lubfy' | '';
type Say = (sw: string, en: string) => string;
export type DeviceAddressContext = { model: string; noController?: boolean };

const ipAddress = /\bi\.?p\.?(?:v[46])?\b|\binform (?:url|host)\b/i;
const wanAddress = /\b(?:wan|public|ya nje|ya intaneti|ya internet)\b/i;
const noController = /\b(?:(?:sina|hatuna|bila) (?:ya )?|without (?:an? |the )?|(?:do not|don['’]t) have (?:an? |the )?)(?:omada )?controller\b/i;
const addressLocation = /\b(?:(?:na|nina|nita|ku)(?:ipata|iona|itafuta)(?:je)?|where|look for|find|check|locate|wapi)\b/i;
const changesAddress = /\b(?:kubadi(?:r[il]?|li(?:sha)?)|badili(?:sha)?|kuweka|kuunganisha|configure|assign|change|set|static|reset|ping)\b/i;

export function deviceAddressFollowUp(text: string, context: DeviceAddressContext, say: Say) {
  if (wanAddress.test(text)) return;
  const inform = /\binform (?:url|host)\b/i.test(text);
  if (inform && !systemFrom(text) && /\b(?:ndiyo|ndio|ni sawa|tofauti|same|difference|is (?:it|that|this))\b/i.test(text)) return { context, body: say(
    `IP ya ${context.model} ni anwani ya AP kwenye mtandao wako. *Inform URL* inaelekeza AP kwenye Omada Controller. Kwa Inform URL, tumia anwani iliyo kwenye mwongozo wa kuongeza kifaa kwa site yako.`,
    `The IP of your ${context.model} is the AP’s address on your network. The *Inform URL* points the AP to Omada Controller. Use the Inform URL from the device setup guide for your site.`) };
  if (inform || /\b(?:ip (?:ya|of) (?:(?:hii|the|my) )?(?:router|controller|simu|phone)|(?:router|controller|phone)(?:['’]s)? ip)\b/i.test(text) ||
      changesAddress.test(text)) return;
  const withoutController = noController.test(text);
  const refersToAddress = ipAddress.test(text) ||
    /^(?:(?:na|basi|sasa|so|and)\s+)?(?:(?:na|nina|nita)(?:ipata|iona|itafuta)(?:je)?\b|where (?:do|can) i (?:find|see|check) (?:it|that)\b)/i.test(text.trim());
  const onlyNoController = withoutController &&
    /^(?:i )?(?:sina|hatuna|bila|without|do not have|don['’]t have) (?:ya |an? |the )?(?:omada )?controller[.!? ]*$/i.test(text.trim());
  if (refersToAddress || onlyNoController || withoutController && addressLocation.test(text)) {
    return deviceAddressHelp({ ...context, noController: withoutController || context.noController }, say,
      withoutController || /\b(?:simu|phone|mobile)\b/i.test(text));
  }
}

export function deviceAddressHelp(context: DeviceAddressContext, say: Say, fromPhone = false) {
  const { model } = context;
  const body = context.noController || fromPhone ? say(
    `Unganisha simu kwenye Wi-Fi ya site. Kwenye taarifa za Wi-Fi angalia *Gateway* au *Router*, kisha fungua anwani hiyo kwenye browser. Ukiingia kwenye router, fungua *DHCP Client List* au *Connected Devices* na linganisha MAC iliyo kwenye lebo ya ${model}. IP iliyo kando ya MAC hiyo ndiyo ya AP.`,
    `Connect your phone to the site’s Wi-Fi. In the Wi-Fi details, look for *Gateway* or *Router* and open that address in your browser. After signing into the router, open *DHCP Client List* or *Connected Devices* and match the MAC on the ${model} label. The IP next to it is the AP’s address.`) : say(
    `Kwa ${model}, fungua *Devices* kwenye site husika ya Omada Controller, chagua AP hiyo na uangalie *IP Address*. Kama bado haipo kwenye Controller, linganisha MAC iliyo kwenye lebo na orodha ya vifaa vilivyounganishwa kwenye router yako.`,
    `For ${model}, open *Devices* on the correct Omada site, select the AP, and check *IP Address*. If it isn’t in the controller yet, match the MAC on its label to the router’s connected-device list.`);
  return { body, context };
}

const portalQr = /\b(?:portal|ssid|jiunga|connect to|join|hotspot)\b/i;
const accessQr = /\b(?:login|log in|sign in|voucher|vocha|malipo|payment|kuingia|kulipa|kuponi)\b/i;
const arrivals = /\b(?:akifika|wakifika|anapofika|wanapofika|ana(?:p|v)yofika|mahali alipo|eneo langu|arriv(?:e|es|ing)|walk(?:s|ing)? in|in the area|nearby)\b/i;
const sms = /\b(?:sms|text messages?)\b/i;
const beforeJoining = /\b(?:kabla ya (?:kuingia|kujiunga|kuunganisha)|asipoingia|sio hadi aingie|before (?:they |users? )?(?:join|connect))\b/i;
const wifiService = /\b(?:wi-?fi|internet|intaneti|hotspot)\b/i;
const completedCheckout = /\b(?:payment|purchase|transaction|checkout)\s+(?:(?:has|was|went|is)\s+)?(?:gone through|went through|complete[ds]?|successful(?:ly)?|succeeded)\b|\b(?:muamala|malipo)\s+(?:umefanikiwa|yamefanikiwa|umekamilika|yamekamilika)\b/i;
const packageChange = /\b(?:kubadi(?:r[il]?|li(?:sha)?)|badili(?:sha)?|change|edit|adjust|modify|update|switch|upgrade)\b/i;
const packageObject = /\b(?:vifurushi|kifurushi|packages?|passes|plans?|mpango|subscription)\b/i;
const customerPackages = /\b(?:wateja|wageni|portal|hotspot|day pass|vocha|voucher|customers?|guests?)\b/i;
const accountPlan = /\b(?:subscription|mpango wa (?:mfumo|akaunti)|plan (?:yangu|yetu|ya (?:mfumo|akaunti|mwezi|wote[ -]?fy|lub[ -]?fy))|(?:my|our) plan|(?:monthly|account|platform|reseller) plan)\b/i;

const mailboxAnswer = /^(?:(?:ni|ya|kwa|my|the)\s+)*(?:gmail|outlook|yahoo(?: mail)?|email|inbox|barua pepe)(?:\s+yangu)?[.! ]*$/i;
const namedMailbox = /\b(?:gmail|outlook|yahoo(?: mail)?|email inbox|akaunti ya barua pepe)\b/i;
const passwordRequest = /\b(?:password|paswed|nenosiri|nywila)\b/i;
const passwordAction = /\b(?:kubadi(?:r[il]?|li(?:sha)?)|badili(?:sha)?|nimesahau|nimesaua|sikumbuki|sija(?:jua|elewa)|sijui|forgot|forgotten|reset|change|update)\b/i;
const whereToStart = /^(?:sijui pa kuanzia|naanzia wapi|where do i start)[.!? ]*$/i;

export function passwordSystemFor(text: string) {
  const mailboxPassword = /\b(?:password|nenosiri|nywila) (?:ya|la|for|of) (?:gmail|outlook|yahoo)\b|\b(?:gmail|outlook|yahoo(?: mail)?) (?:password|nenosiri|nywila)\b/i;
  return mailboxPassword.test(text) ? '' : systemFrom(text);
}

export function passwordScopeFromHistory(history: readonly { direction: 'inbound' | 'outbound'; body: string }[]) {
  const preceding = history.at(-2);
  if (history.at(-1)?.direction !== 'outbound' || preceding?.direction !== 'inbound') return;
  // The customer can ask where to start before giving the account name.
  const request = whereToStart.test(preceding.body.trim()) && history.at(-3)?.direction === 'outbound'
    ? history.at(-4) : preceding;
  if (request?.direction === 'inbound' && dashboardTopic(request.body) === 'account_password' &&
      pendingDashboardQuestion('account_password', passwordSystemFor(request.body), request.body) === 'password_scope') {
    return 'password_scope' as const;
  }
}

export function passwordRecoveryIssue(text: string, platform?: Exclude<System, ''>) {
  if (/\b(?:pin|malipo|payment|checkout|wallet|muamala|transaction|voucher|vocha|invoice)\b/i.test(text) ||
      (systemFrom(text) && !passwordSystemFor(text))) return;
  const system = systemFrom(text) || platform;
  if (!system) return;
  if (platform && /^(?:(?:(?:hii|hiyo|my|the) )?(?:code|kodi|msimbo|otp)(?: (?:ni|yangu|is))?[ :]+)?\d{6}[.! ]*$/i.test(text.trim())) {
    return { system, stage: 'private_code' as const };
  }
  const email = /\b(?:email|imeli|inbox|barua pepe|gmail)\b/i.test(text);
  const reset = /\b(?:reset|forgot password|kubadi\w* nenosiri|recovery)\b/i.test(text);
  const code = /\b(?:code|kodi|msimbo|otp|verification)\b/i.test(text);
  if (email && /\b(?:sina (?:access|ufikiaji)|siwezi kuingia|siipati tena|siitumii tena|nimepoteza (?:access|uwezo)|no longer (?:have access|use)|(?:can.t|cannot) access|lost access|(?:don.t|do not) have access)(?:\s+(?:ya|wa|kwenye|kwa|hiyo|ile|to|that|the|my|registered|account)){0,5}\s+(?:email|imeli|inbox|barua pepe|gmail)\b/i.test(text)) {
    return { system, stage: 'no_mailbox' as const };
  }
  if ((email || code) && (reset || platform) &&
      /\b(?:sija(?:ipata|pata|pokea)|haija(?:ja|fika|ingia|tumwa)|ha[iu]fiki|haitumiwi|haiingii|(?:didn.t|did not|haven.t|have not) (?:get|receive|arrive)|(?:never|not) (?:received|arrived|sent|got|getting)|missing)\b/i.test(text)) {
    return { system, stage: 'missing_code' as const };
  }
  if (platform && (/^(?:na)?bonyeza wapi(?: (?:hapo|sasa))?[.!? ]*$/i.test(text.trim()) || whereToStart.test(text.trim()))) {
    return { system, stage: 'find_reset' as const };
  }
}

export function passwordRecoveryHelp(system: Exclude<System, ''>, stage: 'missing_code' | 'find_reset' | 'private_code', say: Say) {
  if (stage === 'private_code') return say(
    'Weka code kwenye ukurasa rasmi wa kurejesha nenosiri pekee. Usitume code hapa kwenye WhatsApp.',
    'Enter the code only on the official password reset page. Keep it out of this WhatsApp chat.');
  const platform = system === 'wotefy' ? 'WoteFy' : 'LubFy';
  if (stage === 'find_reset') return say(
    `Kwenye ukurasa rasmi wa kuingia ${platform}, bonyeza *Forgot password?* kisha andika email uliyotumia kusajili akaunti. Code ikifika, iandike kwenye ukurasa huo.`,
    `On the official ${platform} sign-in page, choose *Forgot password?* and enter the email you registered with. When the code arrives, enter it on that page.`);
  return say(
    `Kagua kama umeandika email uliyosajili nayo ${platform}, kisha angalia *Spam* au *Junk*. Kitufe cha *Resend code* kikipatikana, unaweza kuomba code mpya na kutumia code ya mwisho kwenye ukurasa rasmi pekee.`,
    `Check that you entered the email registered with ${platform}, then look in *Spam* or *Junk*. If *Resend code* is available, request a new code and enter the latest code only on the official page.`);
}

const renewalTerms = /\b(?:renew(?:al|ing)?|reactivat\w+|kuhuisha|kuongeza muda|muda (?:wake )?umeisha|imeisha muda|expired|kuendelea kutumia)\b/i;
const paymentSteps = /\b(?:jinsi (?:ya\s*|yakulipa)|namna (?:ya\s*)?(?:kulipa|kulipia)|nalipi?a(?:je| vipi)|nilipa(?:je| vipi)|hatua gani|step gani|how (?:to|do i|can i)|what (?:do i|steps?))\b/i;
const payingPlan = /\b(?:(?:ya)?kulip(?:a|ia)|nalip(?:a|aje|iaje|ie)|nilip(?:a|aje)|pay(?:ing|ment)?)\b/i;

function comparedRates(text: string) {
  const [configured, test] = text.split(/\s+\b(?:ila|lakini|but|while)\b\s+|,\s+/, 2);
  if (!test || !/\b(?:nimeweka|nimeset|nime-set|niliweka|niliset|kikomo|limit|set|configured|capped)\b/i.test(configured) ||
      !/\b(?:na(?:pata|soma|pima)|ina(?:pata|soma|onyesha)|wanapata|speed\s*test|test|measured|getting|get|gets|got|shows?|reading)\b/i.test(test)) return;
  const reading = (clause: string) => {
    const matches = [...clause.matchAll(/\b(\d+(?:[.,]\d+)?)\s*Mbps\b/gi)];
    const value = matches.length === 1 ? Number(matches[0][1].replace(',', '.')) : NaN;
    return Number.isFinite(value) ? value : undefined;
  };
  const limit = reading(configured);
  const measured = reading(test);
  if (limit === undefined || measured === undefined) return;
  const download = /\b(?:download|downlink)\b/i;
  const upload = /\b(?:upload|uplink)\b/i;
  const mixed = download.test(configured) && upload.test(test) || upload.test(configured) && download.test(test);
  return { limit, measured, mixed };
}

function speedTopic(text: string, pending?: DashboardQuestion): DashboardTopic | undefined {
  if (symptomOf(text) || /\b(?:bei|price|cost|invoice|proforma|ninunue|nunua|buy)\b/i.test(text)) return;
  if (comparedRates(text)) return 'speed_mismatch';
  const actualRate = /\b(?:mbps (?:halisi|za sasa)|kasi (?:halisi|inayotumika sasa)|actual (?:speed|mbps|throughput)|(?:current|live) (?:mbps|throughput))\b/i.test(text);
  if (actualRate && /\b(?:wapi|naonaje|naziona|naweza kuona|where|how (?:do|can) (?:i|we) (?:see|view|check))\b/i.test(text)) return 'live_rate';
  const change = /\b(?:(?:ku)?(?:ongeza|badilisha|weka|punguza|seti?|dhibiti)|kue+ka|iongeze(?:ke)?|kupandisha|kushusha|ku[ -]seti?|increas\w*|rais\w*|boost\w*|upgrad\w*|chang\w*|set|adjust\w*|reduc\w*|lower\w*|throttl\w*|cap\w*|limit(?:ing)? (?:the |their |a guest.s )?(?:speed|bandwidth|download|upload))\b/i.test(text);
  const individual = /\b(?:mteja|mtu|mtumiaji|kifaa) (?:mmoja|kimoja|huyu|huyo|hiki)(?: tu)?\b|\b(?:one|this|that|a specific|a single) (?:heavy |particular )?(?:guest|user|customer|client|device)\b/i.test(text);
  const guest = !accountPlan.test(text) && /\b(?:vocha|vouchers?|kifurushi|vifurushi|packages?|kwa kila (?:mteja|mtumiaji)|wateja wote|per (?:user|guest|customer|client)|for (?:each|every|my) (?:customers?|guests?|users?|clients?))\b/i.test(text);
  const upstream = /\b(?:isp|fiber|fibre|mtoa huduma|line ya intaneti|internet line|broadband|eneo zima|site nzima|whole (?:site|network))\b/i.test(text);
  const guestMention = !accountPlan.test(text) && /\b(?:mteja|wateja|mtumiaji|watumiaji|guest|client|customer|users?)\b/i.test(text);
  const rate = /\b(?:mbps|bandwidth|speed limit|kikomo cha kasi)\b/i.test(text) ||
    (/\b(?:kasi|speed)\b/i.test(text) && (individual || guest || guestMention || upstream || /\b(?:wi-?fi|router|intaneti|internet|access point|device|kifaa)\b/i.test(text)));
  if (rate && change) {
    const comparesSetting = /\b(?:zile zile|zilezile|the same as|match (?:the setting|what i set))\b/i.test(text) &&
      /\b(?:apps?|dashboard|settings)\b/i.test(text);
    if (individual && !upstream) return 'client_speed_limit';
    if ((guest || comparesSetting) && !upstream) return 'package_speed';
    if (guestMention && !upstream) return 'guest_speed_scope';
    if (upstream && !guest) return 'connection_speed';
    return 'speed_change';
  }
  const reply = text.trim().replace(/[.!?]+$/, '').trim();
  if (pending === 'client_speed_platform' && platformSelection(reply)) return 'client_speed_limit';
  if (pending !== 'speed_scope' && pending !== 'guest_speed_scope') return;
  if (pending === 'guest_speed_scope' && platformSelection(reply)) return 'guest_speed_scope';
  if (/^(?:(?:ni|ya|kwa|for|the)\s+)*(?:mmoja|mteja (?:mmoja|huyo|huyu)|kifaa kimoja|huyo|one(?: (?:guest|user|customer|device))?|just one)(?:\s+(?:tu|mkuu|kaka|boss))*$/i.test(reply)) return 'client_speed_limit';
  if (/^(?:(?:ni|ya|kwa|for|the)\s+)*(?:vocha|kifurushi(?: cha (?:wateja|mteja))?|vifurushi(?: vya wateja)?|(?:kila )?(?:mteja|wateja)|wateja wote|(?:(?:each|every) )?(?:guests?|customers?|users?)|(?:guest )?packages?)(?:\s+(?:mkuu|kaka|boss))?$/i.test(reply)) return 'package_speed';
  if (/^(?:(?:ni|ya|kwa|for|the|kasi ya)\s+)*(?:site nzima|eneo zima|intaneti yote|(?:whole |entire )?(?:site|network)|(?:my )?internet(?: line)?)(?:\s+(?:mkuu|kaka|boss))?$/i.test(reply)) return 'connection_speed';
}

function subscriptionRenewal(text: string) {
  const account = accountPlan.test(text) || /\b(?:mfumo|billing (?:system|plan)|subscription)\b/i.test(text) || Boolean(systemFrom(text));
  if (!account || /\b(?:nimelipa|nimeshalipa|already paid|pending|vocha|vouchers?|guest (?:pass|plan|package)|(?:kifurushi|vifurushi) (?:vya|cha) (?:mteja|wateja)|router|access point|ufungaji|installation)\b/i.test(text)) return false;
  if (/\b(?:nataka|nahitaji|naomba)\s+(?:ni|ku)lip(?:e|a|ie|ia)\b/i.test(text) && accountPlan.test(text)) return true;
  if (/\b(?:[iu]na|hu|[iu]ta)lip(?:iw|w)(?:aje|a (?:vipi|vp|je|namna gani))\b/i.test(text) &&
      !/\b(?:mteja|wateja|commission|kamisheni|wakala|withdrawal|payout)\b/i.test(text)) return true;
  return (paymentSteps.test(text) && payingPlan.test(text)) || renewalTerms.test(text) &&
    (payingPlan.test(text) || /\b(?:renew|reactivat\w+|kuhuisha|kuongeza muda)\b/i.test(text));
}

function renewalTiming(text: string, followsRenewal: boolean) {
  if (/\b(?:nimelipa|nimeshalipa|already paid|pending|vocha|vouchers?|kifurushi cha (?:mteja|wageni)|guest (?:pass|plan|package)|invoice|proforma)\b/i.test(text)) return false;
  const platformPlan = accountPlan.test(text) || Boolean(systemFrom(text)) || /\b(?:billing(?: yangu| yetu| system| plan)|mpango wangu)\b/i.test(text);
  const payment = /\b(?:renew\w*|kuhuisha|(?:ni(?:ki|ta|na)|ku)lip(?:a|ia)|pay(?:ing)?)\b/i.test(text);
  const early = /\b(?:mapema|kabla (?:ya (?:muda|tarehe|kuisha)|muda|haijaisha|haujaisha)|early|before (?:it |the plan |my plan )?(?:expir\w*|end\w*|runs out))\b/i.test(text);
  const period = /\b(?:siku (?:zangu|zetu|zilizobaki|zilizosalia)|bado siku\s*\d+|siku\s*\d+\s*(?:zimebaki|zilizobaki|kuisha)|muda (?:uliobaki|unaobaki|mpya)|tarehe (?:ya )?(?:mwisho|kuisha)|(?:kipindi|mwezi) mpya (?:unaanza|kinaanza|itaanza|utaanza)|itasogezwa|nitasogeze\w*|zitasogezwa|remaining (?:days|time)|days (?:left|remaining)|carry over|roll over|expiry date|when (?:will|does) (?:it|the new period) (?:start|end))\b/i.test(text);
  return (platformPlan || followsRenewal) && (period && (payment || followsRenewal) || payment && early && !paymentSteps.test(text));
}
const duration = /\b(?:(saa|masaa|dakika|siku)\s*(\d{1,5})|(\d{1,5})\s*(hours?|hrs?|h|minutes?|mins?|days?))\b/gi;

function requestedDuration(text: string) {
  const target = [...text.matchAll(/\b(?:kwenda|mpaka|hadi|to|niweke|weka|set(?: it to)?)\s+(?=saa|masaa|dakika|siku|\d)/gi)].at(-1);
  const targetClause = target ? text.slice(target.index + target[0].length) : text;
  const matches = [...targetClause.matchAll(duration)];
  if (matches.length !== 1) return;
  const [, firstUnit, firstValue, secondValue, secondUnit] = matches[0];
  const unit = (firstUnit ?? secondUnit).toLowerCase();
  const value = Number(firstValue ?? secondValue);
  if (value > 0) {
    const factor = /^(?:siku|days?)$/.test(unit) ? 1440 : /^(?:masaa|saa|h(?:rs?|ours?)?)$/.test(unit) ? 60 : 1;
    return { minutes: value * factor, targetClause };
  }
}

function voucherOfferEdit(text: string) {
  if (!packageChange.test(text) || !/\b(?:vocha|vouchers?)\b/i.test(text) ||
      /\b(?:code|msimbo|namba ya vocha|imetumika|redeemed)\b/i.test(text)) return;
  const change = requestedDuration(text);
  const price = /\b(?:vocha|vouchers?)\s+(?:mpya\s+)?(?:(?:ya|za|at|for)\s+)?(?:TZS|TSH|sh)\.?\s*(\d{1,8}(?:,\d{3})*)\b/i.exec(text)?.[1] ??
    /\b(?:vocha|vouchers?)\s+(?:mpya\s+)?(?:ya|za)\s+(\d{1,8}(?:,\d{3})*)\b/i.exec(text)?.[1];
  if (change && price) return { price, ...change };
}

function discoveryLocation(text: string) {
  const place = /^(?:(?:eneo langu|site yangu|hotspot yangu)\s+(?:iko|liko|ipo|lipo)|my (?:site|hotspot) is (?:in|at))\s+([\p{L}][\p{L}'’ -]{1,69})[.! ]*$/iu.exec(text.trim())?.[1].trim();
  return place && place.split(/\s+/).length <= 5 &&
    !/\b(?:karibu|kwenye|ndani|nje|wapi|supports?|whatsapp|wifi|wi-fi|router|voucher|internet|hosting|opens?|closed)\b/i.test(place)
    ? place : undefined;
}

export function guestAccessFollowUp(text: string, previousReply: string, say: Say) {
  if (!previousReply.includes('*Block*') || !/\b(?:hotspot ya simu ya kwanza|first phone.s hotspot)\?/i.test(previousReply)) return;
  const answer = text.trim();
  if (/^(?:(?:inaingia|inajiunga|anaingia|anatumia|it joins)\s+)?(?:moja kwa moja|directly|kwa qr|qr|ana(?:scan|skani) qr|inaskani qr)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(answer)) return say(
    'Jaribu QR kwa simu ambayo haijawahi kulipia kwenye Wi-Fi hiyo. Ikiunganishwa, fungua tovuti ya kawaida uone kama portal inaomba vocha au malipo. Ikipata intaneti bila kuombwa malipo, niambie kilichotokea ili tuangalie ruhusa ya simu hiyo.',
    'Try the QR on a phone that has never paid on that Wi-Fi. After it joins, open a regular website to see whether the portal asks for a voucher or payment. If the site loads without payment, tell me what happened so we can check that phone’s access.');
  if (/^(?:(?:ni|kupitia|kwa|anatumia|anashare|via|using)\s+)?(?:hotspot(?: ya simu(?: ya kwanza)?)?|tethering)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(answer)) return say(
    'Kama simu ya pili inapitia hotspot ya simu ya kwanza, kwenye orodha yako utaangalia simu inayounganishwa moja kwa moja na Wi-Fi yako. Kagua kifaa hicho na matumizi yake kabla ya kuchukua hatua.',
    'If the second phone uses the first phone’s hotspot, look for the phone connected directly to your Wi-Fi in your client list. Check that device and its usage before taking action.');
}

export function dashboardTopic(text: string, pending?: DashboardQuestion, followsPackageEdit = false, followsRenewal = false): DashboardTopic | undefined {
  const trims = text.trim();
  if (pending === 'guest_unblock_platform' && platformSelection(trims)) return 'guest_unblock';
  if (/\b(?:wateja|mteja|vifaa|kifaa|devices?|guests?|clients?|customers?|simu|phones?)\b/i.test(text) &&
      !/\b(?:whatsapp|akaunti|accounts?|resellers?|admins?|sitaki|don't|do not)\b/i.test(text) &&
      (/\b\w*un[ -]?b[lr]ock\w*\b/i.test(text) ||
       (/\b(?:\w*b[lr]ock\w*|\w*zui[aw]\w*)\b/i.test(text) && /\b(?:bahati mbaya|accident\w*|by mistake|\w*funguli\w*|restore access)\b/i.test(text)))) return 'guest_unblock';
  const repeatPayment = /\b(?:nalipi?a|nitalipi?a|nilipi?e|kulipi?a)\s+(?:tena|upya)\b|\bpay again\b/i.test(text);
  const packageContext = /\b(?:package|kifurushi|mpango|subscription|plan)\b/i.test(text);
  const asksHow = /\b(?:vp|vip[i]?|namna|jinsi|nawezaje|how|where|wapi)\b|\?/i.test(text);
  if (pending === 'renewal_scope' || (asksHow && repeatPayment && packageContext)) {
    if (/\b(?:kutumia wi-?fi|kuingia (?:kwenye )?wi-?fi|vocha|voucher|kama mteja|guest pass)\b/i.test(text)) return 'guest_renewal';
    if (accountPlan.test(text) || /\b(?:biashara|kuuza|msimamizi|mfumo|reseller)\b/i.test(text) || platformSelection(trims)) return 'subscription_renewal';
    if (repeatPayment && packageContext) return 'renewal_scope';
  }
  if (pending === 'password_scope' && (platformSelection(trims) || mailboxAnswer.test(trims) || whereToStart.test(trims))) return 'account_password';
  if ((pending === 'agent_application_platform' && platformSelection(trims)) ||
      /\b(?:(?:become|be|apply as|sign up as) (?:your |an? )?agent|(?:kuwa|kujiunga kama|kujisajili kama) (?:agent|wakala))\b/i.test(text)) return 'agent_application';
  if (pending === 'referral_platform' && platformSelection(trims)) return 'agent_referral';
  if (/\b(?:referral|agent code|invite link|signup link|link (?:ya|yangu ya) kualika)\b/i.test(text) &&
      /\b(?:wapi|naipata(?:je)?|naikuta(?:je)?|naiona(?:je)?|nakili(?:je)?|where|find|locate|copy)\b/i.test(text) &&
      !/\b(?:commission|kamisheni|asilimia|percent|how much|kiasi gani|withdrawal|kutoa pesa)\b/i.test(text)) return 'agent_referral';
  if (/^(?:password|paswed|nenosiri|nywila)[.!? ]*$/i.test(trims)) return 'account_password';
  if (passwordRequest.test(text) && passwordAction.test(text) &&
      !/\b(?:router|switch|ssid|wi-?fi|access point|controller|nywila ya mteja|password ya mteja|someone else|mtu mwingine)\b/i.test(text)) return 'account_password';
  const speed = speedTopic(text, pending);
  if (speed) return speed;
  if ((pending === 'voucher_creation_platform' && platformSelection(trims)) ||
      (voucherCreationRequested(text) && !symptomOf(text) &&
        !/\b(?:bei|price|gharama|cost|invoice|proforma|buy|kununua|checkout)\b/i.test(text))) return 'voucher_creation';
  if (pending === 'voucher_creation_package' &&
      /^(?:sioni (?:kifurushi|vifurushi)|hakuna (?:kifurushi|vifurushi)|(?:i )?(?:can.t|cannot|don.t) see (?:a |any |the )?packages?|no packages?)(?:\s+(?:mkuu|kaka|boss|please))?[.!? ]*$/i.test(trims)) {
    return 'voucher_creation_package';
  }
  const managesAccess = /\b(?:(?:ku|kumu?|ni|ni[mp]?)?block(?:i)?|(?:ku|kum|ni)?zuia|kumzuia|prevent|stop|restrict|limit access)\b/i.test(text);
  const networkAccess = /\b(?:wi[ -]?fi|hotspot|voucher|vocha|shared access|mac address|guest access)\b/i.test(text);
  const sharing = /\b(?:scan\w*|qr|(?:ku)?shar\w*|(?:ku)?shirik\w*|kwa mtu mwingine|kwa watu wengine|tether\w*)\b/i.test(text);
  const device = /\b(?:mteja|wateja|mtu|watu|simu|kifaa|customers?|guests?|phones?|devices?|mac)\b/i.test(text);
  if ((pending === 'guest_access_platform' && platformSelection(trims)) ||
      (managesAccess && networkAccess && (sharing || device))) return 'guest_access_control';
  // A support link can prefill a greeting even for an ordinary how-to question.
  const request = text.replace(/^(?:(?:hi|hello|habari)[, !]+)?(?:(?:ss[ -]?domada|wote[ -]?fy|lub[ -]?fy)\s+)?support[,!: ]+(?:i need help with|naomba msaada(?: kuhusu)?)\b[\s:,.-]*/i, '');
  if (supportQuestion(request)) return;
  const siteCount = /\bhow many (?:registered |existing )?(?:sites?|hotspots?) (?:do (?:i|we) have|have (?:i|we) (?:added|registered)|are (?:registered |listed )?(?:in|on|under) (?:my|our) account)\b/i.test(text) ||
    /\b(?:nina|niko na|tuna|tuko na|nimesajili|tumesajili) (?:jumla ya )?(?:sites?|saites?|maeneo|hotspots?) (?:ngapi|mangapi)\b|\b(?:sites?|saites?|maeneo|hotspots?) (?:zangu|yangu|yetu|zetu) (?:ni |ziko |yapo |zipo )?(?:ngapi|mangapi)\b/i.test(text);
  const mySites = /\b(?:my|our) (?:sites|hotspots)\b|\b(?:sites?|saites?|maeneo|hotspots?) (?:zangu|yangu|yetu|zetu)\b/i.test(text);
  const findSites = /\b(?:where (?:can|do) (?:i|we) (?:find|see|view|check)|(?:show|list) (?:me )?)\b|\b(?:naangalia|ninaangalia|naona|naziona|nayaona|nazipata|nayapata|naweza kuona)\b.{0,30}\bwapi\b|\b(?:orodha ya|nionyeshe)\b/i.test(text);
  if ((pending === 'site_inventory_platform' && platformSelection(trims)) || siteCount || (mySites && findSites)) return 'site_inventory';
  const asksAvailability = /\b(?:kinapatikana|vinapatikana|imerudi|kimerudi|vimerudi|available again|kilipo|kipo|vipo|available|availability|do you (?:have|offer))\b/i.test(text);
  const pricedVoucher = /\b(?:kifurushi|vifurushi|p(?:ar|ac)kage|vocha|vouchers?|guest (?:pass|package))\b.{0,30}\d/i.test(text) ||
    /\b\d[\d,.]*\s*(?:tzs|shillings?|shilingi)?\s+(?:kifurushi|vocha|vouchers?|guest (?:pass|package))\b/i.test(text);
  if (asksAvailability && pricedVoucher && !accountPlan.test(text)) return 'voucher_availability';
  if ((pending === 'renewal_timing_platform' && platformSelection(trims)) || renewalTiming(text, followsRenewal ||
      pending === 'renewal_platform' || pending === 'renewal_timing_platform')) return 'subscription_renewal_timing';
  if ((pending === 'renewal_platform' && platformSelection(trims)) || subscriptionRenewal(text)) return 'subscription_renewal';
  const ip = ipAddress.test(text) || /\bserver (?:name|address|host)\b/i.test(text);
  const asksAddress = /\b(?:naomba|nahitaji|nataka|nipe|gani|ipi|wapi|naipataje|which|what|where|how|share|send|current)\b/i.test(text) ||
    /^\s*(?:i\.?p\.?|inform (?:url|host))(?:\s+(?:add?ress|ya (?:router|kifaa|controller|wan|wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)|for (?:wote[ -]?fy|lub[ -]?fy)))?[.!? ]*$/i.test(text);
  const addressAnswer = pending === 'network_address' &&
    /^(?:(?:ni|ya|kwa|the|my|my own)\s+)*(?:omada controller|controller|inform url|router(?: yangu)?|kifaa|ap|device|wan|public ip)[.! ]*$/i.test(text.trim());
  if (pending === 'network_address' && /^(?:(?:ni|ya|the)\s+)?url(?:\s+(?:mkuu|please))?[.!? ]*$/i.test(text.trim())) return 'controller_address';
  if (pending === 'controller_platform' && platformSelection(text.trim())) return 'controller_address';
  if (((ip && (asksAddress || wanAddress.test(text) && /\bje\b/i.test(text))) || addressAnswer) &&
      !changesAddress.test(text) && !/\b(?:bei|price|buy|nunua|invoice|proforma|connect|install)\b/i.test(text)) {
    if (/\b(?:controller|inform (?:url|host))\b/i.test(text)) return 'controller_address';
    if (wanAddress.test(text)) return systemFrom(text) &&
      !/\b(?:router|kifaa|device|my|yangu)\b/i.test(text) ? 'network_address' : 'wan_address';
    if (/\b(?:router|kifaa|device|ap|access point|lan)\b/i.test(text)) return 'device_address';
    return 'network_address';
  }
  const isDiscovery = pending === 'site_discovery';
  const qrCode = /\bqr(?:\s*code)?\b/i.test(text);
  if (sms.test(text) && (arrivals.test(text) || beforeJoining.test(text) ||
      (isDiscovery && !accessQr.test(text) && /\b(?:taarifa|kumjulisha|kuwajulisha|huduma|kujulisha|notify|alert|let them know)\b/i.test(text)))) return 'arrival_sms';
  if (qrCode && ((beforeJoining.test(text) && wifiService.test(text)) ||
      (isDiscovery && /^(?:na|and|what about|vipi (?:kuhusu|na))?\s*qr(?:\s*code)?[.!? ]*$/i.test(text.trim())) ||
      /\b(?:join|kujiunga|connect to|kuunganisha)\b.{0,20}\bwi-?fi\b/i.test(text) && !/\bportal\b/i.test(text))) return 'join_wifi_qr';
  if (beforeJoining.test(text) && wifiService.test(text)) {
    return 'site_discovery';
  }
  if (arrivals.test(text) && /\b(?:kuwapa taarifa|kuwajulisha|wajue|notify|inform|let (?:new )?(?:customers|guests|visitors) know)\b/i.test(text) &&
      wifiService.test(text)) return 'site_discovery';
  if (isDiscovery && discoveryLocation(text)) return 'site_discovery';
  if (voucherOfferEdit(text)) return 'portal_packages';
  if (packageChange.test(text) && packageObject.test(text)) {
    if (customerPackages.test(text)) return 'portal_packages';
    if (accountPlan.test(text)) return 'subscription_change';
    if (requestedDuration(text) || /\b(?:gb|mb)\b|\d(?:gb|mb)\b/i.test(text)) return 'portal_packages';
    return 'package_change';
  }
  if ((pending === 'package_kind' || (followsPackageEdit && /^(?:kutoka|from|niweke|weka|set it to)\b/i.test(text.trim()))) &&
      requestedDuration(text)) return 'portal_packages';
  if (pending === 'package_kind') {
    if (accountPlan.test(text) || /^(?:yangu|yetu|ya (?:mfumo|akaunti|mwezi)|the plan)[.! ]*$/i.test(text.trim())) return 'subscription_change';
    if (/^(?:(?:ni|ni vya|ni ya|vya|ya|kwa|for|the)\s+)*(?:wateja(?: wangu)?|wageni|portal|customers?|guests?)[.! ]*$/i.test(text.trim())) return 'portal_packages';
    const buyers = customerPackages.test(text) || /\b(?:people|visitors|users)\b.{0,40}\b(?:pay(?:ing)?|buy(?:ing)?|connect(?:ing)?)\b/i.test(text);
    const allowance = /\b(?:muda (?:zaidi|mrefu)|data zaidi|(?:more|extra|longer) (?:time|data|access)|(?:last|stay|be online) longer|(?:time|data) allowance)\b/i.test(text);
    if (buyers && allowance) return 'portal_packages';
  }
  if (pending === 'sales_step' || pending === 'sales_checkout') {
    if (pending === 'sales_checkout' && !/[?]|\b(?:if|whether|unless|kama|ikiwa|iwapo|never|not)\b/i.test(text) &&
        completedCheckout.test(text)) return 'sales_demand';
    if (/\b(?:malipo (?:yanapita|yanafanya kazi|yanakamilika)|wateja (?:hawaji|hawaunganishi|hawafiki)|nimejaribu (?:kulipa )?imekubali|checkout works|payments? (?:go through|work|succeed)|(?:no one|customers don.t) (?:connect|join))\b/i.test(text)) return 'sales_demand';
    if (/\b(?:portal (?:inafunguka|inapakia|opens|loads)|vifurushi (?:vinaonekana|vipo)|wanaona vifurushi|(?:see|can see) (?:the )?packages?|packages? (?:appear|are visible))\b/i.test(text)) return 'sales_payment';
  }
  if (pending === 'usage_measure') {
    if (/^(?:jumla(?: ya data)?|matumizi ya data|total(?: data)?|mb|gb|data used)[.!? ]*$/i.test(text.trim())) return 'data_usage';
    if (/^(?:sasa(?: hivi)?|kasi(?: ya sasa)?|mbps|live(?: speed)?|(?:right )?now|current (?:rate|speed))[.!? ]*$/i.test(text.trim())) return 'live_rate';
  }
  if (/\bqr(?:\s*code)?\b/i.test(text) || (pending === 'qr_purpose' &&
      /^(?:(?:ya|for|the)\s+)?(?:portal|hotspot|ssid|login|voucher|vocha|malipo|payment|kuingia|kulipa)[.!? ]*$/i.test(text.trim()))) {
    if (portalQr.test(text) && !accessQr.test(text)) return 'portal_qr';
    if (accessQr.test(text) && !portalQr.test(text)) return 'access_qr';
    return 'qr';
  }
  if (/\b(?:faq|maswali yanayoulizwa mara kwa mara|unajish(?:uh|ugh)ulisha na (?:nn|nini))\b/i.test(text) ||
      /^(?:(?:so|and|sasa)\s+)?(?:what (?:exactly )?can you (?:do|help(?: (?:me )?with)?)|unaweza (?:kufanya nini|kunisaidia nini)|unasaidia nini)[.!? ]*$/i.test(text.trim())) return 'capabilities';
  const site = /\b(?:sites?|saites?|hotspots?|maeneo|eneo|dashboard|akaunti|account|site zangu)\b/i.test(text);
  if (!site) return;
  if (/\b(?:wahanunui|hawanunui|hakuna mauzo|hamna mauzo|mauzo (?:yamepungua|yameshuka)|(?:not|aren.t|stopped) buying|(?:no|few) (?:sales|purchases)|no one buys|(?:don.t|won.t) buy)\b/i.test(text)) return 'site_sales';
  if (/\b(?:data usage|mb zilizotumika|gb zilizotumika|matumizi ya data|how much data|downloaded|uploaded|jumla ya data)\b/i.test(text)) return 'data_usage';
  if (/\b(?:bandwidth|throughput|mbps|kasi (?:ya|inayotumika))\b/i.test(text) &&
      /\b(?:used|usage|using|utilization|currently|live|current|right now|matumizi|natumi\w*|inatum\w*|zinatum\w*|sasa)\b/i.test(text)) {
    return /\b(?:mbps|current(?:ly)?|live|right now|sasa)\b/i.test(text) ? 'live_rate' : 'bandwidth';
  }
  if (/\b(?:doing well|performing|performance|best performing|compare|rank|top sites|which of my sites|utendaji|inayoongoza|zinaongoza|linaloongoza|linganisha)\b/i.test(text)) return 'site_performance';
}

export function pendingDashboardQuestion(topic: DashboardTopic, system: System = '', text = ''): DashboardQuestion | undefined {
  if (topic === 'agent_application' && !system) return 'agent_application_platform';
  if (topic === 'qr') return 'qr_purpose';
  if (topic === 'bandwidth') return 'usage_measure';
  if (topic === 'speed_change') return 'speed_scope';
  if (topic === 'guest_speed_scope') return 'guest_speed_scope';
  if (topic === 'client_speed_limit' && !system && !/\bomada\b/i.test(text)) return 'client_speed_platform';
  if (topic === 'site_sales') return 'sales_step';
  if (topic === 'sales_payment') return 'sales_checkout';
  if (topic === 'package_change') return 'package_kind';
  if (topic === 'network_address') return 'network_address';
  if (topic === 'device_address') return 'network_address';
  if (topic === 'site_inventory' && !system) return 'site_inventory_platform';
  if (topic === 'guest_unblock') return system ? undefined : 'guest_unblock_platform';
  if (topic === 'voucher_creation') return system ? 'voucher_creation_package' : 'voucher_creation_platform';
  if (topic === 'controller_address' && !system) return 'controller_platform';
  if (topic === 'renewal_scope') return 'renewal_scope';
  if (topic === 'subscription_renewal' && !system) return 'renewal_platform';
  if (topic === 'subscription_renewal_timing' && !system) return 'renewal_timing_platform';
  if (topic === 'guest_access_control' && !system) return 'guest_access_platform';
  if (topic === 'agent_referral' && !system) return 'referral_platform';
  if (topic === 'account_password' && !system && !namedMailbox.test(text) && !mailboxAnswer.test(text.trim())) return 'password_scope';
  if (topic === 'site_discovery' || topic === 'arrival_sms' || topic === 'join_wifi_qr') return 'site_discovery';
}

export function dashboardHelp(topic: DashboardTopic, system: System, say: Say, text = '') {
  if (topic === 'guest_unblock') {
    if (!system) return say('Uliwazuia wateja kwenye WoteFy au LubFy? Nitakuonyesha sehemu ya kuwafungulia.',
      'Did you block the guests in WoteFy or LubFy? I can show you where to restore access.');
    const path = system === 'wotefy' ? 'WoteFy' : say('app ya LubFy','the LubFy app');
    return say(
      `Kwenye ${path}, fungua *Clients → Blocked*. Linganisha MAC ya kifaa na ile ya Wi-Fi kwenye simu ya mteja. Kwa kila kifaa ulichokizuia kimakosa, bonyeza *Unblock* na uthibitishe. Mwombe mteja aunganishe Wi-Fi tena.`,
      `In ${path}, open *Clients → Blocked*. Match the device to the Wi-Fi MAC on the guest’s phone. For each device blocked by mistake, tap *Unblock* and confirm. Ask the guest to reconnect to Wi-Fi.`) +
      (/vocha|vocher|voucher/i.test(text) ? say(' Vocha haiwezi kuondoa block. Ikikataa tena, inaonyesha ujumbe gani?', ' A voucher cannot remove the block. If it still fails, what error appears?') : '');
  }
  if (topic === 'agent_application') {
    if (!system) return say('Unataka kuomba kuwa wakala wa WoteFy au LubFy? Hatua za kuomba zinategemea mfumo.',
      'Would you like to apply as an agent for WoteFy or LubFy? The application process depends on the platform.');
    return say(
      `Ili kuwa wakala wa ${systemLabel(system)}, wasilisha ombi la wakala ukiweka eneo unalotaka kuhudumia. Timu hukagua ombi kabla ya kutoa idhini.`,
      `To become a ${systemLabel(system)} agent, submit an agent application with the area you want to serve. The team reviews applications before approval.`);
  }
  if (topic === 'agent_referral') {
    if (!system) return say('Unatumia akaunti ya agent kwenye WoteFy au LubFy? Nikijua mfumo nitakuonyesha sehemu ya kupata link yako ya referral.',
      'Are you using a WoteFy or LubFy agent account? I’ll show you where to find your referral link.');
    const linkLabel = system === 'wotefy' ? '*Invite link*' : '*Signup link*';
    return say(`Ingia kwenye dashboard ya agent ya ${systemLabel(system)}. Fungua *Referral*, kisha nakili ${linkLabel}. Kama link haionekani, angalia kama akaunti yako ya agent imeidhinishwa na ina code ya referral.`,
      `Sign in to your ${systemLabel(system)} agent dashboard. Open *Referral*, then copy the ${linkLabel}. If the link is missing, check whether your agent account is approved and has a referral code.`);
  }
  if (topic === 'voucher_creation') {
    const durations = text.match(/\b(?:(?:saa|masaa|dakika|siku)\s+(?:\d+|moja|mbili|tatu|nne|tano)|(?:\d+|one|two|three|four|five)[ -](?:hours?|minutes?|days?))\b/gi);
    if (system && durations?.length === 1) {
      const length = durations[0];
      const quantity = text.match(/\b(?:vocha|kuponi)\s+(\d{1,4})\b|\b(\d{1,4})\s+vouchers?\b/i);
      const count = Number(quantity?.[1] ?? quantity?.[2]);
      const route = system === 'wotefy' ? '*Vouchers → Generate vouchers*' : '*Vouchers → Add voucher*';
      const batch = count > 1;
      const action = count > 0 ? say(`Weka idadi ${count}.`, `Set the quantity to ${count}.`) : '';
      const mode = system === 'lubfy' ? say(batch ? ' Kwa kundi chagua *Groups*.' : ' Kwa vocha moja chagua *Single*.', batch ? ' Choose *Groups* for a batch.' : ' Choose *Single* for one voucher.') : '';
      return say(`Fungua ${route}.${mode} Weka jina na uchague kifurushi cha ${length} cha site husika. ${action} Kisha hifadhi vocha.`,
        `Open ${route}.${mode} Enter a name and choose the site package with a duration of ${length}. ${action} Then save the voucher.`).replace(/ {2,}/g, ' ');
    }
    if (system === 'wotefy') return say(
      'Kwenye WoteFy, fungua *Vouchers → Generate vouchers*. Andika jina la kundi, chagua kifurushi, weka idadi ya kuponi unazotaka, kisha bonyeza *Generate*. Kwa vocha moja, weka idadi 1.',
      'In WoteFy, open *Vouchers → Generate vouchers*. Enter a batch name, choose a package, set the quantity, then tap *Generate*. Set the quantity to 1 for a single voucher.');
    if (system === 'lubfy') return say(
      'Kwenye LubFy, fungua *Vouchers → Add voucher*. Chagua *Single* kwa vocha moja au *Groups* kwa kundi. Andika jina, chagua kifurushi cha site wanayotumia wateja, weka idadi ikiwa ni kundi, kisha hifadhi.',
      'In LubFy, open *Vouchers → Add voucher*. Choose *Single* for one voucher or *Groups* for a batch. Enter a name, select a package for the site your guests use, set the quantity for a batch, then save.');
    return say('Naweza kukuonyesha hatua za kutengeneza vocha. Unatumia WoteFy au LubFy?',
      'I can show you how to create vouchers. Are you using WoteFy or LubFy?');
  }
  if (topic === 'voucher_creation_package') {
    const where = system === 'lubfy' ? say('Kwenye LubFy, angalia *Packages* za site ambako wageni wataunganisha Wi-Fi. ',
      'In LubFy, check *Packages* for the site where guests connect. ') : say('Fungua *Packages* na angalia kifurushi cha Wi-Fi unachotaka kutumia. ',
      'Open *Packages* and check that the Wi-Fi package you want is listed. ');
    return where + say('Kifurushi kikishaonekana, rudi *Vouchers* ukichague.',
      'Once the package is listed, return to *Vouchers* to select it.');
  }
  if (topic === 'site_inventory') {
    if (system === 'wotefy') return say(
      'Ingia kwenye dashboard ya WoteFy, kisha fungua *Sites*. Angalia *Total sites* juu ya orodha. Hapo pia utaona majina ya site zilizosajiliwa kwenye akaunti yako.',
      'Sign in to your WoteFy dashboard and open *Sites*. Check *Total sites* above the list. You’ll also see the names of the sites registered under your account.');
    if (system === 'lubfy') return say(
      'Ingia kwenye dashboard ya LubFy, kisha fungua *Maeneo (Sites)*. Idadi ya maeneo yote inaonekana juu, pamoja na orodha ya site za akaunti yako.',
      'Sign in to your LubFy dashboard and open *Sites*. The total number of sites appears at the top, above the list for your account.');
    return say('Idadi ya site zako ipo kwenye dashboard ya akaunti yako. Unatumia WoteFy au LubFy?',
      'Your registered site count is in your account dashboard. Are you using WoteFy or LubFy?');
  }
  if (topic === 'account_password') {
    if (system) {
      const platform = system === 'wotefy' ? 'WoteFy' : 'LubFy';
      const section = system === 'wotefy' ? '*Settings → Password*' : '*Settings → Login*';
      return say(
        `Ukiwa bado ndani ya ${platform} na unakumbuka nenosiri lako, fungua ${section} na chagua kubadili nenosiri. Ukishindwa kuingia, fungua ukurasa rasmi wa kuingia, bonyeza *Forgot password?* na fuata hatua zinazotumwa kwenye email ya akaunti yako. Weka nenosiri jipya na code kwenye ukurasa rasmi pekee.`,
        `If you’re signed in to ${platform} and know your current password, open ${section} to change it. If you can’t sign in, choose *Forgot password?* on the official sign-in page and follow the instructions sent to your account email. Enter your new password and any code on the official page only.`);
    }
    if (namedMailbox.test(text) || mailboxAnswer.test(text.trim())) return say(
      'Fungua programu au tovuti rasmi ya huduma ya email yako na uangalie mipangilio ya usalama. Ukishindwa kuingia, chagua *Forgot password?* kwenye ukurasa wake wa kuingia. Weka code ya uthibitisho kwenye ukurasa huo pekee.',
      'Open your email provider’s official app or site and go to its security settings. If you can’t sign in, choose *Forgot password?* on its sign-in page. Enter any verification code on that official page only.');
    if (whereToStart.test(text.trim())) return say(
      'Anza kwenye ukurasa unaotumia kuingia kawaida. Ukiufungua, jina la juu ni WoteFy, LubFy, Gmail au huduma nyingine? Jina hilo tu linatosha kunielekeza.',
      'Start with the page where you usually sign in. What name do you see at the top: WoteFy, LubFy, Gmail, or another service? I only need the service name.');
    return say(
      'Unamaanisha nenosiri la kuingia WoteFy au LubFy, la email yenyewe, au la Wi-Fi au router? Niambie ukurasa au kifaa unachotumia. Usitume nenosiri hapa.',
      'Is this your WoteFy or LubFy login, your email, or a Wi-Fi or router password? Tell me the page or device you are using. Keep the password out of this chat.');
  }
  if (topic === 'network_address') return say(
    'Unahitaji anwani ipi? Ni IP ya router au AP kwenye mtandao wako, IP inayoonekana kwenye WAN, au *Inform URL* ya Omada Controller?',
    'Which address do you need? The local IP of your router or AP, the WAN IP shown on your router, or the Omada Controller’s *Inform URL*?');
  if (topic === 'controller_address') {
    if (system === 'wotefy') return say(
      'Kwenye WoteFy, fungua *Devices*, chagua *Add device*, kisha bonyeza alama ya kuuliza ili kuona mwongozo wa *Inform URL*. Tumia anwani iliyo kwenye mwongozo wa site yako.',
      'In WoteFy, open *Devices*, choose *Add device*, then tap the question mark for the *Inform URL* guide. Use the address shown for your setup.');
    if (system === 'lubfy') return say(
      'Kwenye LubFy, fungua *Routers* na uchague kuongeza kifaa cha Omada. Kwenye *Adopt on controller*, nakili *Inform host*. Kwenye EAP, nenda *System → Controller Settings → Controller Inform URL* na ubandike hostname au IP pekee.',
      'In LubFy, open *Routers* and add an Omada device. In *Adopt on controller*, copy *Inform host*. On the EAP, go to *System → Controller Settings → Controller Inform URL* and paste the bare hostname or IP.');
    return say(
      'Kwa *Inform URL*, tumia anwani iliyotolewa kwenye mwongozo wa kuongeza kifaa kwenye dashboard yako. Unatumia WoteFy au LubFy?',
      'For the *Inform URL*, use the address shown in your dashboard’s device setup guide. Are you using WoteFy or LubFy?');
  }
  if (topic === 'device_address') return say(
    'Kwa IP ya router yako, unganisha simu kwenye Wi-Fi yake kisha angalia *Gateway* au *Router* kwenye taarifa za mtandao. Kwa AP, angalia orodha ya vifaa vilivyounganishwa kwenye router au ukurasa wa kifaa kwenye Controller.',
    'For your router’s local IP, connect to its Wi-Fi and look for *Gateway* or *Router* in the network details. For an AP, check the router’s connected-device list or the device page in its controller.');
  if (topic === 'wan_address') return say(
    'Ingia kwenye router yako na uangalie *WAN* au *Internet Status*. Hapo utaona IP iliyopangiwa muunganisho wa intaneti. Kama mtoa huduma anatumia CGNAT, IP hiyo inaweza kutofautiana na public IP inayoonekana kwenye intaneti.',
    'Sign into your router and check *WAN* or *Internet Status* for the IP assigned to its internet connection. If your provider uses CGNAT, that address can differ from the public IP seen on the internet.');
  if (topic === 'guest_access_control') {
    const explanation = say(
      'QR ya kujiunga na Wi-Fi inaweza kuunganisha simu ya pili kwenye mtandao. Hakikisha simu hiyo inaombwa vocha au malipo kwenye portal kabla ya kupewa intaneti. Kama intaneti inatoka kwenye hotspot ya simu ya kwanza, hapo ni aina tofauti ya kushiriki.',
      'A Wi-Fi QR code can let a second phone join the network. Check that the portal still asks that phone for a voucher or payment before granting internet access. Sharing internet through the first phone’s personal hotspot is a separate case.');
    if (!system) return explanation + '\n\n' + say(
      'Unatumia WoteFy au LubFy? Nikijua mfumo nitakuonyesha sehemu ya kukagua au kuzuia kifaa.',
      'Are you using WoteFy or LubFy? I’ll point you to the controls for checking or blocking the device.');
    const page = system === 'wotefy' ? '*Live clients*' : '*Clients*';
    return explanation + '\n\n' + say(
      `Kwenye ${page}, tafuta simu hiyo na hakiki anwani yake ya MAC. Ukithibitisha ndiyo kifaa unachotaka kuzuia, chagua *Block*. Simu ya pili inaingia kwenye Wi-Fi yako moja kwa moja au kupitia hotspot ya simu ya kwanza?`,
      `In ${page}, find that phone and check its MAC address. Once you confirm it is the intended device, choose *Block*. Is the second phone joining your Wi-Fi directly or using the first phone’s hotspot?`);
  }
  if (topic === 'join_wifi_qr') return say(
    'Kwa bango la wageni, tumia QR ya kujiunga na mtandao wa wageni. Weka jina la Wi‑Fi pia ili mtu aweze kujiunga mwenyewe. Ijaribu kwa simu ambayo bado haijaunganishwa, kisha hakikisha portal inaonekana baada ya kujiunga.',
    'For the sign, use a QR code that joins the guest network. Include the Wi-Fi name for people who join manually. Test the QR on a phone that isn’t connected yet, then check whether the portal appears after joining.');
  if (topic === 'site_discovery') {
    const location = discoveryLocation(text);
    if (location) return say(
      `Kwa site yako ya ${location}, weka bango lenye jina la Wi‑Fi na maelekezo ya kujiunga sehemu ambayo wageni wanaiona wanapofika. Kama una lango zaidi ya moja, weka bango kwenye njia zenye watu wengi ndani ya eneo lenye signal.`,
      `For your site in ${location}, put a sign with the Wi-Fi name and joining instructions where visitors will see it as they arrive. If there’s more than one entrance, use the busiest routes that are within Wi-Fi range.`);
    return say(
      'Ili wageni wajue Wi‑Fi inapatikana kabla ya kujiunga, weka bango kwenye mlango au mapokezi lenye jina wanaloona kwenye orodha ya Wi‑Fi na maelekezo mafupi ya kujiunga. Ukiongeza QR, ijaribu kwa simu ya mgeni kabla ya kuchapisha bango. Portal itaonekana baada ya mgeni kujiunga na Wi‑Fi.',
      'To let visitors know Wi-Fi is available before they connect, put a sign at the entrance or reception with the network name they’ll see on their phone and short instructions for joining. If you add a QR code, test it with a visitor’s phone before printing. The portal appears after they join the Wi-Fi.');
  }
  if (topic === 'arrival_sms') return say(
    'Sina uthibitisho kwamba WoteFy au LubFy inaweza kutuma SMS kwa simu ya mgeni kwa sababu tu amefika karibu. Portal huanza mgeni akijiunga na Wi‑Fi. Ili ajue huduma ipo kabla ya hapo, tumia bango lenye jina la Wi‑Fi na hatua za kujiunga. Kwa SMS, unaweza kuwaomba wateja wanaotaka taarifa wajiandikishe kwanza.',
    'I can’t confirm that WoteFy or LubFy can send a text to someone just because they arrived nearby. The portal starts after they join the Wi-Fi. A sign with the network name and steps to join helps visitors before then. For SMS updates, you can invite customers to opt in first.');
  if (topic === 'package_change') return say(
    'Ndiyo. Kama ni vifurushi vya Wi-Fi unavyouzia wateja, fungua *Packages* kwenye dashboard na uchague kifurushi unachotaka kuhariri. Unamaanisha vifurushi vya wateja au plan unayolipia kutumia mfumo?',
    'Yes. To edit Wi-Fi packages you sell to customers, open *Packages* in your dashboard and select the package. Do you mean customer packages or the plan you pay for to use the platform?');
  if (topic === 'voucher_availability' && /\b(?:imerudi|kimerudi|vimerudi|back|again)\b/i.test(text)) {
    const price = text.match(/\b\d[\d,.]*\b/)?.[0];
    if (price) return say(`Unaulizia kifurushi cha ${price}. Unamaanisha kama kinaonekana tena kwenye portal ya site yako, au kama mfumo umeruhusu tena kuweka bei hiyo?`,
      `For the ${price} package, are you asking whether it appears on your site's portal again, or whether the platform allows that price again?`);
  }
  if (topic === 'voucher_availability') return say(
    'Upatikanaji wa kifurushi cha vocha unategemea site husika. Ukiwa msimamizi, fungua *Packages* kwenye dashboard na hakiki kama kifurushi cha bei hiyo kimewashwa. Kisha angalia portal ya site kwa simu ya mteja. Kikionekana lakini malipo yakagoma, nitumie ujumbe unaoonekana kwenye hatua ya malipo.',
    'Voucher package availability depends on the site. If you manage it, open *Packages* in the dashboard and check whether the package at that price is enabled. Then check that site’s guest portal on a phone. If it appears but payment fails, tell me the message shown at checkout.');
  if (topic === 'portal_packages') {
    const pencil = say('alama ya penseli', 'the pencil icon');
    const edit = system === 'lubfy' ? '*Adjust*' : system === 'wotefy' ? `${pencil} (*Edit package*)` : pencil;
    const voucherEdit = voucherOfferEdit(text);
    if (voucherEdit) {
      const { price, minutes } = voucherEdit;
      return say(
        `Bei na muda wa vocha huwekwa kwenye kifurushi. Fungua *Packages*, chagua kifurushi husika na bonyeza ${edit}. Weka bei ${price} na muda wa dakika ${minutes}, kisha hifadhi. Ukitaka vocha mpya, fungua *Vouchers* na uchague kifurushi hicho unapozitengeneza.`,
        `Voucher price and duration are set on the package. Open *Packages*, select the package and click ${edit}. Enter the price ${price} and duration of ${minutes} minutes, then save. To generate new vouchers, open *Vouchers* and select that package.`);
    }
    if (system === 'wotefy' && !requestedDuration(text) && /\b(?:gb|mb)\b|\d(?:gb|mb)\b/i.test(text)) {
      const amount = text.match(/\b(\d+(?:\.\d+)?)\s*(gb|mb)\b|\b(gb|mb)\s*(\d+(?:\.\d+)?)\b/i);
      const cap = amount && (amount[1] ?? amount[4]) + ' ' + (amount[2] ?? amount[3]).toUpperCase();
      const target = text.match(/\b(?:cha|ya)\s+(\d+)\b/i)?.[1];
      let period = say('cha jumla kwa vocha', 'for the whole voucher');
      if (/\b(?:kila siku|kwa siku|daily|per day)\b/i.test(text)) period = say('cha kila siku', 'per day');
      if (/\b(?:kila mwezi|kwa mwezi|monthly|per month)\b/i.test(text)) period = say('cha kila mwezi', 'per month');
      return say(`Fungua *Packages*, chagua kifurushi${target ? ' cha ' + target : ' husika'} na bonyeza *Edit package*. Kwenye kikomo cha data, chagua kikomo ${period}, weka ${cap || 'kiasi na kipimo unachotaka'}, kisha hifadhi. Ukibonyeza kuhifadhi, unaona ujumbe gani?`,
        `Open *Packages*, select the package${target ? ' priced at ' + target : ''} and choose *Edit package*. Select the data limit ${period}, enter ${cap || 'the amount and unit you want'}, then save. What happens when you save?`);
    }
    const change = requestedDuration(text);
    if (change) {
      const { minutes, targetClause } = change;
      const value = minutes === 1440 ? say('*1 day* (saa 24)', '*1 day* (24 hours)') : say(
        `muda unaotaka au weka dakika ${minutes} kwenye *Custom*`,
        `your duration preset or enter ${minutes} minutes under *Custom*`);
      const prices = [...text.matchAll(/\b(?:tsh|tzs|sh)\.?\s*(\d+(?:,\d{3})*)\b/gi)].map(match => Number(match[1].replaceAll(',', '')));
      const price = prices.at(-1);
      const unchangedPrice = prices.length > 1 && prices.every(amount => amount === price) && Number.isSafeInteger(price)
        ? say(` Acha bei iwe TZS ${price?.toLocaleString('en-US')}.`, ` Keep the price at TZS ${price?.toLocaleString('en-US')}.`) : '';
      const cap = /\b(\d{1,6}(?:\.\d{1,2})?)\s*(MB|GB)\b/i.exec(targetClause);
      let data = '';
      if (system === 'wotefy' && cap) {
        const amount = `${cap[1]} ${cap[2].toUpperCase()}`;
        data = say(` Kama ${amount} ndiyo jumla ya kifurushi, chagua *Total Data* kisha weka ${amount} kwenye *Data limit*.`,
          ` If ${amount} is the full package allowance, choose *Total Data* and enter ${amount} under *Data limit*.`);
      } else if (system === 'wotefy' && /\b(?:bila kikomo|unlimited(?: data)?)\b/i.test(targetClause)) {
        data = say(' Kwa data bila kikomo, weka *Data limit type* kuwa *Unlimited*.',
          ' For unlimited data, set *Data limit type* to *Unlimited*.');
      }
      return say(
        `Fungua *Packages*, chagua kifurushi hicho na bonyeza ${edit}. Kwenye muda wa kifurushi, chagua ${value}.${data}${unchangedPrice} Hifadhi kisha hakiki kwenye portal ya site.`,
        `Open *Packages*, select that package and click ${edit}. For the package duration, choose ${value}.${data}${unchangedPrice} Save and check the result on the site’s portal.`);
    }
    return say(
      `Kwenye dashboard, fungua *Packages*, chagua kifurushi husika, kisha bonyeza ${edit}. Badilisha bei, muda au kiwango cha data unachotaka, kisha hifadhi. Hakiki mabadiliko kwenye portal ya site husika.`,
      `In your dashboard, open *Packages*, select the package, then click ${edit}. Edit the price, duration or data allowance and save. Check the change on that site’s portal.`);
  }
  if (topic === 'subscription_renewal_timing') {
    if (system === 'wotefy') return say(
      'Kwa WoteFy, ukilipia mpango mapema, kipindi kipya kinaanza malipo yakithibitishwa. Siku zilizobaki kwenye mpango wa sasa haziingii kwenye kipindi kipya. Tarehe ya mwisho itaonekana kwenye *Your WoteFy plan*.',
      'On WoteFy, an early renewal starts a new period when payment is confirmed. Any days left on the current plan do not carry over. You can see the end date under *Your WoteFy plan*.');
    if (system === 'lubfy') return say(
      'Uki-renew mwenyewe kupitia *Billing* ya LubFy, kipindi kipya huanza malipo yakithibitishwa. Siku za mpango uliokuwa nao haziongezwi moja kwa moja. Angalia tarehe ya mwisho iliyo kwenye *Billing* ya akaunti yako.',
      'When you renew directly in LubFy *Billing*, the new period starts when payment is confirmed. Days left on the previous plan are not automatically added. Check the end date under *Billing* in your account.');
    return say('Unatumia WoteFy au LubFy? Nikijua mfumo, nitakueleza nini kinatokea kwa siku zilizobaki ukilipia mapema.',
      'Are you using WoteFy or LubFy? I can then explain what happens to the days you have left if you renew early.');
  }
  if (topic === 'subscription_renewal') {
    if (system === 'wotefy') return say(
      'Ingia kwenye akaunti yako ya WoteFy na ufungue *Your WoteFy plan*. Kwenye mpango uliokwisha, chagua *Renew & pay*. Hakiki kiasi kwenye checkout, chagua njia ya malipo, kisha fuata maelekezo ya skrini. Ukilipa kwa simu, thibitisha ombi kwenye simu yako. Subiri uthibitisho na hakikisha mpango umeonyesha *Active*.',
      'Sign in to WoteFy and open *Your WoteFy plan*. On the expired plan, choose *Renew & pay*. Check the amount at checkout and follow the instructions for the payment method you choose. For mobile money, approve the prompt on your phone. Wait for confirmation and check that the plan is *Active*.');
    if (system === 'lubfy') return say(
      'Ingia kwenye LubFy. Ukiona ukurasa wa kuchagua mpango kwa sababu muda umeisha, tumia ukurasa huo. Ukiwa kwenye dashboard, fungua *Billing*. Chagua mpango, hakiki kiasi kwenye checkout na fuata hatua za *Mobile money* au *Wallet* ikiwa inapatikana. Subiri uthibitisho na hakiki hali ya mpango.',
      'Sign in to LubFy. If expiry opens the plan selection page, continue there. From the dashboard, open *Billing*. Select your plan, check the amount at checkout, and follow the steps for *Mobile money* or *Wallet* if available. Wait for confirmation and check the plan status.');
    return say('Unatumia WoteFy au LubFy? Nikijua mfumo, nitakuonyesha mahali pa kuhuisha mpango kwenye akaunti yako.',
      'Are you using WoteFy or LubFy? I’ll show you where to renew your account plan.');
  }
  if (topic === 'renewal_scope') return say('Unataka kulipia tena mpango wako wa kuuza Wi-Fi, au kifurushi unachotumia kuingia kwenye Wi-Fi?',
    'Do you want to renew your Wi-Fi business plan or buy another Wi-Fi pass to get online?');
  if (topic === 'guest_renewal') return say('Unganisha simu kwenye Wi-Fi hiyo na ufungue ukurasa wa kuingia. Ukiona vifurushi, chagua unachotaka kisha fuata maelekezo ya malipo. Ukiona sehemu ya vocha pekee, omba vocha mpya kwa muuzaji wa Wi-Fi.',
    'Connect to that Wi-Fi and open its sign-in page. If it lists packages, choose one and follow the payment instructions. If it only asks for a voucher, ask the hotspot operator for a new one.');
  if (topic === 'subscription_change') {
    const page = system === 'lubfy' ? '*Billing*' : system === 'wotefy' ? '*Your WoteFy plan*' : say('sehemu ya plan ya akaunti', 'your account’s plan page');
    return say(
      `Kwenye dashboard, fungua ${page} uangalie plan yako ya sasa na chaguo za kubadilisha. Kagua bei na mipaka ya site na vifaa kabla ya kuthibitisha.`,
      `In your dashboard, open ${page} to see your current plan and available changes. Review the price and the site and device limits before confirming.`);
  }
  if (topic === 'capabilities') return say(
    'Naweza kueleza jinsi WoteFy na LubFy zinavyofanya kazi, kukuongoza kwenye usanidi na utatuzi wa matatizo, na kuangalia bei na stock ya vifaa. Naweza pia kukuonyesha sehemu ya kuangalia ripoti kwenye dashboard yako. Takwimu za akaunti yako unaangalia baada ya kuingia kwenye mfumo.',
    'I can explain WoteFy and LubFy, guide you through setup and troubleshooting, and check equipment prices and availability. I can also show you where to find reports after you sign into your dashboard.');
  if (topic === 'qr') return say(
    'Unamaanisha QR ya kufungua portal ya Wi-Fi kwa wateja, au QR ya kuingia, kulipa au kutumia vocha? Hatua zinategemea QR unayohitaji.',
    'Do you mean a QR code that opens the Wi-Fi portal for customers, or one for sign-in, payment or a voucher? The steps depend on what you need it for.');
  if (topic === 'portal_qr') return say(
    'Nakili kiungo cha umma cha portal ya Wi-Fi ya site husika. Tumia kiungo hicho kutengeneza QR ya URL, kisha ijaribu kwa simu nyingine ukiwa umeunganishwa kwenye Wi-Fi ya eneo hilo. QR itafungua portal ambapo mteja anaweza kutumia vocha au kulipia.',
    'Copy the public Wi-Fi portal URL for the correct site. Make a URL QR code from that link, then test it on another phone connected to that site’s Wi-Fi. The code opens the portal where customers can enter a voucher or pay.');
  if (topic === 'access_qr') return say(
    'Kwa matumizi ya vocha, mteja anaweza kuingiza code yake kwenye portal ya Wi-Fi. QR inayofungua portal inaweza kubandikwa eneo la huduma. Kwa kuingia au malipo, tumia QR pale tu hatua husika kwenye mfumo inapotoa chaguo hilo.',
    'Customers can enter a voucher code in the Wi-Fi portal. You can display a QR code that opens the portal at the site. For sign-in or payment, use a QR code only if the platform offers it at that step.');
  if (topic === 'site_sales') return say(
    'Tuanze kwa kuona wateja wanaishia wapi. Kwa simu moja, unganisha Wi‑Fi ya site, fungua portal na chagua kifurushi hadi hatua ya malipo. Kwenye site yako, wateja wanafika kwenye portal na kuona vifurushi, au wanakwama kabla ya hapo?',
    'First, see how far customers get. Join the site’s Wi‑Fi on one phone, open the portal and choose a package up to the payment screen. Are customers reaching the portal and seeing the packages, or do they get stuck before that?');
  if (topic === 'sales_payment') return say(
    'Sawa. Mteja akichagua kifurushi kwenye portal, malipo yanakamilika au anaona ujumbe wa hitilafu?',
    'Got it. When a customer chooses a package in the portal, does payment complete or do they see an error?');
  if (topic === 'sales_demand') return say(
    'Kama ununuzi unakamilika ukijaribu, angalia kama watu wanafika kwenye Wi‑Fi na wanaelewa bei kabla ya kuamua. Linganisha idadi ya wanaounganisha na malipo yaliyokamilika kwa kipindi kilekile. Kwa saa ambazo kuna watu wengi, huwa wanaona jina la Wi‑Fi na maelekezo ya kujiunga?',
    'If a test purchase goes through, check whether visitors reach the Wi‑Fi and can see the prices before deciding. Compare connections with completed payments over the same period. At busy times, can visitors see the Wi‑Fi name and how to join?');
  if (topic === 'speed_change') return say(
    'Unataka kubadilisha kasi ya intaneti ya eneo zima au kikomo cha Mbps kwa kila mteja?',
    'Do you want to change the internet speed for the whole site or the Mbps limit per guest?');
  if (topic === 'guest_speed_scope') return say(
    'Unataka kuweka kikomo kwa huyu mteja pekee au kwa kila mteja anayetumia kifurushi hicho? Mbps ni kikomo cha kasi. Kama lengo ni kuweka jumla ya data anayotumia, angalia kikomo cha MB au GB kwenye kifurushi.',
    'Do you want a limit for this customer only or for every customer using the package? Mbps caps speed. If you want to cap the total data used, look for the package allowance in MB or GB.');
  if (topic === 'client_speed_limit') {
    const shared = say('Kubadili kikomo cha kifurushi cha pamoja huathiri wanaokitumia. Kwa mteja mmoja, tumia udhibiti wa kifaa chake au kifurushi tofauti kwa vocha yake inayofuata.',
      'Changing a shared package limit affects its users. For one guest, use a control for that device or a separate package for their next voucher.');
    if (system === 'wotefy' || /\bomada\b/i.test(text)) return shared + '\n\n' + say(
      'Kwa simu inayotumia Omada AP, fungua *Clients* kwenye Omada Controller, hakiki MAC ya simu, kisha angalia *Config → Rate Limit* ikiwa chaguo hilo lipo. Pima kasi baada ya kuhifadhi, na hakiki tena mteja akiingia upya kwa sababu mfumo unaweza kutumia tena kikomo cha kifurushi.',
      'For a phone connected to an Omada AP, open *Clients* in Omada Controller, verify the phone’s MAC, and look under *Config → Rate Limit* if available. Test after saving and after the guest signs in again, since the platform may reapply the package limit.');
    return shared + '\n\n' + (system === 'lubfy' ? say(
      'Kwa simu iliyo tayari kwenye LubFy, niambie modeli ya router au controller ya site ili nikupe hatua zinazofaa kifaa hicho.',
      'For a phone already on LubFy, tell me the site router or controller model so I can give the right steps.')
      : say('Unatumia WoteFy au LubFy? Hatua za simu ambayo tayari imeunganishwa hutegemea router au controller.',
        'Are you using WoteFy or LubFy? Steps for a device that is already connected depend on the router or controller.'));
  }
  if (topic === 'package_speed') {
    const settings = system === 'wotefy' ? say(
      'Kwenye *Packages* za WoteFy, hariri kifurushi husika na fungua *Speed & sort order* uone *Down Mbps* na *Up Mbps*.',
      'In WoteFy, edit the customer package under *Packages*. Open *Speed & sort order* to see *Down Mbps* and *Up Mbps*.') : system === 'lubfy' ? say(
      'Kwenye *Packages* za LubFy, hariri kifurushi husika. Kwenye *Speed* chagua kiwango kinachofaa au *Custom* kwa kasi maalumu.',
      'In LubFy, edit the customer package under *Packages*. Under *Speed*, choose a level or select *Custom* to set your own.') : say(
      'Kwenye dashboard, fungua kifurushi cha wateja na uangalie mipangilio ya kasi ya download na upload (Mbps).',
      'In your dashboard, open the customer package and look for its download and upload speed limits in Mbps.');
    return settings + '\n\n' + say(
      'Mbps unazoweka ni kikomo cha kifurushi kwa kila mteja anayekitumia. Kasi ya mteja inaweza kuwa chini kulingana na muunganisho wake. Kwa jumla ya data anayoweza kutumia, tumia kikomo cha MB au GB cha kifurushi.',
      'The Mbps you set is the limit for each customer using that package. A customer may get less depending on the connection. To cap total data use, set the package allowance in MB or GB.');
  }
  if (topic === 'speed_mismatch') {
    const rates = comparedRates(text);
    if (rates?.mixed) return say(
      'Vipimo hivyo ni vya pande tofauti. Linganisha download ya speed test na kikomo cha download, na upload na kikomo cha upload, ukitumia vocha ya kifurushi hicho.',
      'Those readings are for different directions. Test using a voucher for that package, then compare download with the download limit and upload with the upload limit.');
    if (rates && rates.measured > rates.limit) return say(
      `Kipimo cha ${rates.measured} Mbps kiko juu ya kikomo ulichoweka cha ${rates.limit} Mbps. Pima kwenye SSID ya wageni baada ya kuingia kwa vocha ya kifurushi hicho. Linganisha upande uleule wa download au upload. Ikiendelea kuwa juu, kagua kama kifurushi sahihi kimetumika kwenye session hiyo na kama kifaa kinatumia kikomo chake.`,
      `The test showed ${rates.measured} Mbps against the ${rates.limit} Mbps limit you set. Test on the guest SSID while signed in with that package’s voucher. Compare the same direction, download or upload. If it’s still higher, check that the session is on the right package and that the device is applying its limit.`);
    if (rates && rates.measured === rates.limit) return say(
      `Kipimo cha ${rates.measured} Mbps kinalingana na kikomo ulichoweka, ikiwa vyote ni download au vyote ni upload.`,
      `The ${rates.measured} Mbps reading matches the configured limit if both figures are for the same direction, download or upload.`);
    if (rates) return say(
      `Kikomo cha ${rates.limit} Mbps hakihakikishi mteja atapata kasi hiyo. Kwa kipimo cha ${rates.measured} Mbps, pima kwanza intaneti kwa waya kwenye router. Kisha pima kwa simu karibu na AP, kwenye SSID ya wageni na vocha ya kifurushi hicho. Linganisha upande uleule wa download au upload.`,
      `A ${rates.limit} Mbps limit doesn’t guarantee that speed. For the ${rates.measured} Mbps result, first run a wired test at the internet router. Then test on a phone near the AP using the guest SSID and a voucher for that package. Compare the same direction, download or upload.`);
    return say('Niambie Mbps ulizoweka na Mbps ulizopata ukipima. Je, vipimo vyote viwili ni vya download au vya upload?',
      'What Mbps limit did you set and what Mbps did you measure? Are both figures for download or both for upload?');
  }
  if (topic === 'connection_speed') return say(
    'Pima kasi kwa kompyuta iliyounganishwa kwa waya kwenye router ya intaneti, kisha linganisha na kasi ya mpango wako kwa mtoa huduma. Ikiwa kwa waya unapata kasi inayotarajiwa lakini Wi-Fi iko chini, tuangalie signal na mpangilio wa AP. Ukihitaji kasi zaidi ya mpango wako, uliza mtoa huduma kuhusu kuongeza kiwango.',
    'Run a speed test from a computer wired to the internet router and compare it with your ISP plan. If wired speed is as expected but Wi-Fi is slower, check signal and AP layout. If you need more capacity than the plan provides, ask your ISP about upgrading.');
  const unavailable = say('Sina ufikiaji wa moja kwa moja wa takwimu za akaunti yako kupitia WhatsApp.',
    'I don’t have direct access to your account metrics through WhatsApp.');
  if (topic === 'live_rate') return unavailable + ' ' + say(
    'Fungua ufuatiliaji wa traffic kwenye router au controller ya site husika kuona download na upload zinazotumika sasa kwa Mbps. Ukihitaji kujua kasi inayopatikana kwa mteja, fanya speed test kwenye simu yake ikiwa imeunganishwa kwenye Wi-Fi ya wageni.',
    'Open traffic monitoring on the site’s router or controller to see the current download and upload rates in Mbps. To measure what a guest can get, run a speed test on their phone while it is connected to the guest Wi-Fi.');
  if (topic === 'bandwidth') return unavailable + ' ' + say(
    'Kwa kasi inayotumika sasa hivi (Mbps), fungua ufuatiliaji wa traffic kwenye router au controller inayohudumia site hiyo. Ukiangalia kiasi cha data kwa muda, tumia ripoti ya data ya kipindi unachotaka. Unahitaji kasi ya sasa au jumla ya MB/GB?',
    'For current throughput in Mbps, look at traffic monitoring on the router or controller serving that site. For the amount transferred over time, use the data usage report for the relevant period. Are you after the current rate or the total MB/GB?');
  if (topic === 'data_usage') {
    const where = system === 'wotefy' ? say('Kwenye Analytics ya WoteFy, fungua Peak hours na angalia Data used kwa kipindi ulichochagua.',
      'In WoteFy Analytics, open Peak hours and check Data used for the selected period.')
      : system === 'lubfy' ? say('Kwenye Overview ya reseller ya LubFy, angalia matumizi ya kipindi ulichochagua, pamoja na download na upload.',
        'In LubFy’s reseller Overview, check the usage card for the selected period, including download and upload.')
      : say('Kwenye dashboard angalia ripoti ya matumizi ya data, chagua kipindi na site au kifaa inapowezekana, kisha angalia download na upload.',
        'In your dashboard, look for the data usage report, select the period and site or device if available, then check download and upload.');
    return unavailable + ' ' + where;
  }
  const where = system === 'wotefy' ? say(
    'Fungua Analytics ya WoteFy na chagua access point inayohudumia kila eneo.',
    'Open Analytics in WoteFy and select the access point serving each location.')
    : system === 'lubfy' ? say('Fungua Analytics ya LubFy na uchague kila site.',
      'Open Analytics in LubFy and select each site.')
    : say('Fungua Analytics kwenye dashboard yako.', 'Open Analytics in your dashboard.');
  return unavailable + ' ' + say(
    `${where} Tumia tarehe zilezile kwa kila site na linganisha mapato na idadi ya malipo. Ukiangalia faida, toa gharama za kila site kwa kipindi hicho.`,
    `${where} Use the same date range for each site and compare revenue and completed transactions. To compare profit, subtract each site’s costs for that period.`);
}

// Staff vouchers and public free trials have different redemption and sales paths.
export function complimentaryVoucher(text: string) {
  return /\b(?:vocha|vouchers?)\b/i.test(text) &&
    /\b(?:bure|free (?:vocha|vouchers?)|complimentary|bila (?:malipo|kuingia kwenye (?:mahesabu|mauzo))|without (?:counting|recording) (?:as )?sales)\b/i.test(text) &&
    !/\b(?:trial|jaribio|haifanyi|imekataa|not working|failed|refund)\b/i.test(text);
}

export function complimentaryVoucherHelp(platform: string, say: (sw: string, en: string) => string, followUp = false) {
  const route = platform === 'wotefy' ? '*Vouchers → Generate vouchers*' : '*Vouchers → Add voucher*';
  if (followUp) return say(
    `Kwa watu uliochagua, fungua ${route}, chagua kifurushi cha *Staff* na utengeneze msimbo mmoja kwa kila mtu. Ukigawa vocha ya kifurushi cha kulipia bure, bado inaweza kuhesabiwa kama mauzo ikitumika.`,
    `For selected guests, open ${route}, choose the *Staff* package and generate one code per person. Giving away a paid voucher can still count as a sale when redeemed.`);
  return say(
    `Kwenye ${systemLabel(platform)}, fungua *Packages*, tengeneza kifurushi kipya cha *Staff*, weka muda na uhifadhi. Kisha fungua ${route} na uchague kifurushi hicho. Vocha za Staff hazihesabiwi kama mauzo ya vocha za kulipia.`,
    `In ${systemLabel(platform)}, open *Packages*, create a new *Staff* package, set its duration and save. Then open ${route} and select that package. Staff vouchers are excluded from paid voucher sales.`);
}

export function asksGuestPaymentCheck(text: string) {
  return /\b(?:nitajuaje|nitajuwa?je|kuju[aw]+|naangaliaje|kuangalia|kuhakiki|kutambua|how (?:can|do|would) (?:i|we) (?:know|tell|check|verify|see))\b/i.test(text) &&
    /\b(?:mtu|wateja|mteja|wageni|mgeni|clients?|person|customers?|guests?|someone|users?)\b/i.test(text) &&
    /\b(?:haja(?:lipia|lipa)|ame(?:lipia|lipa)|hawaja(?:lipia|lipa)|bila (?:malipo|kulipa|kulipia)|(?:not |hasn.t )?paid|without paying)\b/i.test(text) &&
    !/\b(?:withdraw\w*|subscription|invoice|refund|deni|marejesho|kodi|rent)\b/i.test(text);
}

export function guestPaymentCheck(platform: string, say: (sw: string, en: string) => string) {
  if (platform === 'wotefy') return say(
    'Kwenye WoteFy, fungua *Devices*, chagua AP husika na angalia *Live clients*. Tambua kifaa kwa MAC, kisha linganisha na rekodi ya malipo au vocha ya site hiyo. Kuonekana hapo pekee hakuthibitishi malipo.',
    'In WoteFy, open *Devices*, select the AP and check *Live clients*. Identify the device by MAC, then compare it with the site’s payment or voucher records. Being listed alone does not prove payment.');
  if (platform === 'lubfy') return say(
    'Kwenye LubFy, fungua *Clients* na angalia aina ya ruhusa ya kifaa. *Payment* ni malipo, *Voucher* ni vocha na *Trial* ni jaribio. Linganisha na rekodi ya malipo au vocha kabla ya kumzuia mteja.',
    'In LubFy, open *Clients* and check the access type. Look for *Payment*, *Voucher* or *Trial*. Compare it with the payment or voucher record before blocking anyone.');
  return say('Kuonekana kwenye Wi-Fi pekee hakuthibitishi malipo. Linganisha rekodi ya malipo au vocha na kifaa cha mteja. Unatumia WoteFy au LubFy?',
    'Being connected to Wi-Fi alone does not prove payment. Compare the device with the payment or voucher record. Are you using WoteFy or LubFy?');
}

// WoteFy client binding is distinct from adopting an access point.
export function bindingQuestion(text: string) {
  return /\bbinding\b/i.test(text) && /\b(?:nini|nn|(?:ina|ina |i)?maana|inasaidia|inafanya|kazi|inatumika|what|mean|purpose|used for)\b/i.test(text) &&
    !/\b(?:ip binding|dhcp|arp|account binding)\b/i.test(text);
}

export function bindingHelp(say: Say, screen?: string) {
  if (screen && /\bbypass\b/i.test(screen) && /\bpackage\b/i.test(screen) && /\bexpired\b/i.test(screen)) return say(
    (/\bpending\b/i.test(screen) ? '*Pending* ni hali ya muunganisho wa kifaa. ' : '') + '*Bypass* huruhusu kifaa kutumia Wi-Fi bila kupitia portal wakati kifurushi kiko hai. *Expired* inaonyesha kifurushi kilichoonekana kimeisha. Hakiki kifaa husika na muda wa kifurushi chake kabla ya kufanya mabadiliko.',
    (/\bpending\b/i.test(screen) ? '*Pending* is a device connection status. ' : '') + '*Bypass* lets a device use Wi-Fi without the portal while its package is active. *Expired* means the displayed package has ended. Check the intended device and its package duration before making changes.');
  return say(
    'Kwenye WoteFy, *Binding* huweka kanuni ya kutumia Wi-Fi kwa kifaa maalumu kupitia anwani yake ya MAC. Kwa mfano, TV iliyowekwa *Bypass* inaweza kuruka portal wakati kifurushi chake kiko hai. *Normal* hutumia portal na *Block* huzuia kifaa.',
    'In WoteFy, *Binding* sets an access rule for a device using its MAC identifier. For example, a TV on *Bypass* can skip the portal while its package is active. *Normal* uses the portal and *Block* denies access.');
}

// Only the immediately preceding explanation or a quoted CSbot question can supply the subject.
export function bindingFollowUp(text: string, previous: string, say: Say) {
  const line = text.trim().replace(/[.!? ]+$/, '').replace(/\s+/g,' ');
  const choice = /\*Bypass\*.*\*Normal\*.*\?$/i.test(previous) && /\bBinding\b/i.test(previous);
  const explanation = /\*Binding\*.*\*Bypass\*|\*Bypass\*.*\*Expired\*/i.test(previous);
  if (!choice && !explanation) return;
  if (/^(?:sasa )?(?:(?:natakiwa|napaswa|nahitaji) kufanya (?:nn|nini)|nifanye(?:je| nn| nini)|what (?:should|do) i do|what next)(?: sasa| now| next| mkuu)?$/i.test(line)) {
    return say(
      'Kwenye Binding, hakiki kwanza kuwa umechagua kifaa sahihi. Unataka kitumie *Bypass* kwa muda wa kifurushi au kirudi kwenye portal kwa *Normal*?',
      'In Binding, check that you selected the right device. Do you want *Bypass* for the package duration or *Normal* to use the portal?');
  }
  if (/^(?:(?:nataka|ni|i want|it should) )?(?:bypass(?: portal)?|kiruke portal|skip the portal)(?: mkuu| please)?$/i.test(line)) {
    return say('Fungua *Binding* ya kifaa husika. Kama *Bypass Portal* inapatikana, chagua kifurushi kinachofaa, hakiki muda wake kisha bonyeza *Hifadhi binding*. Kifurushi kikiisha, ruhusa hiyo inaisha pia.',
      'Open *Binding* for that device. If *Bypass Portal* is available, choose an eligible package, check its duration and save the binding. Access ends when the package expires.');
  }
  if (/^(?:(?:nataka|ni|i want) )?(?:normal|kitumie portal|kirudi (?:kwenye )?portal|use the portal)(?: mkuu| please)?$/i.test(line)) {
    return say('Kwenye *Binding* ya kifaa husika, chagua *Normal* kisha *Hifadhi binding*. Kifaa hicho kitatumia portal kama vifaa vingine vya wageni.',
      'Open *Binding* for the device, select *Normal* and save the binding. That device will use the guest portal.');
  }
}

// A connected-device count and a payment count measure different events.
export function onlinePaymentMismatch(text:string) {
  return /\b(?:watu|wateja|mtu|vifaa|wageni|clients?|customers?|users?|guests?|devices?)\b/i.test(text) &&
    /\b(?:online|connected|waliounganishwa|waliounganisha)\b/i.test(text) &&
    /\b(?:kalipia|amelipia|wamelipa|hawajalipa|waliyolipia|hawajalipia|bila kulipia|bila malipo|malipo|payments?|paid|unpaid)\b/i.test(text) &&
    /\b(?:hakuna|bila (?:kulipia|malipo)|hawaja\w*|sioni|mmoja|only|unpaid|without paying|no payments?|\d+ (?:online|clients|users|guests|devices|wateja|watu|vifaa))\b/i.test(text) &&
    !/\b(?:hawezi|hawawezi|haingii|not (?:get )?online|not connected|without internet|bila (?:internet|intaneti)|can.t|cannot|offline|refund|withdraw\w*|failed|hajaunganishwa|hapati)\b/i.test(text);
}

export function onlinePaymentGuide(platform:string,say:Say) {
  const intro=say('Idadi ya vifaa vilivyo online si lazima ilingane na idadi ya malipo. Kuonekana online pekee hakuthibitishi kuwa mtu anatumia intaneti bure.',
    'Online devices and payments are different counts. An online entry alone does not prove someone is using the internet for free.');
  if (!platform) return intro+say(' Unatumia WoteFy au LubFy?', ' Are you using WoteFy or LubFy?');
  return intro+' '+guestPaymentCheck(platform,say);
}

// Only repeat the limit reported by the customer, never infer a provider-wide tariff.
export function reportedCheckoutLimit(text:string,say:Say) {
  if (!/\b(?:yas+|mixx|m[ -]?pesa|airtel|halopesa|tigo pesa|mobile money)\b/i.test(text) ||
      !/\b(?:wanasema|inasema|inaonyesha|wamesema|naambiwa|says?|shows?|requires?)\b/i.test(text) ||
      /\b(?:kutoa|nikitoa|withdraw\w*|payout|salio|wallet|loan|mkopo|bando|kununua data|refund|nimekatwa|debited)\b/i.test(text)) return;
  const match=text.match(/\b(?:kiwango cha chini|minimum(?: amount)?)\s*(?:ni|is|of)?\s*:?\s*(?:tzs|tsh|sh)?\s*(\d{1,3},\d{3}|\d{3,6})\b(?![.,]\d)/i);
  if (!match || !Number(match[1].replace(',',''))) return;
  const amount=Number(match[1].replace(',','')).toLocaleString('en-US');
  return say(`Kulingana na ujumbe uliouona, kiwango cha chini ni TZS ${amount}. Kama ujumbe unatokea wakati wa kulipia kifurushi cha bei ndogo, angalia kama kuna njia nyingine ya malipo inayokubali kiasi hicho. Ujumbe unatokea baada ya kuchagua mtandao wa malipo?`,
    `The message you saw indicates a TZS ${amount} minimum. If you’re buying a smaller package, check whether another listed method accepts that amount. Does the message appear after selecting the payment network?`);
}

// Only carry lesson choices across adjacent turns. A new support or sales
// request must keep its normal routing even if a lesson was just offered.
export function dashboardLesson(text:string, history:ReadonlyArray<{body:string;direction:string;occurred_at?:Date}>, known:System, say:Say) {
  const training = /\b(?:mafunzo|tutorials?|walkthrough|training|nifundishe|teach me)\b/i;
  const section = (line:string) => /\b(?:wal{1,2}et|pochi)\b/i.test(line) ? 'wallet' :
    /\b(?:vocha|vouchers?)\b/i.test(line) ? 'voucher' : '';
  const recent=history.slice(-8).filter(line=>line.direction==='inbound' &&
    (!line.occurred_at || Date.now()-line.occurred_at.getTime()<3600000));
  const previous=recent.at(-1)?.body??'';
  const choice=/^(?:(?:na |tuanzie |anza na |kipengele cha |sehemu ya |the )*)(?:wal{1,2}et|pochi|vocha|vouchers?)(?: na kadhalika| kwanza| please| tu)?[.?! ]*$/i;
  const priorLesson=training.test(previous);
  const selecting=platformSelection(text) && (priorLesson || choice.test(previous) && training.test(recent.at(-2)?.body??''));
  const follow=choice.test(text.trim()) && (priorLesson || platformSelection(previous) && training.test(recent.at(-2)?.body??''));
  if (!selecting && !follow && !(training.test(text) &&
      (section(text) || systemFrom(text) || /\b(?:mfumo|dashboard|billing|platform)\b/i.test(text) ||
        priorLesson || (known && /^(?:sawa |ok )?(?:naomba |nikipata hata )?tutorial[.! ]*$/i.test(text.trim()))))) return;
  if (/\d|\b(?:invoice|bei|price|pending|imepungua|limepungua|makato|refund|error|nimeshindwa|failed|missing|router|installation|kifaa|devices?|kwa simu|human|mhudumu|admin|otp|pin)\b/i.test(text)) return;
  const system=systemFrom(text) || (priorLesson || follow ? systemFrom(previous) : '') || known;
  const topic=section(text) || (selecting ? section(previous) : '');
  if (!system) return {body:say('Unatumia WoteFy au LubFy? Nitakuongoza hatua kwa hatua hapa.', 'Are you using WoteFy or LubFy? I can walk you through it here.')};
  if (topic==='voucher') return {system,body:dashboardHelp('voucher_creation',system,say,text)};
  if (topic==='wallet') return {system,body:system==='wotefy' ? say(
    'Kwenye WoteFy fungua *Withdrawals*. Hapo utaona sehemu tatu za Wallet.\n\n• *Available* — salio unaloweza kutoa.\n• *Total withdrawn* — jumla uliyokwisha kutoa.\n• *Lifetime earnings* — mapato yote tangu ulipoanza.\n\nKwa sasa angalia tu, huhitaji kutuma ombi la kutoa pesa.',
    'Open *Withdrawals* in WoteFy. *Available* is what you can withdraw now, *Total withdrawn* is what you have taken out, and *Lifetime earnings* is what you have earned overall. No need to submit a request.') : say(
    'Kwenye app ya LubFy fungua *Wallet*. *Available* ni salio unaloweza kutoa. *Pending* ni fedha zinazosubiri kukamilika. Chini ya *Withdrawals* utaona historia ya maombi ya kutoa pesa. Unaweza kuangalia bila kutuma ombi.',
    'Open *Wallet* in the LubFy app. *Available* is what you can withdraw and *Pending* is still clearing. *Withdrawals* lists previous requests. You can check without submitting a request.')};
  return {system,body:priorLesson ? say(
    'Tuanze na mfano mmoja. Ukimpa mteja vocha, unatumia *Vouchers*. Ukihitaji kuona salio lako, unatumia *Wallet*. Tuanzie sehemu ipi?',
    'Use *Vouchers* to issue a guest pass and *Wallet* to check your balance. Which would you like to try first?') : say(
    `Tunaweza kujifunza ${systemLabel(system)} hapa hatua kwa hatua. Fungua dashibodi yako. Tuanzie kutengeneza vocha au kuangalia salio la Wallet?`,
    `I can walk you through ${systemLabel(system)} here. Open your dashboard. Shall we start with creating vouchers or checking your wallet balance?`)};
}
