import { emailOf, supportQuestion, systemFrom, systemLabel } from './customer-text.js';
import type { Conversation } from './store.js';
import { dashboardHelp } from './dashboard-help.js';

type Say = (sw: string, en: string) => string;
type System = NonNullable<Conversation['memory']['system']>;
const families = [
  ['omada', /\bomada\b|\beap\s*-?\d/i],
  ['mikrotik', /\b(?:mikrotik\b|microtick\b|routeros\b|h[ae]p\b|hex\b|rb\d)/i],
  ['cudy', /\bcudy\b|\bwr\s*-?\d/i],
  ['ruijie', /\b(?:ruijie|reyee)\b|\brg[- ]|\brap[- ]?\d/i],
  ['unifi', /\b(?:unifi|ubiquiti)\b/i],
  ['cambium', /\b(?:cambium|cnmaestro)\b/i],
] as const;
type Family = typeof families[number][0];
export type SetupContext = { family?: Family; system?: System; model?: string; firmware?: string; waitingForOmadaUse?: true; waitingForCudyPortal?: true };
export type OmadaCompatibilityContext = { model: string; system: System; hardwareVersion?: string };
type SsidAction = 'hide' | 'stop';
export type SsidHelpContext = { omada: boolean; action?: SsidAction };
export type SharedNetworkContext = true | 'model' | 'mobile_model';
export type OmadaExpansionContext = { site: 'same' | 'different'; system?: System; replacementModel?: true; checkingController?: true };

export function networkEquipmentRoles(text: string, say: Say) {
  const router = /\brouter\b/i.test(text);
  const accessPoint = /\b(?:access[ -]?points?|aps?|omada eap)\b/i.test(text);
  const comparison = router && accessPoint &&
    /\b(?:tofauti|difference|differ|same thing|the same as|ni kitu kimoja)\b/i.test(text);
  const roleQuestion = /\b(?:kazi? ya|inafanya(?:je)? kazi|inafanya nini|inanisaidia nini|ni ya nini|hutumika kwa nini)\b/i.test(text) ||
    /\bwhat (?:(?:is|does) (?:(?:a|an|the|my) )?(?:router|access[ -]?point|ap)(?: used for| for| do)?)[?.! ]*$/i.test(text);
  if (!comparison && (!roleQuestion || (!router && !accessPoint))) return;
  if (/\b(?:bora|best|recommend|pendekeza|unashauri|nichague|which (?:one|should)|ninunue|nunua|buy|stock|inapatikana|in stock)\b/i.test(text)) return;
  return say(
    'Router inaunganisha mtandao wako na intaneti. Access point kama Omada EAP inatangaza Wi-Fi ili simu na vifaa vingine viunganishwe kwenye mtandao huo. Baadhi ya router zinatangaza Wi-Fi pia, kwa hiyo zinaweza kufanya kazi zote mbili.',
    'A router connects your local network to the internet. An access point such as an Omada EAP broadcasts Wi-Fi so phones and other devices can join that network. Some routers also have Wi-Fi built in, so they can do both jobs.');
}

export function ssidControls(text: string, recent: string[], say: Say, pending?: SsidHelpContext) {
  if (supportQuestion(text)) return;
  const network = /\b(?:ssid|wi[ -]?fi (?:name|network)|jina la (?:wi[ -]?fi|mtandao))\b/i;
  const hiding = /\b(?:hide|hidden|kuficha|ficha|isionekane|isisomeke|broadcast)\b/i;
  const stopping = /\b(?:kuzim(?:a|ia)|kizime|izime|zima|kufunga|disable|turn off|stop)\b/i;
  const asksSsid = network.test(text) && (hiding.test(text) || stopping.test(text));
  const shortChoice = pending && text.trim().split(/\s+/).length <= 9 &&
    !/\b(?:password|nenosiri|portal|modem|gharama|price|bei|invoice)\b/i.test(text);
  const namedFamily = familyOf(text);
  if (!asksSsid && !(shortChoice && (hiding.test(text) || stopping.test(text) || namedFamily === 'omada'))) return;
  const omada = (namedFamily ?? (pending?.omada ? 'omada' : undefined) ?? recent.map(familyOf).find(Boolean)) === 'omada';
  const clearStop = shortChoice || /\b(?:kabisa|stop working|stop access|disconnect|isitumike|(?:one|single) ap|ap moja)\b/i.test(text);
  const action: SsidAction | undefined = hiding.test(text) ? 'hide' : stopping.test(text) && clearStop
      ? 'stop' : pending?.action;
  if (!action) return { pending: { omada }, body: say(
    'Unataka jina la Wi‑Fi lisitokee kwenye orodha ya simu, au unataka Wi‑Fi hiyo ikome kutumika? Kuficha jina bado kunaruhusu mtu aliye nalo kujiunga.',
    'Do you want the Wi-Fi name hidden from the network list, or do you want that network to stop working? People who know the name can still join a hidden network.') };
  if (!omada) return { pending: { omada, action }, body: say(
    'Ni modeli gani ya router au access point inayotangaza Wi‑Fi hiyo? Nitakuonyesha sehemu sahihi ya mipangilio yake.',
    'Which router or access point is broadcasting that Wi-Fi network? The steps depend on its model.') };
  if (action === 'hide') return { body: say(
    'Kwenye site husika ya Omada Controller, fungua *WLAN*, hariri jina hilo, kisha kwenye *Advanced Settings* zima *SSID Broadcast* na ubonyeze *Apply*. Mtu mwenye jina hilo bado anaweza kuliandika na kujiunga.',
    'In the relevant Omada Controller site, open *WLAN*, edit that network, and turn off *SSID Broadcast* under *Advanced Settings*. Click *Apply*. People who know the network name can still enter it manually to join.') };
  return { body: say(
    'Kwenye Omada, ukiitaka izime kwenye AP moja, fungua *Devices*, chagua AP hiyo, kisha nenda *Config → Wireless → WLANs*. Zima *Enable* kwenye mstari wa SSID husika, kisha *Apply*. Kwa kuzima kwa muda kwenye AP zote za kundi hilo, tumia *WLAN Schedule* na *Radio Off* kwenye SSID. Waliounganishwa kwenye SSID hiyo watakatika sehemu ulizozima.',
    'To stop the network on one Omada AP, open *Devices*, select that AP, and go to *Config → Wireless → WLANs*. Turn off *Enable* on that SSID’s row and click *Apply*. To switch it off for a period across its WLAN group, use the SSID’s *WLAN Schedule* with *Radio Off*. Connected clients will disconnect where you turn it off.') };
}

export function sharedOmadaNetwork(text: string, say: Say, pending?: SharedNetworkContext) {
  if (supportQuestion(text)) return;
  const awaitingBandChoice = pending === true;
  const five = /\b5\s*(?:g|ghz)\b/i.test(text);
  const two = /\b2[.,]4(?:\s*(?:g|ghz))?\b/i.test(text);
  const oneName = /\b(?:ssid moja|j(?:ina|n) moja|same (?:wi-?fi |network )?name|(?:one|single) ssid)\b/i.test(text);
  const sharedName = familyOf(text) === 'omada' && oneName;
  const mobile = /\b(?:laini(?: ya simu)?|sim card|sim|mobile (?:data|internet|network)|cellular)\b/i.test(text);
  const requestingName = oneName && /\b(?:router|aps?|omada|access points?|wi[ -]?fi|ssid)\b/i.test(text) &&
    /\b(?:natak[ai]?|nahitaji|isome|zisome|zitangaze|itambue|tumia|wants?|need|use|set|combine|share|make|broadcast|can)\b/i.test(text);
  const model = modelOf(text);
  const modelReply = text.trim().split(/\s+/).length <= 7 &&
    !/[?？]|\b(?:wifi|wi-fi|mpango|vocha|kifurushi|namba|akaunti|account|pending|password|natak[ai]?|nahitaji|naomba|want|need|nunua|buy|order|stock|unayo|mnayo|inapatikana)\b/i.test(text);
  if ((awaitingBandChoice && mobile && !two) || (mobile && oneName && five && /\b4\s*g\b/i.test(text)) ||
      (pending === 'mobile_model' && model && modelReply)) {
    const explanation = say(
      'Router hupokea intaneti kutoka kwenye laini ya simu kupitia 4G au 5G, kulingana na uwezo wake na mawimbi yaliyopo. Jina la Wi-Fi (SSID) ni mpangilio tofauti. Linaweza kubaki lilelile router ikibadilisha mtandao wa simu.',
      'The router gets internet from the SIM over 4G or 5G, depending on what the router supports and the signal available. The Wi-Fi name (SSID) is a separate setting. It can stay the same when the router switches mobile networks.');
    if (model) return { body: explanation + '\n\n' + say(
      `Kwa ${model}, tafuta sehemu ya *Network Mode* au mipangilio ya mtandao wa simu. Inaonyesha 4G/LTE pekee au kuna chaguo la 5G pia?`,
      `For ${model}, look for *Network Mode* or the mobile network settings. Does it show 4G/LTE only, or is 5G listed too?`) };
    return { pending: 'mobile_model' as const, body: explanation + '\n\n' + say(
      'Ni modeli gani ya router inayopokea laini hiyo?', 'What is the model of the router that takes the SIM?') };
  }
  const agreed = /^(?:ndio|ndiyo|yes|naam)(?:\s+(?:mkuu|kaka|tafadhali|please))?[.!? ]*$/i.test(text.trim());
  const wifiChoice = /^(?:(?:ndiyo|ndio|yes|ni|za|bendi za|the|i mean|namaanisha)\s+)*wi[ -]?fi[.!? ]*$/i.test(text.trim());
  const bandReply = /^(?:(?:ni|ndio|ndiyo|yes|namaanisha|i mean|the)[, ]+)*2[.,]4\s*(?:ghz?)?\s*(?:na|and|&)\s*5\s*(?:ghz?)?[.!? ]*$/i.test(text.trim());
  if ((sharedName && two && five) || (awaitingBandChoice && !mobile && (bandReply || agreed || wifiChoice))) return { body: say(
    'Kwenye Omada Controller, chagua site husika, fungua WLAN, kisha hariri jina la Wi-Fi (SSID) unalotaka kutumia. Kwenye Band, chagua 2.4 GHz na 5 GHz ikiwa AP inazitumia zote mbili. Kama SSID hiyo inatumia portal ya wageni, hakikisha bado imechaguliwa kwenye portal profile.',
    'In Omada Controller, open the site’s WLAN settings and edit the network name (SSID) you want to use. Under Band, select 2.4 GHz and 5 GHz if the AP supports both. If that SSID uses a guest portal, check that the portal profile still includes it.') };
  if (sharedName && five && /\b4\s*g\b/i.test(text)) return { pending: true as const, body: say(
    'Unamaanisha bendi za Wi-Fi za Omada, 2.4 GHz na 5 GHz, zionekane kwa jina moja? Hilo linawezekana kwenye AP inayotumia bendi zote mbili. Kama unamaanisha intaneti ya laini ya simu ya 4G na 5G, niambie modeli ya router unayotumia.',
    'Do you mean showing Omada’s 2.4 GHz and 5 GHz Wi-Fi bands under one name? That’s possible on an AP that supports both bands. If you mean 4G and 5G mobile internet, what router model are you using?') };
  const suppliedModel = pending === 'model' && modelReply && (model || familyOf(text));
  if (!requestingName && !suppliedModel) return;
  if (sharedName || suppliedModel && familyOf(text) === 'omada') return { body: say(
    'Kwenye Omada Controller, fungua *WLAN* ya site husika. Tumia SSID ileile kwa bendi zote ambazo AP inatumia. Kama unataka AP kadhaa zitangaze jina hilo, angalia kama ziko kwenye kundi sahihi la WLAN. Kwa SSID ya wageni, hakikisha bado imechaguliwa kwenye portal profile.',
    'In Omada Controller, open *WLAN* for the affected site. Use the same SSID across the bands your AP supports. If several APs should broadcast it, check their WLAN group. For a guest SSID, confirm the portal profile still includes it.') };
  if (suppliedModel && model) return { body: say(
    'Kwenye mipangilio ya Wi-Fi, angalia kama router ina bendi za 2.4 GHz na 5 GHz. Ikiwa zipo na kila bendi ina mipangilio yake, tumia jina lilelile na mipangilio ileile ya usalama kwenye zote ili zionekane kwa jina moja.',
    'In Wi-Fi settings, check whether the router has 2.4 GHz and 5 GHz bands. If both are available and configured separately, use the same network name and security settings on both to show one name.') };
  return { pending: 'model' as const, body: say(
    'Jina moja la Wi-Fi linawezekana kwenye bendi mbili ikiwa router inaziunga mkono. Ni modeli gani ya router au access point uliyonayo? Hapo tutaangalia mipangilio yake.',
    'One Wi-Fi name can be used across both bands if your router supports them. What router or access point model do you have? The settings depend on the device.') };
}

const guides: Record<Exclude<Family, 'cudy'>, readonly [string, string]> = {
  omada: [
    'Unganisha AP kwenye uplink na chanzo cha umeme kinachoendana na modeli. Kwenye Omada Controller, hakikisha AP inaonekana na ipo kwenye site sahihi. Portal ya wageni inaunganishwa kwa maelekezo ya mfumo uliochagua.',
    'Connect the AP to the uplink and the power source specified for that model. In Omada Controller, confirm the AP appears under the correct site. Use your chosen platform’s instructions to connect the guest portal.',
  ],
  mikrotik: [
    'Hakikisha MikroTik ina internet kwenye WAN na una nakala ya usanidi wa sasa. Fungua site husika kwenye LubFy, chagua Add Router, kisha linganisha modeli na RouterOS kabla ya kutumia maelekezo ya enrollment yanayotolewa kwenye dashboard.',
    'Check that the MikroTik has WAN internet and back up its current configuration. Open the site in LubFy, choose Add Router, and confirm the model and RouterOS version before following the dashboard’s enrollment instructions.',
  ],
  ruijie: [
    'Fungua site kwenye LubFy na kagua kama modeli yako ina External Portal au WiFiDog. Hifadhi modeli na firmware za kifaa. Mpangilio wa portal utategemea protocol inayopatikana kwenye modeli hiyo.',
    'Open the site in LubFy and check whether the model offers External Portal or WiFiDog. Note the device model and firmware. The portal setup depends on the protocol available on that model.',
  ],
  unifi: [
    'Hakikisha kifaa kinaonekana kwenye site sahihi ya UniFi Network. Kwenye LubFy chagua kama lengo ni portal ya wageni au kufuatilia vifaa kwenye inventory. Hatua za guest authorization hutegemea Network Application na protocol uliyochagua.',
    'Confirm the device appears under the right UniFi Network site. In LubFy, decide whether you are setting up a guest portal or inventory tracking. Guest authorization depends on the Network Application and selected protocol.',
  ],
  cambium: [
    'Tambua kwanza kama Cambium inasimamiwa kupitia cnMaestro Cloud, cnMaestro On-Prem au moja kwa moja kwenye AP. Kwenye LubFy chagua namna hiyo hiyo ya usimamizi; kila moja ina utaratibu wake wa portal.',
    'Identify whether the Cambium is managed through cnMaestro Cloud, cnMaestro On-Prem, or directly on the AP. Select the matching management mode in LubFy; each has a different portal setup.',
  ],
};

const setupRequest = /\b(?:nafungaje|ninafungaje|nitaifungaje|nafanyaje installation|(?:ni)?na(?:[ik]i?)?(?:unganisha|sanidi)(?:je| vipi| namna gani)|kuinstall vipi|nataka ku(?:i|ki)?unganisha|(?:namna|jinsi) ya (?:kuinstall|kufunga|kusanidi|kuunganisha|kufanya config(?:uration)?|ku[ -]?configure)|hatua za (?:installation|kufunga|kusanidi|kuunganisha)|how (?:to|do i|can i) (?:install|set up|configure|connect)|installation guide|setup guide|setup steps)\b/i;
const addingDevice = /\b(?:ku[ -]?)?add\s+(?:(?:a|my|another|new|the)\s+){0,2}(?:device|router|access point|AP|kifaa|vifaa)\b|\b(?:kuongeza|kusajili|kuingiza)\s+(?:device|router|access point|AP|kifaa|vifaa)\b/i;
const pricing = /\b(?:bei|price|gharama|cost|shingapi|kiasi gani|how much|quotation|invoice)\b/i;
const familyOf = (text: string) => families.find(([, pattern]) => pattern.test(text))?.[0];
const withoutMikroTik = /\b(?:bila(?: kutumia| kuwa na)?|without(?: using)?|no)\s+(?:(?:a|the|router ya)\s+)?(?:mikrotik|microtick)\b/i;
const firmwareOf = (text: string) =>
  /\b(?:firmware|routeros|reyeeos|version|toleo)\s*(?:(?:ni|is)\s*)?v?([0-9]+(?:\.[0-9]+){1,3})\b|^v?([0-9]+(?:\.[0-9]+){1,3})$/i.exec(text.trim())?.slice(1).find(Boolean);
const modelOf = (text: string) =>
  /\b(?:(?:rg[- ]?)?rap[- ]?\d{1,5}[a-z0-9-]*(?: (?:od|wall)(?: lite)?)?|h[ae]p[ -]+(?:ax\s*(?:lite|\d+)|ac\s*(?:lite|\d+)?|lite)|(?:eap|wr|rb|er|c|ax)[- ]?\d{1,5}[a-z0-9-]*|[a-z]{2,9}-?\d{2,5}[a-z0-9-]*|rg-[a-z]{2,4}\d{3,5}[a-z0-9-]*)\b/i.exec(text)?.[0];

const omadaApLabel = /\beap[ -]?(\d{3,4})(?:[ -]+(outdoor|indoor|wall|hd|desktop))?\b/i;
const asksCompatibility = /\b(?:inakubali|inaweza kukubali|ina(?:weza )?\s*ku(?:tumia|fanya kazi)|[iu]na(?:fanya|fnya|fany) kazi|inaendana|itaendana|inaoana|inasaidia|(?:naweza|inaweza) (?:ku(?:i|ki)?tumia|ku(?:i|ki)?unganisha)|(?:does|will|can)\b[^.!?\n]{0,50}\b(?:work|support|use|add)|compatible|compatibility|works? with)\b/i;

function omadaCompatibilityRequest(text: string, defaultSystem?: System): OmadaCompatibilityContext | undefined {
  const label = omadaApLabel.exec(text);
  const system = systemFrom(text) || defaultSystem;
  if (!label || !system || !asksCompatibility.test(text)) return;
  const variant = label[2]?.toLowerCase();
  const model = 'EAP' + label[1] + (variant ? '-' + variant : '');
  const hardwareVersion = /^(?:\s+|\s*[,;]\s*)(?:hardware\s+)?v(?:er(?:sion)?\.?\s*:?\s*)?(\d+(?:\.\d+){0,2})\b/i.exec(text.slice(label.index + label[0].length))?.[1];
  return { model, system, hardwareVersion };
}

export function omadaCompatibilityTurn(text: string, system: System | undefined, pending: OmadaCompatibilityContext | undefined,
  previousRequest: string | undefined, say: Say): { body: string; pending?: OmadaCompatibilityContext } | undefined {
  if (pricing.test(text) || setupRequest.test(text) ||
      /\b(?:stock|buy|nunua|mna(?:zo|yo)|picha|photo|mesh|reboot|reset|nimeshindwa|haifanyi kazi|not working|offline|error)\b/i.test(text) ||
      /\b(?:wote[ -]?fy|ss[ -]?domada)\b/i.test(text) && /\blub[ -]?fy\b/i.test(text)) return;
  let request = omadaCompatibilityRequest(text, system);
  if (!request) {
    const carried = pending ?? (previousRequest && omadaCompatibilityRequest(previousRequest, system));
    if (!carried || (systemFrom(text) && systemFrom(text) !== carried.system)) return;
    const versionAnswer = /^(?:(?:ni|imeandikwa|it says)\s+)?(?:(?:hardware\s+)?(?:v|ver(?:sion)?\.?\s*:?\s*))\s*(\d+(?:\.\d+){0,2})(?:[, ]+(?:mkuu|boss|kaka|tafadhali|please))?[.! ]*$/i.exec(text.trim());
    const labelAnswer = /^(?:(?:ni|imeandikwa|it says)\s+)?eap[ -]?110(?:[ -]+(outdoor|indoor))?(?:\s+v(?:er\.?\s*:?\s*)?(\d+(?:\.\d+){0,2}))?[.! ]*$/i.exec(text.trim());
    const variantAnswer = /^EAP110(?:-(?:indoor|outdoor))?$/.test(carried.model) && labelAnswer;
    if (pending && versionAnswer) request = { ...carried, hardwareVersion: versionAnswer[1] };
    else if (pending && variantAnswer) request = { ...carried, model: 'EAP110-' + (variantAnswer[1]?.toLowerCase() ?? 'indoor'),
      hardwareVersion: variantAnswer[2] ?? carried.hardwareVersion };
    else if (!omadaApLabel.test(text) && !familyOf(text) && asksCompatibility.test(text) && text.trim().split(/\s+/).length <= 12) request = carried;
    else return;
  }
  const { model, system: target, hardwareVersion } = request;
  const platform = systemLabel(target);
  const modelLabel = model.replace(/-indoor$/, '').replace(/-outdoor$/, '-Outdoor').replace(/-wall$/, '-Wall')
    .replace(/-hd$/, ' HD').replace(/-desktop$/, '-Desktop');
  if (/^EAP110(?:-(?:indoor|outdoor))?$/.test(model)) {
    // https://www.omadanetworks.com/ae/omada_compatibility_list/
    // TP-Link's Omada compatibility list distinguishes EAP110 V4 from EAP110-Outdoor V3.
    // Outdoor V4 has a separate SDN firmware release. Older V1 and indoor V2 appear in the app's standalone-only list.
    const major = Number(hardwareVersion?.split('.')[0]);
    const confirmed = /^4(?:\.0+)?$/.test(hardwareVersion ?? '') ||
      model === 'EAP110-indoor' && hardwareVersion === '4.20' ||
      model === 'EAP110-outdoor' && /^3(?:\.0+|\.20)?$/.test(hardwareVersion ?? '');
    if (confirmed) return { body: say(
      `Ndiyo, *${modelLabel} V${hardwareVersion}* inaweza kutumika na ${platform} kupitia *Omada Controller* ikiwa ina firmware inayolingana. Anza kwa kuhakikisha AP inaonekana *Connected* kwenye *Devices* za Controller ya site yako kabla ya kusanidi portal.`,
      `Yes, *${modelLabel} V${hardwareVersion}* can work with ${platform} through *Omada Controller* with compatible firmware. Check that it shows *Connected* under *Devices* in your site's Controller before setting up the portal.`) };
    if (major === 1 || major === 2 && model === 'EAP110-indoor') return { body: say(
      `*${modelLabel} V${hardwareVersion}* imeorodheshwa kwa matumizi ya *Standalone* kwenye Omada App. Kwa portal ya ${platform}, tumia AP inayosimamiwa na *Omada SDN Controller*.`,
      `*${modelLabel} V${hardwareVersion}* is listed for *Standalone* use in the Omada App. For the ${platform} portal, use an AP managed by *Omada SDN Controller*.`) };
    if (hardwareVersion && model === 'EAP110') return { pending: request, body: say(
      `Nimepata *V${hardwareVersion}*. Kwenye lebo imeandikwa *EAP110* au *EAP110-Outdoor*? Toleo linalokubaliwa na Omada hutegemea modeli kamili.`,
      `Got it, *V${hardwareVersion}*. Does the label say *EAP110* or *EAP110-Outdoor*? Omada support depends on the full model name.`) };
    if (!hardwareVersion) return { pending: request, body: say(
      `EAP110 inaweza kufanya kazi kwenye ${platform} kupitia *Omada Controller*, kutegemea toleo. TP-Link imethibitisha *EAP110 V4* na *EAP110-Outdoor V3* kwa firmware inayolingana. Ni modeli gani kamili na namba ya *Ver* iliyo kwenye lebo ya kifaa chako?`,
      `EAP110 can work with ${platform} through *Omada Controller*, depending on the hardware revision. TP-Link confirms *EAP110 V4* and *EAP110-Outdoor V3* with compatible firmware. What full model and *Ver* are printed on your AP's label?`) };
  }
  const recordedLabel = hardwareVersion ? `${modelLabel} V${hardwareVersion}` : modelLabel;
  return { pending: hardwareVersion ? undefined : request, body: say(
    `Kwa ${platform}, *${recordedLabel}* inahitaji kuonekana kwenye *Omada Controller* ya site husika. Uoanifu unategemea toleo la kifaa, firmware na Controller. ${hardwareVersion ? 'Unaweza kuniambia kama AP inaonekana Connected kwenye Controller?' : 'Namba ya Ver iliyo kwenye lebo ya AP ni ipi?'}`,
    `For ${platform}, *${recordedLabel}* needs to be managed by the site's *Omada Controller*. Compatibility depends on the hardware revision, firmware and Controller. ${hardwareVersion ? 'Does this AP appear as Connected in your Controller?' : 'What Ver is printed on the AP label?'}`) };
}

function omadaRequirements(text: string, memory: Conversation['memory'], say: Say) {
  const omada = familyOf(text) === 'omada';
  const router = /\b(?:bila(?: kuwa na)?|without|no)\s+(?:(?:a|the|router ya)\s+)?(?:mikrotik|mikrtotik|mikrtik|microtick)\b/i.test(text);
  const controller = /\b(?:bila(?: kuwa na)?|sina|hatuna|without|(?:i|we) don.t have|no|do (?:i|we) need|lazima (?:niwe|tuwe) na)\s+(?:(?:a|an|the)\s+)?(?:omada )?controller\b/i.test(text) &&
    (omada || memory.setup?.family === 'omada');
  const pending = memory.setup?.waitingForOmadaUse;
  const platform = systemFrom(text) || memory.setup?.system || memory.systemInUse;
  const billing = /\b(?:vocha|vouchers?|billing|portal|kuuza (?:wi-?fi|intaneti)|sell(?:ing)? wi-?fi)\b/i.test(text) || Boolean(systemFrom(text));
  const ordinary = /\b(?:wi-?fi ya kawaida|wi-?fi tu|kwa nyumbani|ordinary wi-?fi|basic wi-?fi|regular wi-?fi|home (?:wi-?fi|use)|standalone)\b/i.test(text);
  const asksPurpose = (omada && router) || controller;
  const otherFamily = families.some(([family, pattern]) => family !== 'omada' && pattern.test(text));
  if (!asksPurpose && !(pending && (billing || ordinary) && text.trim().split(/\s+/).length <= 9 && !otherFamily)) return;
  const standalone = say('Kwa Wi-Fi ya kawaida, Omada EAP inaweza kufanya kazi kwenye *Standalone Mode*. Iunganishe kwenye LAN ya router yako na utumie umeme wa PoE unaolingana na modeli.',
    'For ordinary Wi-Fi, an Omada EAP can run in *Standalone Mode*. Connect it to your router’s LAN and use the PoE power specified for the model.');
  const paid = platform ? say(
    `Kwa portal ya ${systemLabel(platform)} kwenye Omada, EAP inahitaji kusimamiwa na *Omada Controller*. Kagua kama site yako tayari ina Controller iliyohostiwa kabla ya kununua nyingine.`,
    `For the ${systemLabel(platform)} portal on Omada, the EAP needs to be managed by an *Omada Controller*. Check whether your site already has a hosted controller before buying one.`) : say(
    'Kwa vocha za WoteFy au LubFy kupitia Omada, EAP inahitaji kusimamiwa na *Omada Controller* ili portal ifanye kazi.',
    'For WoteFy or LubFy vouchers through Omada, the EAP needs to be managed by an *Omada Controller* for the portal.');
  memory.setup = { ...memory.setup, family: 'omada', system: platform, waitingForOmadaUse: !billing && !ordinary ? true : undefined };
  const routerAnswer = router ? say('Ndiyo, unaweza kutumia Omada AP bila router ya MikroTik.',
    'Yes, you can use an Omada AP without a MikroTik router.') : '';
  const question = !billing && !ordinary ? say('Unataka Wi-Fi ya kawaida au kuuza vocha?', 'Do you want ordinary Wi-Fi or paid vouchers?') : '';
  return [routerAnswer, !billing || ordinary ? standalone : '', !ordinary || billing ? paid : '', question].filter(Boolean).join('\n\n');
}

function omadaAdoptionHelp(say: Say) {
  return say(
    'Fungua site husika kwenye Omada Controller na uangalie *Devices*. Linganisha kifaa na MAC iliyo kwenye lebo. Kikionekana kama *Pending*, chagua *Adopt* kwenye kifaa hicho. Kama hakionekani, niambie kama Controller ipo kwenye mtandao uleule au iko mbali.',
    'Open the correct site in Omada Controller and check *Devices*. Match the device to the MAC on its label. If it appears as *Pending*, select *Adopt* for that device. If it doesn’t appear, tell me whether the controller is on the same network or remote.');
}

export function apReplacement(text: string, memory: Conversation['memory'], pending: OmadaExpansionContext | undefined, say: Say) {
  if (pricing.test(text) || emailOf(text)) return;
  const platform = systemFrom(text) || pending?.system || memory.systemInUse || memory.system;
  if (platform !== 'wotefy') return;
  const replacement = /\b(?:access?\s*point|ap|eap)\b/i.test(text) &&
    (/\b(?:replace|swap|(?:ku|ni|na|niki)?badilish[ae])\s+(?:(?:my|the|an|existing|hii)\s+)?(?:ap|access?\s*point|eap)\b/i.test(text) ||
     /\b(?:ni|ku|niki)to[ae]\b.*\b(?:ni|ku)wek[ae]\b/i.test(text));
  const modelAnswer = pending?.replacementModel && /^(?:(?:ni|mpya|ya|modeli?|the|new|is|tp[ -]?link|omada)\s+)*eap[ -]?\d{3,4}(?:[ -](?:indoor|outdoor|wall|hd))?[.! ]*$/i.test(text.trim());
  const otherDevice = pending?.replacementModel && familyOf(text) && familyOf(text) !== 'omada' &&
    text.trim().split(/\s+/).length <= 5 && !supportQuestion(text);
  if (otherDevice) return { context: { site: 'same', system: platform } as OmadaExpansionContext, body: say(
    'Kifaa hicho si cha Omada. Kabla ya kuondoa AP ya zamani, hakiki na timu ya WoteFy kama modeli hiyo inaweza kutumia portal ya site yako. AP ya zamani bado inafanya kazi?',
    'That device is outside the Omada family. Before removing the old AP, check with the WoteFy team whether that model can use your site portal. Is the old AP still working?') };
  if (!replacement && !modelAnswer) return;
  const context: OmadaExpansionContext = { site: 'same', system: platform };
  if (modelAnswer) return { context, body: say(
    'Kwa EAP hiyo, hakiki kwanza kama toleo lake linakubalika kwenye Omada Controller yako. Kwenye site ileile, fungua *Devices* na ulinganishe MAC ya AP mpya kabla ya kuichagua kwa *Adopt*. Jaribu Wi-Fi na portal ya wageni kabla ya kuondoa AP ya zamani.',
    'Check the EAP hardware version against your Omada Controller first. On the same site, open *Devices*, match the new AP by MAC and choose *Adopt*. Test guest Wi-Fi and the portal before removing the old AP.') };
  context.replacementModel = true;
  return { context, body: say(
    'Kwa akaunti yako ya WoteFy, kwanza hakiki kama AP mpya inaweza kusajiliwa kwenye site ileile ya Omada Controller. Usiondoe AP ya zamani kabla ya kuhakiki hilo. Unataka kuweka modeli gani?',
    'For your existing WoteFy account, first check whether the replacement AP can join the same Omada Controller site. Keep the old AP in place until you confirm compatibility. Which model are you switching to?') };
}

export function extraOmadaAccessPoint(text: string, memory: Conversation['memory'], say: Say, previous?: string, pending?: OmadaExpansionContext) {
  if (pricing.test(text)) return;
  const ap = /\b(?:aps?|eap(?:[ -]?\d+)?|access?\s*points?)\b/i;
  const additional = /\b(?:kuongeza|ongeza|nikiongeza|nikitaka kuongeza|nyingine|nyengine|mpya|add(?:ing)?|another|extra|additional|second|new)\b/i;
  const billing = /\b(?:billing|subscription|mfumo|portal)\b/i;
  const namedFamilies = families.filter(([, pattern]) => pattern.test(text));
  if (namedFamilies.some(([family]) => family !== 'omada')) return;
  const platform = systemFrom(text);
  const siteSystem = platform || pending?.system || systemFrom(previous ?? '') || memory.systemInUse || memory.system;
  const family = namedFamilies[0]?.[0] ?? familyOf(previous ?? '') ?? memory.setup?.family;
  const differentSite = /\b(?:site (?:yangu |hiyo )?(?:mpya|tofauti|nyingine)|eneo (?:jipya|tofauti|jingine)|(?:new|another|different|separate) site)\b/i.test(text);
  const sameSite = /\b(?:site (?:ile ?ile|hiyo ?hiyo|hiyohiyo)|(?:the )?same site)\b/i.test(text);
  const context: OmadaExpansionContext = { site: differentSite ? 'different' : sameSite ? 'same' : pending?.site ?? 'same', system: siteSystem || undefined };
  const missingDevice = /\b(?:sioni (?:kifaa|[ae]p)|kifaa hakionekani|[ae]p haionekani|(?:device|ap|eap) (?:isn.t listed|doesn.t show up)|(?:can.t|cannot) see (?:the )?(?:device|ap|eap))\b/i.test(text);
  const adoptionQuestion = /\b(?:adopt(?:ing|ion)?|adopti|naiadopt|nai-adopt|nitaadopt)\b/i.test(text) &&
    /\b(?:jinsi|namna|hatua|vipi|vp|nawezaje|how|steps)\b/i.test(text);
  if (pending && missingDevice) return { context: { ...context, checkingController: true as const }, body: say(
    'Hakikisha AP ina umeme wa PoE na waya wake umeunganishwa kwenye mtandao wa site. Kwenye *Devices* ya Omada Controller, chagua site husika na utafute kwa MAC iliyo kwenye lebo. Controller ipo kwenye mtandao huo huo au iko mbali?',
    'Check that the AP has PoE power and that its Ethernet cable connects to the site network. In Omada Controller’s *Devices*, select the correct site and look for the MAC on the label. Is your controller on that network or hosted elsewhere?') };
  if (pending && adoptionQuestion && !supportQuestion(text)) return { context, body: omadaAdoptionHelp(say) };
  if (pending?.checkingController && !supportQuestion(text)) {
    const location = /^(?:(?:controller|iko|ipo|kwenye|it is|it's|on|the|a)\s+)*(mbali|cloud|remote|hosted|mtandao (?:uleule|huo ?huo)|same network|local)(?:\s+(?:mkuu|kaka|boss))?[.!? ]*$/i.exec(text.trim())?.[1];
    if (location) return { context, body: /^(?:local|same network|mtandao)/i.test(location) ? say(
      'Kwa Controller ya ndani, angalia kwenye orodha ya DHCP ya router kama AP imepata IP. Kisha hakiki Controller na AP zipo kwenye mtandao unaoruhusu zionane. Ukiona AP kwenye DHCP lakini haionekani kwenye *Devices*, niambie kama AP na Controller ziko kwenye VLAN tofauti.',
      'For a local controller, check the router’s DHCP list for the AP’s IP. Verify that the controller and AP are on networks that can reach each other. If DHCP lists the AP but Devices doesn’t, are they on different VLANs?')
      : dashboardHelp('controller_address', siteSystem || '', say) };
  }
  const fullRequest = ap.test(text) && additional.test(text) && billing.test(text);
  const changesPlatform = platform && /^(?:(?:ndio|ndiyo|sawa|ila|na|lakini|kwenye|kwa|ni|ok|yes|but|and|on|with)\s+)*(?:lub[ -]?fy|wote[ -]?fy|ss[ -]?domada)(?:\s+(?:je|mkuu|then|though))?[.!? ]*$/i.test(text.trim());
  const scopeAnswer = pending && text.trim().split(/\s+/).length <= 10 && (differentSite || sameSite || changesPlatform);
  if (supportQuestion(text) || (!fullRequest && !scopeAnswer) ||
      (!pending && (family ? family !== 'omada' : siteSystem !== 'wotefy'))) return;
  if (context.site === 'different') return { context, body: say(
    'Kwa site mpya, sajili AP kwenye site hiyo ya Omada Controller, kisha hakiki site imeunganishwa na mfumo wa billing na portal yake imewekwa. Angalia kama mpango wako wa sasa una nafasi ya site na AP nyingine kabla ya kubadili mpango.',
    'For a new site, adopt the AP in that Omada Controller site, then check that the site is linked to billing and has its portal configured. Check your current plan’s site and device limits before changing plans.') };
  return { context, body: say(
    'Kwenye site ileile, AP mpya ya Omada inaweza kutumia billing iliyopo. I-adopt kwenye site hiyo katika Omada Controller, hakikisha *WLAN Group* yake inatangaza SSID ya wageni iliyopo, kisha jaribu kwa simu kama portal inafunguka. Angalia pia kama mpango wako una nafasi ya AP nyingine.',
    'On the same site, another Omada AP can use the existing billing setup. Adopt it in that Omada Controller site, check its *WLAN Group* broadcasts the existing guest SSID, and test that the portal opens on a phone. Check that your current plan has room for another AP.') };
}

export function installationGuide(text: string, memory: Conversation['memory'], say: Say) {
  if (!pricing.test(text) && !supportQuestion(text) && !emailOf(text)) {
    const requirements = omadaRequirements(text, memory, say);
    if (requirements) return requirements;
  }
  const system = systemFrom(text);
  const writtenModel = modelOf(text);
  // A model identifies the device even when the question mentions other equipment as a constraint.
  const named = (writtenModel && familyOf(writtenModel)) || familyOf(text.replace(withoutMikroTik, ' '));
  const directQuestion = Boolean(system && named) &&
    /\b(?:naweza (?:ku)?unganisha|inaweza (?:ku)?unganishwa|can (?:i|we) connect|can it connect|does it connect)\b/i.test(text);
  const setupText = text.replace(/^(?:hi|hello)[ ,]+(?:(?:ssdomada|wotefy|lubfy) )?support[, ]+i need help with:\s*/i, '');
  const deviceConfiguration = Boolean(named && writtenModel && /\b(?:configuration|setup|usanidi)\b/i.test(setupText));
  const explicit = setupRequest.test(setupText) || addingDevice.test(setupText) || directQuestion || deviceConfiguration;
  const asksAdoptionSteps = /\b(?:jinsi ya|namna ya|hatua za|how (?:to|do i|can i|should i))\s+(?:ku[ -]?)?(?:re[ -]?)?adopt\b/i.test(text);
  if (named === 'omada' && asksAdoptionSteps && !pricing.test(text) && !supportQuestion(text)) return omadaAdoptionHelp(say);
  const writtenFirmware = firmwareOf(text);
  const portalAnswer = memory.setup?.waitingForCudyPortal &&
    /^(?:ndiyo|ndio|yes|ipo|ninaiona|naiona|i see it|it.s there|hapana|no|haipo|sioni|siioni|i don.t see it)(?:\s+(?:(?:hiyo |the )?external portal server|mkuu|boss))?[.!? ]*$/i.exec(text.trim())?.[0];
  const followUp = memory.setup && text.trim().split(/\s+/).length <= 7 && (system || named || writtenModel || writtenFirmware || portalAnswer);
  if ((!explicit && !followUp) || pricing.test(text) || supportQuestion(setupText) || emailOf(text)) return;
  if (!named && /\b(?:ofisi|majengo|nyumba|offices|buildings|houses)\b/i.test(text) &&
      /\b(?:mbili|tatu|two|three|km|kilomet\w*|point.to.point)\b/i.test(text)) return;

  const refersToQuote = /\b(?:hii|hiki|hiyo|ile|yake|this|that|it)\b/i.test(text);
  const quoted = refersToQuote ? memory.product?.name ?? '' : '';
  const identified = memory.deviceIdentification?.purpose === 'help' ? memory.deviceIdentification : undefined;
  const identifiedFamily = familyOf([identified?.brand, identified?.model].filter(Boolean).join(' '));
  const useIdentified = explicit && !writtenModel && (!named || named === identifiedFamily);
  const previous = explicit || (named && memory.setup?.family && named !== memory.setup.family) ? undefined : memory.setup;
  const family = named ?? (useIdentified ? identifiedFamily : undefined) ?? familyOf(quoted) ?? previous?.family;
  const selected = system || previous?.system || (explicit ? memory.systemInUse : undefined);
  const model = writtenModel ?? (useIdentified ? identified?.model : undefined) ?? modelOf(quoted) ?? previous?.model;
  const sameModel = model?.replace(/[ -]/g, '').toLowerCase() === previous?.model?.replace(/[ -]/g, '').toLowerCase();
  const firmware = writtenFirmware ?? (sameModel ? previous?.firmware : undefined);
  const identity = { family, system: selected, model, firmware };
  memory.setup = identity;

  if (!family) {
    return model
      ? say(`Kwa ${model}, nahitaji chapa kamili na kazi unayotaka kifanye ili nichague mwongozo sahihi. Ni chapa gani iliyo kwenye lebo?`,
        `For ${model}, I need the full brand and intended use to find the right guide. Which brand is on the label?`)
      : say('Tuanze na modeli kamili iliyo kwenye lebo ya kifaa. Nikijua modeli, nitakagua mwongozo na mfumo unaofaa kwa kazi unayotaka.',
        'Let’s start with the exact model from the device label. I can use it to check the guide and which platform fits your setup.');
  }
  if (family === 'omada' && !selected) {
    return say('Omada ina njia tofauti za kuunganisha portal kwenye WoteFy na LubFy. Unatumia mfumo upi kwa kifaa hiki?',
      'Omada uses different portal setup paths for WoteFy and LubFy. Which platform will you use for this device?');
  }
  if (selected === 'wotefy' && family !== 'omada') {
    return say('WoteFy hutumia Omada Controller. Kwa familia hii ya vifaa, tunaweza kukagua njia ya LubFy. Unataka kutumia kifaa hiki kwa Wi-Fi ya kawaida au kwa portal ya wageni?',
      'WoteFy uses Omada Controller. For this device family, we can check the LubFy setup. Are you setting up ordinary Wi-Fi or a guest portal?');
  }

  const target = selected || 'lubfy';
  memory.setup = { ...identity, system: target };
  // LubFy lists RAP62-OD in web/lib/ruijie-ap.ts and provides the WiFiDog wizard steps after enrollment.
  if (family === 'ruijie' && target === 'lubfy' && /^(?:rg[- ]?)?rap[- ]?62[- ]?od$/i.test(model ?? '')) {
    if (!firmware) return say(
      'Ndiyo, RG-RAP62-OD inaweza kuunganishwa na portal ya LubFy kupitia *External Auth WiFiDog* bila MikroTik au gateway ya ziada ya portal, ikiwa firmware ina chaguo hilo. AP bado inahitaji muunganisho wa intaneti kutoka kwenye mtandao wako. Ruijie Cloud au ukurasa wa kifaa unaonyesha toleo gani la *ReyeeOS*?',
      'Yes. The RG-RAP62-OD can connect to the LubFy portal via *External Auth WiFiDog* without a MikroTik or a separate portal gateway when its firmware offers that option. The AP still needs an internet connection from your network. What *ReyeeOS* version does Ruijie Cloud or the device page show?');
    delete memory.setup;
    return say(
      `Kwa RG-RAP62-OD yenye ReyeeOS ${firmware}, kagua *Captive Portal* kwenye project ya Ruijie Cloud. Ukiiona *External → Reyee AP → WiFiDog*, ongeza kifaa kwenye site husika ya LubFy kama *Ruijie / Reyee → AP → WiFiDog*. Tumia URL ambayo LubFy itatoa, kisha jaribu portal kwa simu moja ili uhakikishe ukurasa wa kuingia unafunguka. Ukikosa chaguo la WiFiDog, niambie chaguo unazoona.`,
      `For the RG-RAP62-OD running ReyeeOS ${firmware}, check *Captive Portal* in its Ruijie Cloud project. If you see *External → Reyee AP → WiFiDog*, add the device to the right LubFy site as *Ruijie / Reyee → AP → WiFiDog*. Use the URL LubFy provides, then check on one guest phone that the sign-in page opens. If WiFiDog is missing, tell me which options you see.`);
  }
  if (family === 'cudy') {
    if (!model) return say(
      'Ni modeli gani kamili iliyo kwenye lebo ya Cudy? Hatua za kuiunganisha na portal ya LubFy zinategemea modeli na firmware.',
      'What exact model is printed on the Cudy label? The LubFy portal setup depends on the model and firmware.');
    if (!firmware) return say(
      `Nimepata modeli ${model}. Toleo la firmware linaloonekana kwenye ukurasa wa usimamizi wa kifaa ni lipi?`,
      `I have the model, ${model}. What firmware version is shown on the device’s administration page?`);
    if (!portalAnswer) {
      memory.setup.waitingForCudyPortal = true;
      return say(
        `Kwa ${model} yenye firmware ${firmware}, fungua *Captive Portal* kwenye Cudy. Kwenye *Authentication*, unaona chaguo la *External Portal Server*?`,
        `For ${model} with firmware ${firmware}, open *Captive Portal* on the Cudy. Under *Authentication*, do you see *External Portal Server*?`);
    }
    if (/^(?:hapana|no|haipo|sioni|siioni|i don.t see it)\b/i.test(portalAnswer)) {
      memory.setup.waitingForCudyPortal = true;
      return say(
        'Hatua za LubFy za portal ya nje zinahitaji chaguo hilo. Tuma majina ya chaguo zilizo chini ya *Authentication* au picha ya menyu ukiwa umeficha taarifa za kuingia.',
        'LubFy’s external portal setup requires that option. Send the names you see under *Authentication* or a screenshot with any sign-in details hidden.');
    }
    delete memory.setup;
    return say(
      'Kwenye LubFy, fungua *Routers*, ongeza Cudy kwenye site husika na ufungue maelekezo yatakayoonekana. Kwenye Cudy, chagua *External Portal Server* na *Manual*. Bandika thamani ya *UAM Server* na orodha za *UAM Allowed* na *UAM Domain* zilizoonyeshwa na LubFy kwenye sehemu zinazolingana. Mwongozo huo unaacha *Captive Portal URL* na *UAM Secret* wazi. Ukihifadhi, jaribu simu moja kwenye Wi-Fi ya wageni.',
      'In LubFy, open *Routers*, add the Cudy to the correct site, and open the setup instructions. On the Cudy, choose *External Portal Server* and *Manual*. Paste the *UAM Server*, *UAM Allowed*, and *UAM Domain* values from LubFy into their matching fields. The guide leaves *Captive Portal URL* and *UAM Secret* blank. After saving, test on one phone connected to the guest Wi-Fi.');
  }
  const [sw, en] = guides[family];
  const platformStep = family === 'omada' ? target === 'wotefy'
    ? say('Kwenye site ya WoteFy, tumia SSID ya wageni iliyoandaliwa kwa portal ya WoteFy. Kagua kuwa SSID na profile ya portal ni za site moja.',
      'In WoteFy, use the guest SSID for that site’s WoteFy portal. Check that the SSID and portal profile are assigned to the same site.')
    : say('Fungua site kwenye LubFy na tumia profile ya portal ya LubFy kwa SSID ya wageni. Kagua kuwa site iliyo kwenye Omada inalingana na ile uliyochagua kwenye LubFy.',
      'Open the site in LubFy and use its portal profile for the guest SSID. Check that the Omada site matches the site selected in LubFy.') : '';
  const title = say(`*Hatua za mwanzo kwenye ${systemLabel(target)}*`, `*First steps for ${systemLabel(target)}*`);
  const next = !model
    ? say('Modeli kamili iliyo kwenye lebo ni ipi?', 'What exact model is shown on the label?')
    : !firmware
      ? say(`Nimepata modeli ${model}. Toleo la firmware linaandikwaje kwenye ukurasa wa kifaa?`,
        `I have the model, ${model}. What firmware version is shown on the device page?`)
      : say(`Nimepata ${model} na firmware ${firmware}. Baada ya kuunganisha portal, jaribu simu moja kwenye SSID ya wageni uone kama ukurasa wa kuingia unatokea. Ukiishia kwenye kosa, nitumie maandishi yake au picha ya skrini.`,
        `I have ${model} with firmware ${firmware}. After linking the portal, test with one phone on the guest SSID and check whether the sign-in page opens. If you hit an error, send me its text or a screenshot.`);
  if (model && firmware) delete memory.setup;
  return [title, say(sw, en), platformStep, next].filter(Boolean).join('\n\n');
}

// Unknown APs need a compatibility check before a product search or setup advice.
export type ApFit = { model?: string; system?: System; confirm?: string };
export function unverifiedApFit(text: string, prior: ApFit | undefined, fallback: System | undefined, say: Say) {
  if (pricing.test(text) || familyOf(text) || emailOf(text) ||
      /\b(?:stock|nunua|buy|offline|reset|picha|photo|password|pin|otp|serial|voucher code)\b/i.test(text)) return;
  const explicit = systemFrom(text) || undefined;
  const platformOnly = explicit && text.trim().split(/\s+/).length <= 3;
  const ap = /\b(?:access\s*point|ap)\b/i.test(text);
  const ask = asksCompatibility.test(text) || /\b(?:[iu]naweza kufanya kazi|(?:ku|ina|una)(?:sapot|support)i?|supports?)\b/i.test(text);
  const code = /\b([a-z]{2,8})[ -]?(\d{2,5}[a-z]?)\b/i.exec(text);
  const supplied = code && !/^(?:tzs|tsh|usd|mita|meter|wifi|mb|gb|sms)$/i.test(code[1]) ? (code[1]+code[2]).toUpperCase() : undefined;
  const modelOnly = supplied && text.trim().split(/\s+/).length <= 4;
  const firmware = firmwareOf(text);
  const fresh = ask && (ap || supplied && explicit) && (explicit || /\b(?:mfumo|billing|portal|hotspot|vocha|vouchers?|system)\b/i.test(text));
  if (!fresh && !(prior && (platformOnly || modelOnly || firmware && text.trim().split(/\s+/).length <= 4))) return;
  const related = !fresh || !supplied || supplied.replace(/\D/g,'') === prior?.model?.replace(/\D/g,'');
  const model = supplied || (related ? prior?.model : undefined);
  const system = explicit || (related ? prior?.system : undefined) || fallback;
  const pending: ApFit = {model,system};
  const platform = system && systemLabel(system);
  if (supplied && prior?.model && related && supplied !== prior.model && !prior.confirm) {
    pending.confirm = prior.model;
    return {pending,body:say(
      `Ulitaja *${prior.model}* na sasa *${supplied}*. Ili tukague kama inaweza kufanya kazi na ${platform || 'mfumo'}, kwenye lebo imeandikwa ipi?`,
      `You mentioned *${prior.model}* and now *${supplied}*. Which one is printed on the label so we can check compatibility with ${platform || 'the system'}?`)};
  }
  if (prior?.confirm && !supplied && !fresh) return {pending: {...prior,system},body:say(
    `Tafadhali thibitisha modeli kwenye lebo kwanza. Ni *${prior.confirm}* au *${prior.model}*?`,
    `Please confirm the label first. Is it *${prior.confirm}* or *${prior.model}*?`)};
  if (!model) return {pending,body:say('Ni modeli gani kamili iliyoandikwa kwenye lebo ya access point yako?', 'What exact model is printed on your access point label?')};
  if (!platform) return {pending,body:say(`Kwa *${model}*, unataka tukague kama inafanya kazi na WoteFy au LubFy?`,`Should we check *${model}* for WoteFy or LubFy?`)};
  if (firmware) return {pending,firmware,body:say(
    `Nimepeleka *${model}* yenye firmware ${firmware} kwa timu ihakiki kama inaweza kutumia portal ya ${platform}.`,
    `I’ve asked support to check *${model}* with firmware ${firmware} for ${platform} portal compatibility.`)};
  return {pending,body:say(
    `Bado sijathibitisha kama *${model}* inaweza kutumia portal ya ${platform} moja kwa moja. Kwenye ukurasa wa taarifa za kifaa, *Firmware Version* inaonyesha toleo gani?`,
    `I haven’t confirmed direct ${platform} portal support for *${model}*. What firmware version appears on the device information page?`)};
}
