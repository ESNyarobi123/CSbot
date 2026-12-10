import type { UnderstoodImage } from './brain.js';
import { messageLanguage, symptomOf, systemFrom } from './customer-text.js';
import { dashboardHelp, dashboardTopic } from './dashboard-help.js';
import { firstSupportStep } from './support.js';

export type GroupPlatform = 'wotefy' | 'lubfy';

const publicTopics = new Set([
  'qr', 'portal_qr', 'join_wifi_qr', 'voucher_creation', 'voucher_availability',
  'portal_packages', 'package_change', 'package_speed', 'speed_change',
]);

export function publicGroupText(text: string) {
  return !/\b(?:otp|pin|password|nenosiri|secret|token|wallet|salio|withdraw\w*|muamala|invoice|nimelipa|nimeshalipa)\b/i.test(text) &&
    !/[\w.+-]+@[\w.-]+\.\w{2,}/.test(text) && !/(?:\+?\d[ ().-]*){8,}/.test(text);
}

export function groupHelp(body: string, platform: GroupPlatform, addressedBot: boolean) {
  const text = body.replace(/(^|\s)@\d+\b/g, '$1').trim();
  const question = /\?|\b(?:jinsi|namna|nifanyeje|nawezaje|wapi|kwanini|kwa nini|mbona|how|where|why|naomba msaada|need help)\b/i.test(text);
  const problemReport = /\b(?:haifunguki|haiji|haionekani|haiconnect|haifanyi kazi|not working|doesn.t open)\b/i.test(text);
  if (!question && !addressedBot && !problemReport) return;
  if (!publicGroupText(text)) return;
  const statedSystem = systemFrom(text);
  if (statedSystem && statedSystem !== platform) return;
  const say = (sw: string, en: string) => messageLanguage(text) === 'en' ? en : sw;
  const topic = dashboardTopic(text);
  if (topic && publicTopics.has(topic)) return dashboardHelp(topic, platform, say, text);
  const symptom = symptomOf(text);
  if (symptom === 'redirect' || symptom === 'device_pending' || symptom === 'wifi_join' ||
      symptom === 'intermittent_connection' || symptom === 'wifi_no_internet') {
    return firstSupportStep({ system: platform, problem: text }, say);
  }
}


export function groupImageHelp(image: UnderstoodImage, caption: string, platform: GroupPlatform) {
  if (image.confidence < 0.75 || (image.screenSystem && image.screenSystem !== platform)) return;
  const issue = image.screenProblem === 'device_pending' ? 'Mbona kifaa kiko pending?' :
    image.screenProblem === 'portal_error' ? 'Portal haifunguki, nifanyeje?' : undefined;
  if (!issue) return;
  const say = (sw: string, en: string) => messageLanguage(caption) === 'en' ? en : sw;
  return firstSupportStep({ system: platform, problem: issue }, say);
}
