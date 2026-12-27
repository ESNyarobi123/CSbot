import { guestPaymentCheck } from './dashboard-help.js';
import { symptomOf, systemFrom, systemLabel } from './customer-text.js';
import { fleetSnapshotFromText, readPhotoText, referencesImageContext, supportScreenFromText, type IncomingPhoto } from './product-photo.js';
import type { Outcome } from './assistant.js';
import type { Conversation } from './store.js';

type Say = (sw: string, en: string) => string;
type Memory = Conversation['memory'];

export function extraAccountTurn(text: string, memory: Memory, say: Say) {
  const line = text.trim().replace(/\s+/g,' ');
  const pending = memory.extraAccountPending;
  delete memory.extraAccountPending;
  const system = systemFrom(line);
  if (system && system !== 'wotefy') return;
  if (pending) {
    if (/^(?:(?:a|an|the|my|ni|nataka) )?(?:new(?: separate)? (?:account|login)|separate (?:account|login)|first(?: one)?|akaunti mpya|ya kwanza|1)[.! ]*$/i.test(line)) {
      memory.wotefySignupPending = true;
      return wotefySignupReply('start', say);
    }
    if (/^(?:(?:a|the|another|new|second|ni) )?(?:site|location|site mpya|eneo jipya|second one|ya pili|2)[.! ]*$/i.test(line)) {
      return say('Kwa eneo jipya, angalia kwanza kikomo cha site kwenye mpango wako wa WoteFy. Una site ngapi sasa na unatumia mpango gani?',
        'For another location, check the site limit on your WoteFy plan first. Which plan do you use and how many sites do you have now?');
    }
  }
  if ((system || memory.systemInUse || memory.support?.system || memory.system) !== 'wotefy' ||
      !/\b(?:add (?:another|a second|an extra) account|(?:ku)?ongeza akaunti (?:nyingine|ya pili))\b[?.! ]*$/i.test(line) ||
      /\b(?:failed|error|cannot|can.t|nashindwa|guest|customer|bank|payment|mteja|voucher)\b/i.test(line)) return;
  memory.extraAccountPending = true;
  delete memory.wotefySignupPending;
  return say('Unataka kufungua akaunti tofauti ya WoteFy yenye taarifa zake za kuingia, au kuongeza site nyingine kwenye akaunti uliyonayo?',
    'Do you want a separate WoteFy login, or another site under your current account?');
}

export function wotefySignupTurn(text: string, pending = false) {
  const line = text.trim().replace(/\s+/g, ' ');
  if (systemFrom(line) === 'lubfy' || /\b(?:guest|subscriber|customer account|account for (?:a |the |my )?customer|akaunti ya mteja|voucher|vocha|invoice|bei|price|reset password|forgot password)\b/i.test(line)) return;
  const namesWoteFy = systemFrom(line) === 'wotefy' || /\bwoty\b/i.test(line);
  const account = /\b(?:account|akaunti|dashboard)\b/i.test(line);
  if (!account && /\b(?:devices?|router|site|access point|kifaa|vifaa|eap)\b/i.test(line)) return;
  const signup = /\b(?:sign[ -]?up|register|registration|usajili|kujisajili|nisajili|(?:create|make|open|fungua|kufungua|kuunda)\b.{0,35}\b(?:account|akaunti|dashboard)|(?:don.t|do not) have (?:an?y? )?.{0,24}\baccount\b|sina akaunti)\b/i.test(line);
  const rejected = /\b(?:reject\w*|failed|blocked|error|haikubali|inakataa|inagoma|imeshindwa)\b/i.test(line);
  if ((namesWoteFy && signup || pending && /\bgoogle\b/i.test(line)) && rejected) return 'blocked';
  if (namesWoteFy && signup) return 'start';
  if (pending && /^(?:wote[ -]?fy|ss[ -]?domada)[.! ]*$/i.test(line)) return 'start';
  if (pending && /^(?:signed(?: up| in)?|i (?:have )?signed(?: up| in)|nime(?:sha)?jisajili|nimeingia)[.! ]*$/i.test(line)) return 'check';
}

export function wotefySignupReply(step: NonNullable<ReturnType<typeof wotefySignupTurn>>, say: Say) {
  const register = 'https://ssdomada.site/register';
  if (step === 'blocked') return say(
    `Fungua ${register} kisha jaribu *Continue with email* ikiwa Google imekataa. Ukikwama tena, niandikie ujumbe kamili wa hitilafu unaoonekana. Ficha nenosiri na OTP.`,
    `Open ${register} and try *Continue with email* if Google sign-up is being rejected. If you’re still blocked, tell me the exact error shown. Keep passwords and verification codes private.`);
  if (step === 'check') return say(
    'Baada ya hapo umefika kwenye dashboard ya WoteFy, unaona fomu ya taarifa za biashara, au bado kuna ujumbe wa hitilafu?',
    'What do you see now: the WoteFy dashboard, the business details form, or an error message?');
  return say(
    `Ili kufungua akaunti yako ya WoteFy, nenda ${register}. Chagua Google au *Continue with email*. Ukitumia email, thibitisha kwa code utakayopokea, kisha kamilisha taarifa za biashara ili ufike kwenye dashboard.`,
    `To create your WoteFy account, go to ${register}. Choose Google or *Continue with email*. If you choose email, verify it with the code you receive, then complete the business details to reach your dashboard.`);
}

const namesApp = /\b(?:app|application|programu)\b/i;
const appCorrection = /\b(?:kwenye (?:app|programu)|(?:in|on) the app)\b.*\b(?:si(?:o|yo) kifaa|not (?:a |the )?device)\b/i;
const appProblem = /(?:tatizo|shida|hitilafu|inagoma|haifunguki|problem|issue|error|crash\w*|won.t (?:open|load)|keeps showing|ujumbe)/i;
const differentTopic = /\b(?:kutoa (?:pesa|fedha)|withdraw(?:al)?|wallet|salio|malipo|payment|voucher|vocha|invoice|bei|price|catalog|nunua|buy)\b/i;
const appPrompt = /\b(?:ujumbe|message|reminder|remind me later|nikumbushe baadaye|popup|pop-up)\b/i;

export function appSupportRequest(text: string) {
  return appCorrection.test(text) || namesApp.test(text) && appProblem.test(text) &&
    !differentTopic.test(text) && !symptomOf(text) && !/\b(?:router|access point|omada controller|kifaa|device)\b/i.test(text);
}

function setupReminderVisible(text: string | undefined) {
  if (!text) return false;
  return /\b(?:add (?:an? )?access point|ongeza access point)\b/i.test(text) &&
    /\b(?:remind me later|nikumbushe baadaye)\b/i.test(text) &&
    /\b(?:step\s*\d+\s*of\s*\d+|hatua\s*\d+\s*ya\s*\d+|register at least one omada ap|add device|ongeza kifaa)\b/i.test(text);
}

function reminderGuidance(say: Say, returns: boolean) {
  if (returns) return say(
    'Ukigusa *Remind me later*, kidirisha kinafungwa kwa sasa. Kinaweza kurudi ukifungua sehemu nyingine ikiwa hatua ya *Add access point* bado haijakamilika. Kama tayari umesajili AP, fungua *Devices* na uchague site husika. Je, AP yako inaonekana kwenye orodha?',
    'Tapping *Remind me later* closes the prompt for now. It can return on another screen while *Add access point* is still incomplete. If you already registered an AP, open *Devices* and select the relevant site. Is your AP listed there?');
  return say(
    'Picha inaonyesha ukumbusho wa usanidi wa WoteFy kwenye hatua ya *Add access point*. Gusa *Remind me later* ili uendelee kwenye app kwa sasa. Ukiwa tayari kusajili AP, tumia *Add device*. Je, tayari una AP iliyosajiliwa kwenye site hiyo?',
    'The screenshot shows WoteFy’s setup reminder at *Add access point*. Tap *Remind me later* to continue in the app for now. Use *Add device* when you’re ready to register an AP. Have you already registered one for that site?');
}

export async function appSupportTurn(text: string, memory: Memory, photo: IncomingPhoto | undefined, say: Say, previousReply?: string): Promise<Outcome | undefined> {
  const requested = appSupportRequest(text);
  const prior = memory.support;
  const explicitSystem = systemFrom(text);
  const sameApp = prior?.appScope && (!explicitSystem || !prior.system || explicitSystem === prior.system);
  const referencesPrompt = appPrompt.test(text) || referencesImageContext(text);
  const repeat = /\b(?:kila|tena|mara kwa mara|mala kwa mala|hurudi|every|reappear\w*|keeps|again)\b/i.test(text);
  const appPhoto = sameApp && photo && !text.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim();
  if (!photo && sameApp && prior.appScope === 'device_setup_reminder' && previousReply?.includes('*Add access point*')) {
    const answer = text.trim();
    if (/^(?:ndiyo|ndio|yes|tayari nimesajili|nimeshasajili|nimeongeza tayari|it.s already registered)[.! ]*$/i.test(answer)) {
      return { body: say('Fungua *Devices*, chagua site unayotumia, kisha angalia kama AP inaonekana kwenye orodha. Je, inaonekana kwenye site hiyo?',
        'Open *Devices*, select the site you’re using, and check whether the AP is listed there. Does it appear on that site?'), memory };
    }
    if (/^(?:hapana|bado|bado sijasajili|no|not yet)[.! ]*$/i.test(answer)) return { body: say(
      'Ukiwa tayari kusajili AP, gusa *Add device* kwenye ukumbusho na uchague site yake. Kama huna AP tayari, unaweza kuendelea kwa kugusa *Remind me later*.',
      'When you’re ready to register an AP, tap *Add device* on the reminder and select its site. If you don’t have an AP yet, you can continue by tapping *Remind me later*.'), memory };
  }
  if (!requested && (!sameApp || differentTopic.test(text) || symptomOf(text) || !referencesPrompt && !appPhoto)) return;
  const system = explicitSystem || (sameApp && prior.system) || memory.systemInUse || memory.system || prior?.system;
  const problem = sameApp ? prior.problem : text.replace(/\[WhatsApp (?:image|album)\]/gi, '').trim().slice(0, 400);
  if (photo) {
    const images = 'count' in photo ? photo.images?.slice(0, 3) ?? [] : [photo];
    let otherScreen = false;
    for (const image of images) {
      const visible = await readPhotoText(image.base64);
      if (!setupReminderVisible(visible)) {
        otherScreen ||= Boolean(fleetSnapshotFromText(visible) || supportScreenFromText(visible));
        continue;
      }
      return { body: reminderGuidance(say, repeat), memory: { ...memory, support: {
        system: 'wotefy', problem: problem || say('Ukumbusho wa usanidi kwenye app', 'Setup reminder in the app'),
        waitingFor: 'problem', appScope: 'device_setup_reminder', evidenceMediaId: image.mediaId,
      } } };
    }
    if (otherScreen) return;
  }
  if (sameApp && prior.appScope === 'device_setup_reminder' && !photo) {
    return { body: reminderGuidance(say, repeat), memory };
  }
  const label = system ? systemLabel(system) : '';
  return {
    body: appCorrection.test(text) ? say(
      'Nimeelewa, unazungumzia app. Ni ukurasa gani unafungua na unaona ujumbe gani hapo?',
      'Got it, you mean the app. Which screen are you opening, and what message do you see there?')
      : say(`Ni sehemu gani ya app${label ? ' ya ' + label : ''} inayokusumbua? Niambie kinachotokea unapoifungua. Ukituma picha, ficha nenosiri na OTP.`,
        `Which part of ${label ? 'the ' + label + ' app' : 'the app'} is giving you trouble? Tell me what happens when you open it. If you share a screenshot, hide passwords and one-time codes.`),
    memory: { ...memory, support: { ...(sameApp ? prior : undefined), system: system || undefined, problem,
      waitingFor: 'problem', appScope: 'app' } },
  };
}

export function asksWhichDevicesOnline(text: string) {
  return /\b(?:vifaa|access points?|devices|routers|aps)\b/i.test(text) &&
    /\b(?:online|mtandaoni)\b/i.test(text) &&
    /\b(?:kujua|kufaham\w*|naonaje|naziona|ninaonaje|naangalia|wapi|vifaa gani|which (?:devices|access points|routers|aps)|how (?:can|do) (?:i|we)|where|how to)\b/i.test(text) &&
    !differentTopic.test(text) && !symptomOf(text);
}

/** A client list is a connection observation, not proof of access or payment. */
export function clientListExplanation(text: string, memory: Memory, previous: string, say: Say) {
  const named = /\bconnected clients?\b/i.test(text);
  const unexplained = /\b(?:wapo|wako|wanaonekana|inaonyesha|showing|appear|shows?)\b.{0,32}\bonline\b/i.test(text) &&
    /\b(?:sikuwaunga|sijawaunga|sijawaunganisha|sijawaruhusu|siwajui|unknown|didn.t (?:connect|add|authorize) them)\b/i.test(text);
  const waiting = memory.dashboardQuestion === 'connected_clients_platform';
  const explained = /^\*Connected clients\*/i.test(previous);
  const acknowledged = (waiting || explained) && /^(?:ndio|ndiyo|sawa|yes|ok(?:ay)?)(?: mkuu)?[.! ]*$/i.test(text.trim());
  if (!named && !unexplained && !acknowledged) return;
  if (/\b(?:block\w*|nikiblock|zuia|disconnect|offline|password|failed|error|router offline|bei|price|limit|speed|mbps)\b/i.test(text) ||
      symptomOf(text) === 'unexpected_guest_access') return;
  const platform = systemFrom(text) || memory.systemInUse || memory.system ||
    (memory.handoffPending && memory.lastSupport?.system);
  memory.dashboardQuestion = platform ? undefined : 'connected_clients_platform';
  delete memory.deviceIdentification;
  if (acknowledged && platform) return say(
    'Sawa. Ukihitaji kutambua kifaa fulani, linganisha anwani yake ya MAC na iliyo kwenye orodha.',
    'Okay. To identify a particular device, compare its MAC address with the entry in the list.');
  if (acknowledged) return say(
    'Ili nikuelekeze kwenye orodha sahihi, jina gani linaonekana juu ya ukurasa wako, WoteFy au LubFy?',
    'Which name appears at the top of the page, WoteFy or LubFy? That tells me which list to show you.');
  if (unexplained) return say(
    'Simu inaweza kujiunga na Wi-Fi na kuonekana online hata kabla ya kulipia. Hilo pekee halithibitishi kuwa ina intaneti. Unaona vifaa hivyo kwenye orodha tu au umehakikisha vinafungua tovuti bila kulipa?',
    'A phone can join Wi-Fi and appear online before payment. That alone does not prove internet access. Are the devices just listed, or have you confirmed they can browse without paying?');
  if (explained || /orodha sahihi|which list to show you/i.test(previous) || /\b(?:wawili|viwili|two|2)\b/i.test(text) && /linganisha anwani|compare its MAC/i.test(previous)) return say(
    'Mfano, simu na laptop ya mtu mmoja zinaweza kuonekana kama vifaa viwili. Hivyo “2 connected clients” haimaanishi watu wawili wamelipa. Unataka kutambua vifaa hivyo au kuhakiki malipo?',
    'One person’s phone and laptop can appear as two devices. “2 connected clients” does not mean two paying customers. Do you want to identify the devices or check payments?');
  if (/simu na laptop|phone and laptop/i.test(previous)) return platform ? guestPaymentCheck(platform,say) : say(
    'Chagua kifaa kimoja na linganisha anwani yake ya MAC na rekodi ya vocha au malipo. Unatumia WoteFy au LubFy?',
    'Select one device and compare its MAC address with its voucher or payment record. Are you using WoteFy or LubFy?');
  const explanation = say('*Connected clients* ni vifaa vilivyounganishwa na Wi-Fi. Idadi hiyo pekee haithibitishi malipo.',
    '*Connected clients* lists devices connected to Wi-Fi. The count alone does not prove payment.');
  return explanation + ' ' + (platform ? guestPaymentCheck(platform,say) : say('Unatumia WoteFy au LubFy?', 'Are you using WoteFy or LubFy?'));
}
