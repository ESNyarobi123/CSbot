import { symptomOf, systemFrom, systemLabel } from './customer-text.js';
import { fleetSnapshotFromText, readPhotoText, referencesImageContext, supportScreenFromText, type IncomingPhoto } from './product-photo.js';
import type { Outcome } from './assistant.js';
import type { Conversation } from './store.js';

type Say = (sw: string, en: string) => string;
type Memory = Conversation['memory'];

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
