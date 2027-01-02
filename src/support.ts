import { addressAcquisitionFailed, emailOf, emailPattern, platformSelection, smallTalkOnly, supportQuestion, symptomOf, systemFrom, systemLabel, wifiConnectedWithoutInternet, withoutSystemNames } from './customer-text.js';
import type { Conversation } from './store.js';

type Intake = NonNullable<Conversation['memory']['support']>;
type Say = (sw: string, en: string) => string;

const vagueReport = /^(?:(?:kaka|mkuu|boss|bro|dada|tafadhali)\s+)*(?:(?:nina|niko na|kuna|napata|ninapata|nimepata|naomba|i have|there is|i need)\s+)?(?:shida|tatizo|matatizo|changamoto|problem|an? issue|support|msaada)(?:\s+(?:gan[i]?|ipi|zipi))?(?:\s+(?:ya|la|kwenye|na|katika|with|on|in)\s+(?:(?:the|my|our)\s+)?(?:mfumo|akaunti|system|account)(?:\s+(?:wangu|wetu|wenu|huu|yangu|hii))?)?(?:\s+(?:kaka|mkuu|boss|bro|dada|tafadhali))*$/i;
const multipleDevices = /^(?:(?:nina|niko na|na|natumia|I have|I use)\s*)?(?:vifaa|devices)\s+(?:viwili|vitatu|vingi|mbili|tatu|\d+)(?:\s+(?:tu|mkuu|kaka))?$|^(?:I have\s+)?(?:two|three|several|multiple|\d+) devices$/i;
const sameAccountEmail = /^(?:email|imeli|barua pepe)(?:\s+(?:yangu|yang))?\s+(?:(?:ni|ndo|ndio|ndiyo)\s+)?(?:ile ile|ileile|hiyo hiyo)\b|\b(?:same email|usual email)\b|^(?:(?:ni|ndo|ndio|ndiyo)\s+)?(?:ile ile|ileile|hiyo hiyo)(?:\s+(?:mkuu|kaka))?$/i;
const noSystemName = /\b(?:sijui (?:ni )?(?:mfumo|upi|gani)|sikumbuki (?:mfumo|jina)|not sure which|don.t know (?:which|the system))\b/i;

export function supportIntroductionOnly(text: string) {
  const intro = /^(?:(?:hi|hello|hey|habari|mambo)(?:\s+[\p{L}\p{N}_-]{2,24}(?=[,.!]))?[,.! ]+)?(?:(?:(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy)\s+)?support[,.! ]+)?(?:i\s+(?:need|would like)\s+(?:help|assistance)(?:\s+with)?|(?:na(?:h?itaj[i]?|omba))\s+msa+da(?:\s+kuhusu\s+(?:wote[ -]?fy|ss[ -]?domada|lub[ -]?fy))?)\b/iu.exec(text.trim());
  if (!intro) return false;
  const rest = text.trim().slice(intro[0].length).replace(/^[\s:,.!?–—-]+/, '');
  // A dangling subject or first-person verb does not describe what went wrong.
  const unfinished = /^(?:n+ina|n+a|mimi|i|i am|i have|boss|mkuu|kaka|dada)[. ,…-]*$/i.test(rest);
  return !rest || unfinished || smallTalkOnly(rest) || supportSystemAnswer(rest);
}

function acceptsCaseDetails(memory: Conversation['memory']) {
  const status = memory.supportUpdate?.status;
  return memory.handoffPending && memory.lastSupport?.problem && !memory.support && !memory.documentSummary &&
    (!status || ['details', 'progress', 'reopened'].includes(status));
}

export function pendingCaseName(text: string, memory: Conversation['memory']) {
  if (!acceptsCaseDetails(memory)) return;
  const match = /^(?:(?:my|our) )?(br[ae]nd name|business name|site name|jina la (?:biashara|kampuni|site))(?: yangu| yetu)?(?:\s*[:=]\s*|\s+(?:(?:ni|is)\s+)?)([\p{L}\d][\p{L}\d &.'’()_-]{1,79})$/iu.exec(text.trim());
  if (!match) return;
  const value = match[2].replace(/\s+/g, ' ').replace(/\.$/, '').trim();
  if (!/\p{L}/u.test(value) || /\d{5}|\b(?:pin|otp|password|nenosiri|secret|token|api key|gani|nini|how|change|badili|sijui|naomba|nataka|ni|is)\b/i.test(value)) return;
  const field = /site/i.test(match[1]) ? 'siteName' : 'brandName';
  const changed = memory.lastSupport?.[field]?.toLowerCase() !== value.toLowerCase();
  return { details: { ...memory.lastSupport, [field]: value }, changed, field };
}

// A bare platform can complete a pending case, but must not rewrite a known platform.
export function pendingCasePlatform(text: string, memory: Conversation['memory']) {
  if (!acceptsCaseDetails(memory) || !platformSelection(text)) return;
  const system = systemFrom(text);
  if (system && (!memory.lastSupport?.system || memory.lastSupport.system === system)) return system;
}

export const supportSystemAnswer = platformSelection;

export function requestsOmadaRecovery(text: string) {
  if (!/\b(?:eap(?:[ -]?\d+)?|omada)\b/i.test(text) ||
      !/\b(?:reset|re[ -]?adopt|adopt tena|kurudisha kifaa kwenye controller|readopt)\b/i.test(text)) return false;
  if (/\b(?:jinsi ya|namna ya|how (?:do|can|should) i|nifanyeje|nawezaje)\b/i.test(text)) return false;
  return /\b(?:tafadhali|naomba|please|can (?:you|your team)|could (?:you|your team))\s+(?:(?:timu|team|fundi)\s+)?(?:i[ -]?)?(?:re[ -]?adopt|adopt|mu[ -]?adopt|rudisha|re[ -]?enroll)\b/i.test(text);
}

/** Start with what went wrong. An email helps account-specific checks and remains optional. */
export function supportIntake(text: string, support: Intake, say: Say): { support: Intake; reply?: string; ready: boolean } {
  const next = { ...support };
  const email = emailOf(text);
  if (email) next.email = email;
  const detectedSystem = systemFrom(text);
  if (detectedSystem) next.system = detectedSystem;
  const rest = withoutSystemNames(text.replace(emailPattern, ' '), true)
    .replace(/[\s.,!?;:]+/g, ' ').trim();
  const repeatsEmail = sameAccountEmail.test(text.trim());
  if (repeatsEmail) next.sameEmail = true;
  const vague = (input: string) => vagueReport.test(input.trim()
    .replace(/\s+(?:kwenye|katika|kwa|with|on|in|wa|ya)(?=(?:\s+(?:mkuu|kaka|boss|bro|dada|tafadhali))*$)/i, ''));
  if (next.problem && (vague(next.problem) || /^(?:[mn]ipo|niko)\s+\S+/i.test(next.problem))) delete next.problem;
  const contextOnly = supportSystemAnswer(text) || !rest || vague(rest) || smallTalkOnly(rest) || repeatsEmail || (rest.length < 40 && noSystemName.test(rest) && !symptomOf(rest)) ||
    /^(?:ndio|ndiyo|sawa|ok|okay|yes|no|hapana|ndo|[mn]ipo .+|niko .+|(?:email|imeli|barua pepe)(?:\s+ya(?:ngu|ko|\s+akaunti))?)$/i.test(rest);
  if (multipleDevices.test(rest)) {
    next.waitingFor = 'device';
    return { support: next, ready: false, reply: say(
      'Kipi kati ya hivyo kina tatizo? Unaweza kukitaja kwa mahali kilipo, kama “kile cha nje”.',
      'Which one is affected? You can describe where it’s installed, for example “the one outside”.') };
  }
  if (!contextOnly && (symptomOf(rest) || supportQuestion(rest) ||
    (['problem', 'device', 'email'].includes(next.waitingFor ?? '') && rest.split(/\s+/).length >= 2 &&
      !/^(?:sijui|sifahamu|sikumbuki|samahani|i don.t know|not sure)(?:\s+(?:modeli?|model|sku|jina|email))?$/i.test(rest)))) {
    if (!next.problem || next.waitingFor === 'problem' || next.waitingFor === 'device' || next.waitingFor === 'email' || next.waitingFor === 'system') {
      next.problem = [next.problem, rest].filter((item, index, all) => item && all.indexOf(item) === index).join(' · ').slice(0, 500);
    }
  }
  if (!next.problem) {
    next.waitingFor = 'problem';
    const question = next.system
      ? say('Pole kwa usumbufu kwenye ' + systemLabel(next.system) + '. Ni nini hasa kinachotokea unapoitumia?',
        'That sounds frustrating. What happens when you try to use ' + systemLabel(next.system) + '?')
      : say('Pole kwa usumbufu. Kuhusu tatizo hilo, ni hatua ipi inakwama au ujumbe gani unaonekana?',
        'That sounds frustrating. Tell me which step gets stuck or what message you see.');
    return { support: next, ready: false, reply: repeatsEmail
      ? say('Nimeelewa unamaanisha email ya awali. ', 'I understand you mean the previous email. ') + question : question };
  }
  const unknownSystem = noSystemName.test(rest) || (next.waitingFor === 'system' && /^(?:sijui|sikumbuki|not sure|i don.t know)$/i.test(rest));
  if (!next.system && !unknownSystem) {
    next.waitingFor = 'system';
    if (voucherPaymentPrompt(next.problem)) {
      const followUp = support.waitingFor === 'system';
      return { support: next, ready: false, reply: followUp ? say(
        'Kwa mfano, kama vocha ya saa moja ilianza saa 10:00 lakini portal ikaomba malipo tena saa 10:05, angalia kama vocha bado inaonyesha *Active* au *Expired*. Inaonyesha hali gani? Usitume namba ya vocha.',
        'For example, if a one-hour voucher started at 10:00 and payment was requested again at 10:05, check whether the voucher shows *Active* or *Expired*. Which status do you see? Keep the code private.')
        : say('Kwanza hakiki muda wa kuanza na kuisha kwa vocha kabla ya kumwomba mteja alipe tena. Kurudi kwa ukurasa wa malipo pekee hakuthibitishi kuwa muda umeisha. Unatumia WoteFy au LubFy?',
          'Check the voucher start and expiry times before asking the customer to pay again. Seeing the payment page alone does not prove the voucher expired. Are you using WoteFy or LubFy?') };
    }
    if (symptomOf(next.problem) === 'redirect') return { support: next, ready: false, reply: say(
      'Nimeelewa. Ukurasa wa kuingia kwenye Wi‑Fi unachelewa au haufunguki. Hii inatokea kwenye WoteFy au LubFy?',
      'I understand. The Wi-Fi sign-in page is slow or fails to open. Does this happen on WoteFy or LubFy?') };
    return { support: next, ready: false, reply: say(
      'Nimepata maelezo ya tatizo. Linatokea kwenye WoteFy au LubFy?',
      'I have the issue details. Does this happen on WoteFy or LubFy?') };
  }
  delete next.waitingFor;
  delete next.attempts;
  return { support: next, ready: true };
}

/** Compact subject for the stored conversation context. */
export function supportSummary(support: NonNullable<Conversation['memory']['support']>) {
  return [
    support.problem && `Tatizo: ${support.problem}`,
    support.system && `Mfumo: ${systemLabel(support.system)}`,
    support.email && `Email: ${support.email}`,
  ].filter(Boolean).join(' · ');
}

type SupportDetails = NonNullable<Conversation['memory']['lastSupport']>;
export type SupportAlertStatus = 'handoff' | 'hardware_safety' | 'guidance' | 'reopened' | 'awaiting_help' | 'payment_dispute' | 'payment_review';

export const handoffPrompt = {
  sw: 'Habari, ulipata msaada kwa swali lako? Kama bado unahitaji msaada, tuambie hapa.',
  en: 'Hi, did you receive help with your question? If you still need assistance, let us know here.',
};

export function handoffPromptResponse(text: string, previousReply: string) {
  if (previousReply !== handoffPrompt.sw && previousReply !== handoffPrompt.en) return;
  const reply = text.trim().replace(/\b(?:cj|cja|sja|sija)(pata|saidiwa|jibiwa)\b/gi,'sija$1')
    .replace(/\bmsa+da\b/gi,'msaada').replace(/[\p{S}\uFE0F\u200D.! ]+$/u, '')
    .replace(/[,.! ]+(?:mkuu|kaka|boss|ndugu|asante(?: sana)?|thanks|thank you)[.! ]*$/i, '');
  // The check-in explicitly invites requests for further assistance. Match only
  // a complete answer so a new question still reaches normal routing.
  if (/^(?:(?:no|yes)[, ]+)?(?:(?:i|we) )?(?:still )?need (?:more )?(?:help|assistance|support)(?:[, ]+please)?$/i.test(reply) ||
      /^(?:(?:hapana|ndiyo|ndio)[, ]+)?(?:bado )?(?:nahitaji|naitaji|ninahitaji|naomba|tunahitaji|tunaomba) msaada(?: bado| zaidi| tafadhali)?$/i.test(reply)) return 'waiting';
  if (/^(?:hapana(?:[, ]+bado)?|bado|no(?:[, ]+not yet)?|not yet)$/i.test(reply) ||
      /^(?:hapana[, ]+)?(?:bado\s+)?(?:sijapata(?: msaada)?|sijasaidiwa|sijajibiwa|nasubiri(?:a)?)(?:\s+bado)?$/i.test(reply) ||
      /^(?:no[, ]+)?(?:(?:i(?:['’]m| am) )?still waiting(?: for (?:help|a reply))?|i haven['’]t (?:received help|heard back)(?: yet)?)$/i.test(reply)) return 'waiting';
  if (/^(?:(?:ndio|ndiyo|yes)[, ]+)?(?:nimepata msaada|nimesaidika|i got help)$/i.test(reply) ||
      /^(?:ndio|ndiyo|yes)$/i.test(reply)) return 'received';
}

function singleLine(value?: string | null) {
  return value?.replace(/\s+/g, ' ').trim();
}

function reportedProblem(value: string, say: Say) {
  if (/^(?:hivi\s+)?(?:mbona\s+)?vifaa(?:\s+vya[bn]gu)?\s+vina\s*waka na kuzima(?:[\s,.]+(?:shida|tatizo) ni mfumo(?: au)?)?[.!? ]*$/i.test(value)) {
    return say('Vifaa vinawaka na kuzima.', 'The devices keep turning on and off.');
  }
  return value;
}

export function supportDetails(support: SupportDetails, say: Say, includeMissingEmail = true) {
  const problem = singleLine(support.problem);
  const email = support.email || (support.sameEmail
    ? say('Email iliyotajwa awali', 'Previous email referenced')
    : say('Haijatolewa', 'Not provided'));
  const checkResult = singleLine(support.checkResult);
  return [
    `*${say('Mfumo', 'System')}* ${support.system ? systemLabel(support.system) : say('Bado haujabainishwa', 'To be confirmed')}`,
    `*${say('Changamoto', 'Reported issue')}* ${problem ? reportedProblem(problem, say) : say('Maelezo bado yanahitajika', 'More details needed')}`,
    (includeMissingEmail || support.email || support.sameEmail) && `*${say('Email ya akaunti', 'Account email')}* ${email}`,
    support.brandName && `*${say('Jina la biashara', 'Business name')}* ${singleLine(support.brandName)}`,
    support.siteName && `*${say('Jina la site', 'Site name')}* ${singleLine(support.siteName)}`,
    checkResult && `*${say('Matokeo ya ukaguzi', 'Check result')}* ${checkResult}`,
    support.verifiedCheck && `*${say('Hali iliyothibitishwa na mfumo', 'Status confirmed by the platform')}* ${support.verifiedCheck.summary}`,
  ].filter(Boolean).join('\n');
}

export function supportReceipt(support: SupportDetails, say: Say, requestEvidence = false) {
  const next = support.email
    ? say('Timu ya support itakagua taarifa hizi na kukujibu hapa kwenye WhatsApp.',
      'Our support team will review these details and reply here on WhatsApp.')
    : say('Timu ya support itaangalia maelezo uliyotoa na kuendelea kukusaidia hapa kwenye WhatsApp.',
      'Our support team will review what you shared and continue helping you here on WhatsApp.');
  return [
    `*${say('Ombi lako la msaada limepokelewa', 'Your support request has been received')}*`,
    supportDetails(support, say, false),
    `*${say('Hatua inayofuata', 'What happens next')}*\n${next}`,
    !support.email && !support.sameEmail && needsAccountCheck(support.problem ?? '') && say(
      'Ukiweza, tuma email unayotumia kuingia ili timu ipate akaunti husika. Maelezo uliyotoa tayari yamepokelewa.',
      'If you can, share the email you use to sign in so the team can find the account. We already have the details you provided.'),
    requestEvidence && say('Ukiweza, tuma picha ya ujumbe unaoona au eleza unachoona kwenye kifaa.',
      'If you can, send a screenshot of the message or describe what you see on the device.'),
  ].filter(Boolean).join('\n\n');
}

export function supportResponseTime(text: string, memory: Conversation['memory'], say: Say, previousReply?: string) {
  if (!memory.handoffPending || memory.supportUpdate?.status === 'resolved' ||
      !(memory.lastSupport?.problem || memory.support?.problem)) return;
  const timingText = text.trim().replace(/\bmda\b/gi, 'muda').replace(/\s+/g, ' ');
  const asksTeamTime = /^(?:(?:(?:kwa|mpaka|hadi|itachukua|baada ya) )?muda gani|(?:mpaka |hadi )?lini|how long(?: will it take)?|when)(?:\s+(?:mkuu|boss|kaka|tafadhali|please))?[.!? ]*$/i.test(timingText);
  const followsSupport = /^(?:\*Ombi lako la msaada limepokelewa\*|\*Your support request has been received\*|Ombi lako lipo kwenye foleni ya timu\.|Your request is in the support queue\.|Sina muda uliothibitishwa wa timu|I don’t have a confirmed response time)/i.test(previousReply ?? '');
  const asksExplicitly = /\b(?:muda gani|lini|how long|when)\b/i.test(timingText) &&
    /\b(?:timu (?:itanijibu|itajibu|itanisaidia)|mta(?:nijibu|nisaidia|tatua)|(?:support|the team) (?:reply|respond|get back to me)|(?:get|receive) (?:the |an? )?(?:answers?|response|reply)|(?:reply|respond) to (?:my|this) (?:support request|case))\b/i.test(timingText);
  if (!asksExplicitly && !(asksTeamTime && followsSupport)) return;
  if (memory.supportUpdate?.status && memory.supportUpdate.status !== 'reopened') return;
  return say(
    'Sina muda uliothibitishwa wa timu kujibu. Ombi lako lipo kwenye foleni ya msaada. Timu ikipata taarifa ya kesi yako, itakujulisha hapa kwenye WhatsApp.',
    'I don’t have a confirmed response time. Your case is in the support queue. The team will update you here on WhatsApp when they have more information.');
}

export function requestsHumanReply(text: string) {
  // Require a person as the destination, since "connect" also describes device setup.
  const request = text.trim().replace(/\s+/g, ' ');
  const transfer = /^(?:(?:ok(?:ay)?|please|kindly|pls|can you|could you|would you|sawa|naomba|tafadhali)[,.! ]+)*(?:(?:connect(?:ion)?|transfer|put) me (?:through )?(?:to|with) (?:the man|(?:the |an? )?(?:(?:real |human |support )?(?:person|agent|representative)|human|real man))|(?:niunganishe|nipitishe) (?:na|kwa) (?:mhudumu|binadamu|mtu(?: halisi)?|fundi))(?:[, ]+(?:please|now|pls|tafadhali|mkuu|sasa))*[.!? ]*$/i;
  if (transfer.test(request)) return true;
  return /\b(?:sitaki (?:ku(?:jibiwa|saidiwa) na )?(?:ai|bot)|(?:nataka|nahitaji|naomba) (?:ku(?:ongea|zungumza) na |nijibiwe na )(?:mhudumu|mtu|binadamu)|(?:speak|talk) to (?:a |an )?(?:human|real person|human agent))\b/i.test(text);
}

function asksNextCaseStep(text: string) {
  if (/^(?:sasa )?(?:(?:natakiwa|nahitaji|napaswa) kufanya|nifanye) (?:nn|nini|kitu gani)(?: sasa)?[?!. ]*$/i.test(text)) return 'sw';
  if (/^what (?:do i (?:need to )?|should i )do (?:next|now)[?!. ]*$/i.test(text)) return 'en';
}

export function repeatsSupportReceipt(text:string, history:ReadonlyArray<{direction:string;body:string;actor?:string}>) {
  const header=/^\*(?:Ombi lako la msaada limepokelewa|Your support request has been received)\*/i;
  const normalized=(body:string)=>body.replace(/\s+/g,' ').trim();
  if (!header.test(text.trim())) return false;
  const receipt=[...history].reverse().find(line=>line.direction==='outbound' &&
    (!line.actor || line.actor==='bot') && header.test(line.body.trim()));
  return Boolean(receipt && normalized(receipt.body)===normalized(text));
}

export function supportFeedbackLanguage(text: string): 'sw' | 'en' | undefined {
  if (/^(?:mbona|mbn) (?:bado )?(?:kmy|kimya|hamjanipa jibu juu ya changamoto yangu)[?! .]*$/i.test(text.trim())) return 'sw';
  const line = text.trim().replace(/\s+/g, ' ');
  const swahili = line.replace(/(?:\s+(?:mkuu|kaka|boss|tafadhali|hapa|bado))*[.!? ]*$/i, '');
  if (/^(?:mbona|mbn|kwanini|kwa nini) (?:(?:mko|mupo|mko tu|uko|upo|mmekaa|umekaa|wako|wapo|timu iko) )?ki?mya(?: sana| tu)?$/i.test(swahili)) return 'sw';
  if (/^(?:why (?:are you (?:so )?quiet|the silence|no (?:reply|response))|still no response)[.!? ]*$/i.test(line)) return 'en';
  if (/^(?:bado )?na(?:subir[i]?|ngo[jy]a) (?:timu (?:inipe (?:majibu|jibu|mrejesho)|i(?:ni)?jibu)|(?:majibu|jibu|mrejesho) (?:ya|la|wa) timu)$/i.test(swahili)) return 'sw';
  if (/^(?:i(?:.m| am) )?(?:still )?waiting for (?:the |your )?(?:support )?team(?: to (?:reply|respond)|.s (?:response|reply|update))[.!? ]*$/i.test(line)) return 'en';
  if (/^(?:(?:mbona|mbn|kwanini|kwa nini|bado)\s+)*(?:(?:si(?:ja)?(?:pata|pew[ia]|ona)|hamjatoa|hamnipi)\s+(?:feedback|mrejesho|majibu|jibu|taarifa)|sijahudumiwa|sijasaidi(?:ka|wa)|sijapata (?:msaada|jibu)|hamja(?:ni)?jibu|hamnijibu|(?:ni?li(?:sha)?|nimesha)(?:wa|ku)?(?:ambia|eleza|ripoti)(?:\s+kuhusu)?\s+(?:(?:hii|hiyo|ile|hili)\s+)?(?:tatizo|shida|kesi|issue|ishu)(?:\s+(?:yangu|hii|hilo|hiyo))?)$/i.test(swahili)) return 'sw';
  if (/^(?:(?:still\s+)?(?:no (?:feedback|update|reply)(?: yet)?|(?:i )?haven.t (?:heard back|received (?:a |any )?(?:reply|feedback|update))(?: yet)?)|(?:i )?already (?:reported|explained|told you about) (?:the |this |my )?(?:issue|problem|case))[.!? ]*$/i.test(line)) return 'en';
}

export function supportProgress(text: string, memory: Conversation['memory'], say: Say, receiptRepeated = false) {
  const support = memory.support ?? memory.lastSupport;
  const tracked = Boolean(memory.handoffPending || memory.supportUpdate);
  const nextStep = tracked && !memory.support?.waitingFor && asksNextCaseStep(text.trim().replace(/\s+/g,' '));
  const asksFeedback = receiptRepeated || supportFeedbackLanguage(text) || nextStep;
  if (nextStep && memory.handoffPending && !memory.supportUpdate) return say(
    'Kwa sasa subiri jibu la timu hapa. Huhitaji kutuma ombi jipya. Ukiona mabadiliko au ujumbe mpya wa hitilafu, tuandikie hapa.',
    'For now, wait for the team’s reply here. You don’t need to open another request. If anything changes or a new error appears, tell us here.');
  if (!support?.problem && !(asksFeedback && tracked)) return;
  if (memory.handoffPending && memory.lastSupport?.problem && memory.supportUpdate?.status !== 'resolved' &&
      /^(?:(?:hili |hilo )?(?:tatizo )?linatokana na nini|hii (?:shida|hitilafu) inatokana na nini|what(?:'s| is) causing (?:it|this|the issue)|what caused (?:it|this))[.!? ]*$/i.test(text.trim())) {
    return say(
      'Chanzo cha tatizo hilo bado hakijathibitishwa. Timu inaweza kutumia maelezo uliyotuma, pamoja na picha kama ulituma kwenye kesi hii. Ukiona ujumbe mpya wa hitilafu, unaweza kuuandika hapa.',
      'The cause of that issue hasn’t been confirmed yet. Support can use the details and any screenshots you shared in this case. If a new error appears, you can share its text here.');
  }
  const asksProgress = /\b(?:kesi|tatizo|shida|ombi la msaada|support (?:case|ticket|request))\b/i.test(text) &&
    /\b(?:status|update|hatua gani|mmefikia wapi|mmesha|imesha|imefikia wapi|inaendeleaje|iliishia wapi|any news|what(?:'s| is) the status)\b/i.test(text);
  const sameProblem = memory.handoffPending && text.length <= 125 && !symptomOf(text) &&
    !/\b(?:ila|lakini|but|also|invoice|bei|price|gharama|nunua|buy)\b/i.test(text) &&
    /^(?:bado(?:\s+(?:kaka|mkuu|boss))?[, ]+(?:ni )?(?:hili )?(?:tatizo|shida) (?:linakuja|linatokea|inajirudia|inatokea)\b|(?:hiyo|iyo|ile) (?:ishu|issue|shida) (?:inanitesa|bado ipo|bado inaendelea)(?:\s+(?:sana|kaka|mkuu))*[.! ]*$|(?:i have |it.s )?(?:still (?:the same issue|happening)|the same (?:issue|problem) keeps happening)[.! ]*$)/i.test(text.trim());
  if (!asksProgress && !sameProblem && !asksFeedback) return;
  if (!(asksFeedback && tracked) && memory.support?.waitingFor === 'check') return say(
    'Bado tunasubiri matokeo ya hatua tuliyojaribu. Ukiwa tayari, niambie kilichotokea.',
    'We’re waiting for the outcome of the check. When you’re ready, tell me what happened.');
  if (!(asksFeedback && tracked) && memory.support?.waitingFor) return say(
    'Bado tunakusanya taarifa za tatizo hili. Unaweza kuendelea hapa kwenye chat hii ili nikusaidie.',
    'We’re still collecting details for this issue. You can continue here in this chat.');
  switch (memory.supportUpdate?.status) {
    case 'progress':
      return say('Timu yetu ya msaada inaendelea kushughulikia tatizo lako. Tutakujulisha hapa tukipata taarifa zaidi.',
        'Our support team is working on your case. We’ll share an update here when we have more information.');
    case 'resolution_queued':
      return say('Timu imeandika taarifa ya suluhisho. Ujumbe unasubiri kufika kwenye WhatsApp.',
        'Support has prepared an update. The WhatsApp message is awaiting delivery.');
    case 'awaiting_confirmation':
      return say('Taarifa ya suluhisho imefika. Tunaendelea kusubiri jibu lako baada ya kujaribu. Je, sasa inafanya kazi?',
        'The resolution update was delivered. We’re waiting to hear how your test went. Does it work now?');
    case 'details':
      return say('Timu inaomba taarifa za ziada. Unaweza kujibu ombi lao hapa kwenye chat hii.',
        'Support asked for more details. You can reply to their request in this chat.');
    case 'resolved':
      return say('Kesi imefungwa. Kama tatizo limerudi, niambie unachoona sasa.',
        'The case is closed. If the issue has returned, tell me what you see now.');
    case 'reopened':
      return say('Kesi imefunguliwa tena baada ya taarifa yako kuwa tatizo bado lipo.',
        'The case was reopened after you reported that the issue was still happening.');
    default:
      if (memory.handoffPending) return say(
        'Ombi lako lipo kwenye foleni ya timu. Taarifa mpya ikipatikana, tutaendelea kwenye chat hii.',
        'Your request is in the support queue. We’ll continue in this chat when there’s an update.');
  }
}

export function asksHowToCheck(text: string) {
  return asksNextSupportStep(text) ||
    /^(?:(?:sawa|ok|okay|mkuu|kaka|ila|lakini)\b[,. ]+)*(?:naangalia(?:je|\s+(?:vipi|wapi))|niangalie(?:je|\s+wapi)|nitaangaliaje|naipataje|naifunguaje|ninafunguaje|nitajuaje|naonaje|naiona wapi|nifanyeje|naanzia wapi|nitaipata wapi|naipata wapi|(?:na|nita|ni)bonyez[ae] wapi|sijui (?:nitaangalia|naangalia|pa kuanzia|jinsi|wapi)|sifahamu (?:jinsi|wapi)|how (?:do|can|should) i (?:check|find|see|open|test|know)|where (?:do|can|should) i (?:check|look|find|see|tap|click))\b/i.test(text.trim());
}

export function asksNextSupportStep(text: string) {
  return /^(?:(?:sawa|ok(?:ay)?|sasa|mkuu|kaka|so|please)[,. ]+)*(?:ni\s*fanye(?:je|\s+(?:nini|nn|vipi))|what (?:should|can|do) i do(?: next| now)?|(?:give me|show me|tell me) (?:the )?(?:process|steps|instructions)|(?:naomba|nipe|nionyeshe|nioneshe) (?:process|hatua(?: zake)?|maelekezo))(?:(?:[,. ]+)(?:mkuu|kaka|boss|please|sasa|tafadhali))?[.!? ]*$/i.test(text.trim());
}

export function asksSeparateSupportProcedure(text: string) {
  return /^(?:(?:sawa|mkuu|kaka|please|tafadhali)[,. ]+)*(?:(?:naomba\s+)?(?:(?:m?nifahamishe|u?nielekeze|nipe maelekezo|u?nionyeshe)\s+)?(?:jinsi|namna)\s+ya\s+\S|(?:nawezaje|nitawezaje)\s+\S|how (?:do|can|should) (?:i|we)\s+\S)/i.test(text.trim());
}

export function hardwareHazardOf(text: string, followsHardware = false) {
  const hardware = /\b(?:waya|nyaya|cables?|wires?|plug|socket|outlet|soketi|adapta|adapter|injector|poe|router|switch|access\s*point|ap|eap\s*\d*|kifaa|vifaa|power supply)\b/i;
  if (!followsHardware && !hardware.test(text)) return;
  let damage = false;
  for (const clause of text.split(/\n|[.!;,]+|\b(?:lakini|ila|but)\b/i)) {
    if (/^\s*(?:je\s+)?(?:kama|ikiwa|iwapo|what if|if)\b/i.test(clause)) continue;
    const active = /\b(?:(?:(?:i|ki|vi|zi)natoa|inawaka|inaendelea kutoa|inaanza kutoa|emits?|emitting|giving off)\s+(?:(?:a lot of|visible)\s+)?(?:moshi|smoke|cheche|sparks?|moto|fire)|moshi (?:unaendelea|unatoka)|cheche (?:zinatoka|zinaendelea)|(?:on fire|smoking|sparking))\b/i;
    const activeNegated = /\b(?:no|not|isn.t|aren.t|stopped|haitoi|hakuna)\s+(?:still\s+)?(?:moshi|smoke|smoking|cheche|sparking|sparks?|fire|moto|on fire)\b/i;
    if (active.test(clause) && !activeNegated.test(clause)) {
      if (/\b(?:was (?:smoking|sparking|on fire)|(?:last night|yesterday|earlier|jana)\b(?!.*\b(?:bado|still)))\b/i.test(clause)) damage = true;
      else return 'active';
    }
    if (/\b(?:(?:i|ki|vi|zi)me(?:sha)?(?:ungua|yeyuka)|(?:i|ki|vi|zi)liungua|burn(?:ed|t)|melted|charred|scorched|harufu ya kuungua|burning smell|smell(?:s|ed)? (?:of |like )?burning|(?:i|ki|vi|zi)litoa (?:moshi|cheche)|(?:emitted|gave off) (?:smoke|sparks?))\b/i.test(clause) &&
        !/\b(?:never burned|not burned|not burnt|did not burn|didn.t burn|not damaged|hakuna harufu ya kuungua)\b/i.test(clause)) damage = true;
  }
  if (damage) return 'damage';
}

export function hardwareSafetyMessage(hazard: NonNullable<ReturnType<typeof hardwareHazardOf>>, say: Say) {
  if (hazard === 'active') return say(
    '*Usalama kwanza*\nOndoka kwenye eneo lenye moshi, cheche au moto. Ukiwa sehemu salama, piga huduma za dharura za eneo lako. Acha kifaa na waya kama vilivyo.',
    '*Safety first*\nMove away from the smoke, sparks, or fire. From a safe place, call your local emergency services. Leave the device and cable alone.');
  return say(
    '*Usalama kwanza*\nAcha kutumia kifaa na waya ulioathirika. Kama unaweza kufikia chanzo cha umeme kwa usalama, kizime bila kugusa waya, plagi au kifaa kilichoungua. Acha mfumo umezimwa mpaka fundi akague waya, chanzo cha umeme au PoE, na sehemu za kuunganisha.',
    '*Safety first*\nStop using the device and damaged cable. If you can safely reach the power source, switch it off without touching the damaged cable, plug, or device. Leave it switched off until a qualified technician checks the cable, power or PoE supply, and ports.');
}

export function reportsUnansweredSupportCall(text: string) {
  const reply = text.trim();
  return /^(?:(?:na|nime|nili)(?:wa)?pigi(?:a|eni)\s+(?:simu\s+)?|simu\s+)?ha(?:mu|m)(?:pokei|jibu|shiki)(?:\s+simu)?(?:\s+(?:mkuu|kaka|kabisa|tena))*[.!? ]*$/i.test(reply) ||
    /^(?:i (?:called|tried calling)(?: you)?(?:[,. ]+(?:but )?)?)?(?:(?:nobody|no one) (?:answers?|answered|is answering)|you (?:didn.t|don.t|aren.t) (?:answer(?:ing)?|pick(?:ing)? up))(?: (?:my |the )?calls?)?[.!? ]*$/i.test(reply);
}

export function supportCheckPending(text: string) {
  const reply = text.trim().replace(/[.!]+$/, '').trim()
    .replace(/^(?:sawa|ok|okay)[,. ]+/i, '')
    .replace(/\s+(?:mkuu|kaka|boss|thanks|asante)$/i, '');
  return /^(?:sawa|ok|okay)$|^(?:(?:ngo\s?ja|ngojea)(?: nijaribu| niangalie)?|nitajaribu|nitaangalia|i(?:'ll| will) (?:check|try)|let me (?:check|try))(?:\s+(?:sasa|tena|baadaye|kesho|nikifika(?: site)?|nikirudi(?: site)?|later|tomorrow|when i get there))?(?:[, ]+(?:halafu )?(?:nitakwambia|nitakujulisha|i'll let you know))?$/i.test(reply);
}

export function reportsMissingInternet(text: string) {
  const line = text.toLowerCase().replace(/\bha2/g, 'hatu').replace(/\binternent\b/g, 'internet');
  if (/\b(?:\w*lip\w*|vocha|voucher|kifurushi|portal|paid|payment|bila|mpaka|isipokuwa|kama|ikiwa)\b/.test(line)) return false;
  return /\b(?:ha(?:wa|tu|ni|ku)?(?:ku)?pat[ai]?|sipati|hapati|(?:hawezi|hawawezi|hatuwezi|siwezi) ku(?:unganish[a]?|pata))\s+(?:huduma ya |access ya )?(?:internet|intaneti)\b/.test(line);
}

export function connectivityScopeCheck(say: Say) {
  return say('Simu imejiunga na Wi-Fi lakini bado haina intaneti. Jaribu kufungua tovuti kwa simu nyingine kwenye Wi-Fi ya site hiyo. Tatizo lipo kwenye simu moja au kwa simu nyingine pia?',
    'The phone joined Wi-Fi but has no internet access. Try opening a website on another phone on the same site Wi-Fi. Is it affecting one phone or other phones too?');
}

export function reportsWifiIssueAtDistance(text: string, wifiContext = false) {
  const moving = /\b(?:(?:uki|niki|aki|waki|nina|ana)\s*sogea|(?:uki|niki|aki|waki)enda mbali|nikiwa mbali|(?:walk|move|go)(?:ing)? (?:a (?:little|bit) )?(?:away|farther|further)|far(?:ther)? from (?:the|my) (?:router|ap))\b/i;
  const wireless = /\b(?:wi[ -]?fi|ssid|mawimbi|jina la mtandao|network name|wireless signal)\b/i.test(text);
  return moving.test(text) && (wireless || wifiContext && /\bjina\b/i.test(text)) &&
    /\b(?:li(?:na|me)goma|ina(?:kata|goma|potea)|lina(?:potea|katika)|ha(?:i|li)(?:onekani|kubali|unganishwi)|drops?|disconnect\w*|disappears?|won.t connect|can.t connect|stops working)\b/i.test(text);
}

export function wifiReachReport(text: string) {
  const network = /\b(?:wi[ -]?fi|mawimbi|signal|access point|ap|eap[ -]?\d+)\b/i.test(text);
  const range = /\b(?:radius|coverage|umbali|mbali|mita|meters?|metres?|\d+\s*m\b)/i.test(text);
  const short = /\b(?:haifiki|haifikii|hayafiki|inafika (?:tu|mpaka)|(?:only|pnly) (?:reach(?:es|ing)?|covers?)|(?:isn.?t|doesn.?t|won.?t|cannot|can.?t|not) (?:(?:(?:my|our|the) )?(?:wi[ -]?fi|signal|access point|ap|it) )?(?:reaching|reach|covering|cover))\b/i.test(text);
  return network && range && short;
}

export function wifiReachCheck(say: Say) {
  return say(
    'Tuanze kwa kutenganisha umbali wa mawimbi na tatizo la kuunganishwa. Wi-Fi ikifanya kazi karibu na access point, kagua sehemu unayotaka ifike. Je, jina la Wi-Fi linapotea kabisa, au linaonekana lakini simu haiunganishwi?',
    'Let’s narrow down whether this is signal coverage or a connection problem. If Wi-Fi works near the access point, check the spot you want to cover. Does the network name disappear there, or is it still visible but the phone cannot connect?');
}

export function wifiIssueAtDistanceCheck(say: Say) {
  return say(
    'Nimeelewa, tatizo linajitokeza ukisogea mbali. Angalia orodha ya Wi-Fi ukiwa pale linapotokea. Je, jina la Wi-Fi linapotea kabisa, au bado linaonekana lakini simu inashindwa kuunganishwa?',
    'I understand it happens when you move farther away. Open the Wi-Fi list where it happens. Does the network name disappear, or does it stay visible while the phone fails to connect?');
}

export function wifiIssueAtDistanceObservation(text: string, say: Say) {
  if (/[?？]/.test(text)) return;
  if (/^(?:(?:jina|ssid|wi[ -]?fi|(?:the )?network(?: name)?|it)\s+)?(?:li(?:na|me)potea|halionekani|disappears?|vanishes?|is gone)(?:\s+(?:kabisa|mkuu|kaka))?[.! ]*$/i.test(text.trim())) return say(
    'Jina likipotea unapokuwa mbali, anza kwa kupima ufikaji wa mawimbi. Jaribu simu nyingine sehemu hiyo hiyo. Zote zikikosa kuona jina, niambie takribani umbali kutoka kwenye AP na kama kuna ukuta au kizuizi katikati.',
    'If the network name disappears at that distance, start by checking Wi-Fi coverage. Try another phone in the same spot. If neither phone sees the network, tell me roughly how far away you are and whether a wall or other obstacle is in the way.');
  if (/\b(?:linaonekana|bado lipo|still (?:shows|visible)|still see it)\b/i.test(text) &&
      /\b(?:inagoma|linagoma|haiunganishwi|haijiungi|can.t connect|won.t connect|fails to connect)\b/i.test(text)) return say(
    'Kwa kuwa jina bado linaonekana, jaribu kujiunga na Wi-Fi kwenye simu nyingine ukiwa sehemu hiyo hiyo. Simu zote zinashindwa kujiunga, au ni simu moja tu?',
    'Since the network name is still visible, try connecting on another phone from the same spot. Do both phones fail to join, or only one?');
}

function intermittentConnectionCheck(say: Say) {
  return say(
    'Pole kwa kukatika kwa mtandao. Ikijirudia, angalia alama ya Wi-Fi kwenye simu. Simu inajitoa kwenye Wi-Fi kabisa, au inabaki imeunganishwa lakini intaneti haifunguki?',
    'Sorry about the connection drops. Next time it happens, check the Wi-Fi icon. Does the phone disconnect from Wi-Fi, or stay connected while internet access stops?');
}

export function intermittentConnectionFollowup(text: string, say: Say) {
  const recovered = /\b(?:baada(?:e|ye)|halafu|kisha|later|then)\b.{0,36}\b(?:ika(?:kaa sawa|rudi|anza kufanya kazi)|imerudi|inarudi|inafanya kazi|came back|returned|started working|works? again|fine now)\b/i.test(text) ||
    /\b(?:came back|returned|started working|works? again|back up) (?:later|by itself|on its own|now)\b/i.test(text);
  const asksSource = /\b(?:(?:tatizo|shida) (?:lipo |ipo |ni )?(?:kwenu|kwangu|upande (?:wenu|wangu))|(?:kwenu|kwangu) au (?:kwangu|kwenu)|(?:your|my|our) (?:end|side)\b.{0,32}\b(?:your|my|our) (?:end|side)|(?:your|my|our) (?:end|side) or (?:mine|ours|yours))\b/i.test(text);
  if (recovered || asksSource) return say(
    (recovered ? 'Nimeelewa, muunganisho ulirudi. ' : '') + 'Chanzo bado hakijathibitishwa. Ikiathiri simu moja, tuanze na mawimbi hapo ilipo. Ikiathiri simu zote hata karibu na router, tuangalie muunganisho wa intaneti wa router. Uliona simu nyingine zikikatika pia?',
    (recovered ? 'I understand the connection came back. ' : '') + 'The cause is still unclear. If only one phone drops, start by checking its Wi-Fi signal. If every phone drops even near the router, check the router’s internet connection. Did other phones drop too?');
  if (/^(?:(?:net(?:work)?|wi-?fi)\s+)?(?:weak|wek)\s+(?:signa?l|signo)[.! ]*$|\b(?:signal|signo|mawimbi)\s+(?:ni |is |are )?(?:dhaifu|hafifu|kidogo|weak|low)\b/i.test(text.trim())) return say(
    'Mawimbi dhaifu yanaweza kuchangia. Jaribu kulinganisha karibu na router au AP na pale unapopata tatizo. Je, karibu na kifaa muunganisho unakuwa thabiti?',
    'A weak Wi-Fi signal can contribute to the drops. Compare the connection near the router or AP with the spot where it drops. Does it stay connected near the AP?');
}

export function isolatedPhoneReport(text: string) {
  if (/\b(?:sio|si|not|isn.t|malipo|payment|vocha|voucher|sms|otp)\b|[?？]/i.test(text)) return false;
  return /\bsimu (?:hiyo |hii |ile )?moja tu\b/i.test(text) &&
    /\bsimu (?:nyingine|zingine) (?:zina(?:kubali|fanya kazi|unganika|connect)|ziko sawa)\b/i.test(text) ||
    /\b(?:only (?:this|one|that) phone|(?:this|one) phone only)\b/i.test(text) &&
    /\b(?:other phones|the others|all other phones) (?:work|connect|are fine)\b/i.test(text);
}

export function connectivityScopeAnswer(text: string, say: Say) {
  const answer = text.trim();
  if (/[?？]/.test(answer)) return;
  const scope = isolatedPhoneReport(answer) ? 'simu moja' : wifiConnectedWithoutInternet(answer) ? answer.split(/\s+(?:zimeunganishwa|imeunganishwa|are connected|is connected)\b/i, 1)[0] : answer;
  if (/^(?:ni |tatizo lipo kwa )?(?:simu|kifaa|mteja) (?:hiyo |hicho |huyu )?(?:moja|mmoja|tu)(?: tu)?[.! ]*$/i.test(scope) ||
      /^(?:only )?(?:one|this) (?:phone|device|customer)(?: only)?[.! ]*$/i.test(scope)) return say(
    'Kwa simu hiyo, fungua portal kwenye browser ukiwa kwenye Wi-Fi ya site. Je, portal inaonyesha kifurushi bado kiko Active au inakuomba uingie tena?',
    'On that phone, open the portal in the browser while connected to the site Wi-Fi. Does the portal show the package as Active or ask you to sign in again?');
  if (/^(?:ni |tatizo lipo kwa )?(?:simu|vifaa|wateja) (?:zote|vyote|wote|nyingine pia)[.! ]*$|^(?:all|other) (?:phones|devices|customers)(?: too)?[.! ]*$/i.test(scope)) return say(
    'Kwa kuwa simu nyingine pia zimeathirika, kwenye router ya site angalia hali ya *WAN* au *Internet*. Inaonyesha muunganisho upo, au intaneti imekatika hapo pia?',
    'Since other phones are affected, check *WAN* or *Internet* status on the site router. Is the upstream connection up, or is it down there too?');
}

function paidAccessCheck(support: Intake, say: Say) {
  const observed = wifiConnectedWithoutInternet(support.problem ?? '') ? say(
    'Nimeelewa, simu imejiunga na Wi-Fi lakini haina intaneti baada ya malipo. ',
    'I understand the phone joined Wi-Fi but has no internet after paying. ') : say(
    'Kwa kuwa intaneti bado haipatikani baada ya malipo, ', 'Since internet access is still unavailable after paying, ');
  return observed + say(
    'angalia status ya muamala kwenye portal au dashboard. Kama pesa imekatwa, subiri ukaguzi kabla ya kulipa tena. Malipo yanaonyesha yanasubiri au yamekamilika?',
    'check the payment status in the portal or dashboard. If you were charged, wait for the transaction to be checked before paying again. Does it show a pending payment or a completed one?');
}

export function somePhonesAffected(text: string) {
  return /\b(?:baadhi ya simu|simu (?:chache|(?:zingine|zingn|nyingine) (?:tu|zinagoma|zinakwama|hazifungui|hazikubali))|(?:simu|devices?|phones?)\b.{0,65}\b(?:ila|lakini|but|while)\b.{0,35}\b(?:simu|others?)|some (?:phones?|devices?))\b/i.test(text);
}

export function restatesPortalProblem(text: string) {
  if (symptomOf(text) !== 'redirect') return false;
  return !/\b(?:browser|chrome|safari|firefox|kwa mkono|manually|screenshot|picha|pending|error|hitilafu|timeout|timed out|\d{3}|\d+\s*(?:sekunde|dakika|saa|seconds?|minutes?|hours?)|nusu saa|half an hour|simu zote|all phones|all devices)\b/i.test(text) &&
    !somePhonesAffected(text);
}

export function portalOpenedManually(text: string) {
  return /^(?:(?:ndio|ndiyo|yes)[,. ]+)?(?:imefunguka|inafunguka|(?:it )?(?:opened|opens))(?:\s+(?:kwa mkono|kwenye browser|manually|in (?:the )?browser))?(?:[,. ]+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim()) ||
    /^(?:ndio|ndiyo|yes)(?:\s+(?:mkuu|kaka|boss))?[.! ]*$/i.test(text.trim());
}

export function guestPortalObservation(text: string) {
  const portalOpened = /\b(?:(?:portal|ukurasa wa vocha) (?:inafunguka|imefunguka|unafunguka|umefunguka)|(?:the )?(?:portal|voucher page) (?:opens|opened|loads|loaded)|imefunguka|it (?:opened|opens))\b/i.test(text);
  if (portalOpened && /\b(?:vocha|voucher|code)\b.{0,24}\b(?:ina(?:kataa|goma)|haikubali|imekataliwa|invalid|rejected|doesn.t work|fails?)\b/i.test(text)) return 'voucher_rejected';
  if (portalOpened && /\b(?:browser|kwa mkono|manually)\b/i.test(text) &&
      /\b(?:popup|pop-up|kiotomatiki|automatically)\b.{0,40}\b(?:bado|haiji|haifunguki|haionekani|doesn.t|won.t|never|still)\b|\b(?:bado|still)\b.{0,30}\b(?:popup|pop-up|kiotomatiki|automatically)\b/i.test(text)) return 'manual_only';
  if (/\b(?:hakuna|sioni|haionyeshi|haionekani|no|don.t see|doesn.t show)\b.{0,25}\bsign in to (?:wi-?fi )?network\b/i.test(text)) return 'no_prompt';
  if (/\b(?:connected[,. ]+(?:without|no) internet(?: access)?|connected but no internet|imeunganishwa (?:lakini )?(?:hakuna|haina) intaneti)\b/i.test(text)) return 'connected_no_internet';
}

const streamingDevice = /\b(?:smart[ -]?)?tv\b|\b(?:televisheni|runinga|fire\s?stick|chromecast|streaming (?:stick|device)|kifaa cha kutiririsha)\b/i;
const guestDeviceButton = /\b(?:weka|ongeza|set\s*up|add)\s+(?:(?:a|the)\s+)?(?:tv|televisheni)\s+(?:au|or)\s+(?:kifaa cha kutiririsha|(?:a\s+)?streaming device)\b/i;

export function guestDevicePortalStep(text: string, pending = false) {
  const namedDevice = streamingDevice.test(text);
  const namedButton = guestDeviceButton.test(text);
  if (!namedButton && /\b(?:bei|price|stock|mnauza|ninunue|buy|invoice|quotation)\b/i.test(text)) return;
  const asksSetup = namedDevice && /\b(?:portal|vocha|voucher|wi[ -]?fi|jinsi|jinzi|jinsy|kuung\w*|unganish\w*|(?:ku)?connect\w*|setup|set up)\b/i.test(text);
  if (!namedButton && !asksSetup && !pending) return;
  if (!namedButton && pending && /\b(?:simu|phone)\b/i.test(text) && /\b(?:portal|ukurasa wa vocha|voucher page)\b/i.test(text) &&
      /\b(?:haifunguki|haufunguki|haitokei|haionekani|doesn.t (?:open|appear)|won.t (?:open|appear))\b/i.test(text)) return 'phone_portal';
  if (/\b(?:mac|anwani ya kifaa)\b/i.test(text) &&
      (namedDevice || /\b(?:wapi|gani|nini|where|find|address|ipata\w*)\b/i.test(text))) return 'mac';
  if (/\b(?:haionekani|haipo kwenye orodha|sioni (?:kifaa|tv|kwenye orodha)|siioni|doesn.t (?:show up|appear)|not (?:listed|showing)|can.t find)\b/i.test(text)) return 'missing';
  if (/\b(?:nimelipa|imeshalipiwa|vocha imekubali|paid|voucher (?:was )?accepted)\b/i.test(text) &&
      /\b(?:bado|still|offline|haijaunganishwa|not connected)\b/i.test(text)) return 'after_payment';
  if (namedButton || asksSetup || pending && (supportSystemAnswer(text) || asksNextSupportStep(text))) return 'overview';
}

export function guestDevicePortalHelp(step: NonNullable<ReturnType<typeof guestDevicePortalStep>>, say: Say) {
  if (step === 'phone_portal') return say(
    'Kwenye simu iliyounganishwa na Wi-Fi ya eneo hilo, angalia kama kuna ujumbe wa *Sign in to network* na ubonyeze. Ikiwa ujumbe hauonekani, fungua kiungo cha ukurasa wa vocha cha eneo hilo kwenye browser. Ukurasa ukifunguka, ndipo utumie *Weka TV au kifaa cha kutiririsha*.',
    'On the phone connected to the site’s Wi-Fi, tap *Sign in to network* if it appears. Otherwise open that site’s voucher page link in your browser. Once the page opens, choose *Set up a TV or streaming device*.');
  if (step === 'mac') return say(
    'Kwenye TV, fungua *Settings → Network* na tafuta *Wi‑Fi MAC address*. Kwenye baadhi ya TV ipo chini ya *About* au *Network status*. Kwenye portal ya simu, tumia *Weka anwani ya MAC* na uandike anwani ya Wi‑Fi ya TV kwenye fomu.',
    'On the TV, open *Settings → Network* and look for its *Wi-Fi MAC address*. Some models show it under *About* or *Network status*. On the phone’s portal, choose *Enter the MAC address* and enter the TV’s Wi-Fi address in that form.');
  if (step === 'missing') return say(
    'Hakikisha TV iko kwenye Wi-Fi ileile inayotumia ukurasa huu wa vocha. Kwenye simu, bonyeza *Sasisha* kwenye orodha ya vifaa. TV ikiendelea kutoonekana, chagua *Weka anwani ya MAC* na uandike anwani ya Wi-Fi ya TV kutoka kwenye mipangilio ya mtandao.',
    'Make sure the TV is on the same Wi-Fi as this voucher portal. On your phone, refresh the device list. If the TV still doesn’t appear, choose *Enter the MAC address* and enter the TV’s Wi-Fi address from its network settings.');
  if (step === 'after_payment') return say(
    'Kwenye simu, angalia kama portal imethibitisha malipo au vocha kwa TV uliyochagua. Ikithibitishwa, zima na washa Wi-Fi kwenye TV kisha iunganishe tena kwenye mtandao uleule. Kama bado haifanyi kazi, niambie hali inayoonekana kwenye portal na kwenye TV.',
    'On your phone, check whether the portal confirmed payment or voucher redemption for the TV you selected. If it did, toggle Wi-Fi on the TV and reconnect it to the same network. If it still doesn’t work, tell me what the portal and the TV show.');
  return say(
    'Chaguo hilo linakuruhusu kuunganisha TV kupitia simu yako hata kama ukurasa wa vocha haufunguki kwenye TV.\n\n1. Unganisha TV kwenye Wi-Fi ya eneo hilo.\n2. Kwenye simu iliyounganishwa kwenye Wi-Fi hiyo, fungua ukurasa wa vocha na bonyeza *Weka TV au kifaa cha kutiririsha*.\n3. Chagua TV kwenye orodha. Isipoonekana, tumia *Weka anwani ya MAC* na uandike anwani ya Wi-Fi ya TV.\n4. Chagua kifurushi kisha lipia au tumia vocha, kulingana na chaguo zinazoonekana. Portal itaidhinisha TV uliyochagua.',
    'This option lets you connect your TV from your phone even if the voucher portal doesn’t open on the TV.\n\n1. Connect the TV to the site’s Wi-Fi.\n2. On a phone connected to that Wi-Fi, open the voucher portal and tap *Set up a TV or streaming device*.\n3. Choose the TV from the list. If it’s missing, choose *Enter the MAC address* and enter the TV’s Wi-Fi address.\n4. Choose a package and pay or use a voucher, depending on the options shown. The portal authorizes the TV you selected.');
}

export function guestPortalNavigation(text: string, system: Intake['system'], say: Say, resumingLink = false) {
  const publicLink = /\b(?:link|kiungo|url|anwani)\b/i.test(text) && /\b(?:portal|vocha|voucher|guest wi-?fi)\b/i.test(text) &&
    /\b(?:sijui|sina|sipati|wapi|naipataje|nahitaji|where|how|don.t know|don.t have|can.t find)\b/i.test(text) &&
    !/\b(?:admin|dashboard login|inform url)\b/i.test(text);
  if (resumingLink || publicLink) {
    const place = system === 'wotefy' ? say(
      'Kwenye WoteFy, fungua *Profile*. Chini ya *Guest WiFi link*, nakili kiungo kilicho hapo au bonyeza *Open portal*.',
      'In WoteFy, open *Profile*. Under *Guest WiFi link*, copy the link shown there or tap *Open portal*.')
      : system === 'lubfy' ? say(
        'Kwenye LubFy, fungua *Portal*, chagua site hiyo na bonyeza *Open live portal* ikiwa portal imechapishwa.',
        'In LubFy, open *Portal*, select that site, and tap *Open live portal* if it has been published.')
        : say('Kiungo kinategemea mfumo unaotumia. Ni WoteFy au LubFy?',
          'The link location depends on your platform. Is it WoteFy or LubFy?');
    const check = system ? say(
      '\n\nKwenye simu iliyounganishwa na Wi-Fi ya site, fungua kiungo cha wageni kwenye browser. Niambie kama ukurasa wa kuingiza vocha unaonekana.',
      '\n\nOpen the guest link in a browser on a phone connected to the site’s Wi-Fi. Does the voucher page appear?') : '';
    return { body: place + check, askedLink: true };
  }
  if (/\b(?:sign in to (?:wi-?fi )?network|sign in to wi-?fi|ingia kwenye mtandao)\b/i.test(text) &&
      !/\b(?:haionyeshi|haileti|haionekani|sioni|hakuna|doesn.t show|don.t see|no prompt|never shows)\b/i.test(text)) return { body: say(
    'Bonyeza *Sign in to network* kwenye simu hiyo. Je, inafungua ukurasa wa vocha au inaonyesha ujumbe mwingine?',
    'Tap *Sign in to network* on that phone. Does it open the voucher page or show another message?') };
}

export function portalPreviewOpened(text: string, support: Intake | undefined) {
  return support?.waitingFor === 'check' && support.portalPreviewPending &&
    portalOpenedManually(text.trim().replace(/^(?:hakiki|preview)(?:\s+ya portal)?\s+/i, ''));
}

export function confirmsActivePlanDuringDeviceCheck(text: string, support: Intake | undefined) {
  const active = /\b(?:active|imewashwa|iko hai|ipo hai|bado inatumika)\b/i;
  const paid = /\b(?:nime(?:sha)?lip(?:a|ia)|paid|subscription|mpango|plan)\b/i;
  return support?.waitingFor === 'check' && symptomOf(support.problem ?? '') === 'device_pending' &&
    active.test(text) && paid.test(text) && !/[?]|\b(?:not active|haiko active|haipo active|inactive|will it|itawezekana)\b/i.test(text);
}

const briefPendingStatus = /^(?:(?:bado|iko|kiko|ni|still|it is|it.s)\s+)*pending(?:\s+(?:muda mrefu|for a long time|mkuu|boss))?[.! ]*$/i;

export function pendingDeviceFromHistory(text: string, history: readonly {direction: 'inbound' | 'outbound'; body: string}[], support: Intake | undefined, say: Say): Intake | undefined {
  if ((!briefPendingStatus.test(text.trim()) && !supportSystemAnswer(text)) ||
      (support?.problem && !briefPendingStatus.test(support.problem.trim()))) return;
  const recent = history.slice(-8);
  for (let index = recent.length - 1; index >= 0; index--) {
    const line = recent[index];
    if (line.direction === 'outbound' || briefPendingStatus.test(line.body.trim())) continue;
    const reply = recent[index + 1];
    if (reply?.direction !== 'outbound' || !/^\[WhatsApp (?:image|album)\]$/i.test(line.body.trim())) return;
    const deviceScreen = symptomOf(reply.body.replaceAll('*', '')) === 'device_pending' ||
      /\b(?:kifaa|device)\b/i.test(reply.body) && /\bpending\b/i.test(reply.body) && /\bretry\b/i.test(reply.body) && /\bforget\b/i.test(reply.body);
    if (!deviceScreen) return;
    return { ...support, problem: say('Kifaa kinaonyesha Pending', 'The device shows Pending'), waitingFor: 'system' };
  }
}

export function pendingDeviceReply(text: string, support: Intake | undefined, say: Say) {
  if (!support || symptomOf(support.problem ?? '') !== 'device_pending') return;
  const briefPending = briefPendingStatus.test(text.trim());
  if (support.waitingFor === 'system' && briefPending) return { body: say(
    'Nimekupata, kifaa bado kiko *Pending*. Unaona hali hiyo kwenye WoteFy au LubFy?',
    'Got it, the device is still *Pending*. Do you see that in WoteFy or LubFy?') };
  if (support.waitingFor !== 'check' || support.system !== 'wotefy' || systemFrom(text) === 'lubfy' ||
      /\b(?:bei|price|stock|nunua|buy|invoice|malipo|payment|wallet|vocha|voucher|subscription|mpango)\b/i.test(text)) return;
  if (/\b(?:retry|forget|delete|reboot|adopt)\b/i.test(text) &&
      /[?？]|\b(?:naweza|nibonyeze|bonyeza wapi|should|which button|can i)\b/i.test(text)) return { body: say(
    'Kwanza fungua *Devices* kwenye site husika ya Omada Controller na angalia hali ya kifaa. Kwenye WoteFy, *Retry* hufungua hatua za kujaribu kuunganisha kifaa tena. *Forget* huondoa kifaa kwenye usimamizi na inaweza kukatiza huduma. Kwenye Omada unaona *Connected*, *Pending*, au kifaa hakionekani?',
    'First, open *Devices* in the affected Omada Controller site and check the device status. In WoteFy, *Retry* opens the enrollment retry steps. *Forget* removes the device from management and can interrupt service. Does Omada show *Connected*, *Pending*, or no device?') };
  if (/[?？]/.test(text)) return;
  const online = /\b(?:online|connected|kimeunganishwa|imeunganishwa)\b/i;
  const negatedOnline = /\b(?:not (?:connected|online)|(?:haiko|hakiko|haipo|hakipo) (?:connected|online)|offline|disconnected|hakijaunganishwa|haijaunganishwa)\b/i;
  const stillPending = /\b(?:bado|still) pending\b/i;
  const both = /\b(?:kwenye (?:zote|zote mbili|pande zote)|in both|on both|both (?:systems|platforms|apps)|omada (?:na|and) wote[ -]?fy|wote[ -]?fy (?:na|and) omada)\b/i;
  const hypothetical = /\b(?:kama|ikiwa|iwapo|what if|if|when)\b/i.test(text);
  if (online.test(text) && both.test(text) && !negatedOnline.test(text) && !stillPending.test(text) && !hypothetical) return { resolved: true as const };
  const checksController = /\b(?:omada|controller)\b/i.test(text) ||
    /^(?:(?:iko|kiko|ipo|kipo|ni|inaonyesha|it shows|it says)\s+)*(?:connected|online|adopt|hakionekani|haionekani|not listed)(?:\s+(?:mkuu|boss))?[.! ]*$/i.test(text.trim());
  const missing = /\b(?:haki?onekani|haionekani|sikioni|sioni|missing|not (?:visible|listed)|doesn.t (?:show|appear)|can.t (?:find|see)|cannot (?:find|see))\b/i.test(text);
  const awaitingAdoption = /\b(?:pending|adopt|awaiting adoption)\b/i;
  const state: NonNullable<Intake['deviceObservation']>['state'] | undefined = checksController && missing ? 'missing' :
    checksController && online.test(text) && !negatedOnline.test(text) ? 'online' :
      checksController && awaitingAdoption.test(text) ? 'adopt' : undefined;
  const previous = support.deviceObservation;
  const checkedIdentity = /\b(?:mac (?:inalingana|zinalingana|inafanana|zinafanana|zilezile|ileile)|same mac|mac (?:matches|is the same)|it matches|site sahihi|correct site|right site)\b/i.test(text) ||
    /^(?:ni (?:hiyo hiyo|ileile)|ndio|ndiyo|yes|same one)(?:\s+(?:mkuu|boss))?[.! ]*$/i.test(text.trim());
  if (previous && (previous.state === state || checkedIdentity || briefPending)) {
    return { checkResult: [previous.text, text.trim()].filter((part, index, parts) => parts.indexOf(part) === index).join(' · ').slice(0, 280) };
  }
  if (state) {
    const body = state === 'online' ? say(
      'Kama Omada inaonyesha *Connected* na WoteFy bado inaonyesha *Pending*, linganisha MAC ya kifaa kwenye *Devices* za Omada na ile kwenye ukurasa wa kifaa cha WoteFy. Je, MAC ni ileile?',
      'If Omada shows *Connected* while WoteFy still shows *Pending*, compare the MAC under *Devices* in Omada with the one on the WoteFy device page. Do they match?') : state === 'missing' ? say(
      'Kwa kuwa kifaa hakionekani kwenye Controller, hakiki kwanza kama umefungua site ya Omada inayolingana na site ya kifaa kwenye WoteFy. Je, hicho kifaa kinaonekana kwenye *Devices* za site hiyo?',
      'Since the device is missing from the controller, first verify that you’re viewing the Omada site linked to the device’s site in WoteFy. Can you find the device under *Devices* there?') : say(
      'Kwenye Omada, *Pending* au *Adopt* inaonyesha kifaa kinaonekana lakini hatua ya kuunganisha haijakamilika. Linganisha MAC ya kifaa kilicho kwenye orodha ya Omada na MAC iliyo kwenye ukurasa wa WoteFy. Zinalingana?',
      'In Omada, *Pending* or *Adopt* means the device is visible and enrollment is incomplete. Compare its MAC in Omada with the MAC on its WoteFy device page. Do they match?');
    return { body, deviceObservation: { state, text: text.trim().slice(0, 180) } };
  }
  if (briefPending) return { body: say(
    'Unaona *Pending* kwenye orodha ya WoteFy, kwenye *Devices* za Omada Controller, au kwenye zote mbili?',
    'Is *Pending* shown in WoteFy, under *Devices* in Omada Controller, or in both?') };
}

export function supportCheckHelp(support: Intake, say: Say): string {
  switch (symptomOf(support.problem ?? '')) {
    case 'paid_access_rejoin': return paidRejoinCheck(say);
    case 'unexpected_guest_access': return guestAccessCheck(say);
    case 'device_pending': return firstSupportStep(support, say) ?? say(
      'Fungua orodha ya vifaa kwenye site husika. Ni mfumo gani unaotumia kuona hali ya kifaa?',
      'Open the device list for the affected site. Which platform are you viewing the device status in?');
    case 'device_enrollment': return say(
      'Fungua site unayojaribu kutumia kisha angalia orodha ya vifaa. Kifaa kinaonekana hapo, au ujumbe unatokea unapobonyeza kuongeza?',
      'Open the site you are trying to use and check its device list. Is the device already listed, or does a message appear when you try to add it?');
    case 'power': return say(
      'Angalia taa yenye maandishi “Power” au alama ya umeme kwenye kifaa. Tatizo likitokea, niambie kama taa hiyo inazima au inabaki ikiwaka.',
      'Look for the light marked “Power” or the power symbol on the device. When the issue occurs, tell me whether that light goes out or stays on.');
    case 'wifi_join':
    case 'wifi_rejoin': return say(
      'Kwenye simu yenye tatizo, fungua *Mipangilio → Wi‑Fi* na gusa jina la Wi‑Fi ya site. Inaonyesha imeunganishwa, au inatoa ujumbe gani?',
      'On an affected phone, open *Settings → Wi-Fi* and tap the site’s Wi-Fi name. Does it show as connected, or what message appears?');
    case 'redirect': return say(
      'Kwenye simu ya majaribio, fungua *Settings → Wi‑Fi* na ubonyeze jina la Wi‑Fi la site. Ikishaunganishwa, fungua browser uangalie kama ukurasa wa vocha unaonekana. Ukikwama, niambie simu inaonyesha nini baada ya kubonyeza jina la Wi‑Fi.',
      'On a test phone, open *Settings → Wi-Fi* and tap the site’s Wi-Fi name. Once connected, open a browser and check whether the voucher page appears. If you get stuck, tell me what appears right after you tap the Wi-Fi name.');
    case 'omada_portal_bypass': return say(
      'Kwenye site yako ya Omada, tafuta *Portal* kwenye mipangilio ya uthibitishaji. Fungua portal profile kisha angalia orodha ya *SSID & Network*. Je, ina jina lilelile la Wi-Fi unaloona kwenye simu ya mgeni?',
      'In the affected Omada site, look for *Portal* in the authentication settings. Open the portal profile and look at *SSID & Network*. Does it list the same network name the guest’s phone shows?');
    case 'offline': return say(
      'Kwanza angalia kama taa za kifaa zinawaka. Kama umefungua dashboard tayari, angalia hali inayoonekana kwenye orodha ya vifaa. Inaonyesha Offline au hali nyingine?',
      'First, check whether the device lights are on. If you have the dashboard open, check the status shown in the device list. Does it say Offline or something else?');
    case 'intermittent_connection': return intermittentConnectionCheck(say);
    case 'access_payment': return paidAccessCheck(support, say);
    case 'wifi_no_internet': return connectivityScopeCheck(say);
    case 'voucher_purchase': return say(
      'Fungua portal kwenye simu yenye tatizo na chagua kifurushi hicho. Je, ombi la malipo halifiki kwenye simu, au pesa inakatwa halafu intaneti haifunguki? Kama pesa imekatwa, usilipe tena kabla muamala haujakaguliwa.',
      'Open the portal on the affected phone and select that package. Does the payment prompt fail to arrive, or are you charged and still unable to get online? If you were charged, wait for the transaction to be checked before paying again.');
    case 'guest_checkout_failure':
    case 'checkout_failure': return say(
      'Fungua portal ya Wi‑Fi kisha chagua kifurushi. Angalia kama ujumbe unaonekana kabla ya kuthibitisha malipo. Unaona ujumbe gani?',
      'Open the Wi‑Fi portal and choose a package. Look for a message before confirming payment. What message appears?');
    case 'checkout_page': return say(
      'Unganisha simu moja yenye tatizo kwenye Wi-Fi ya site na ufungue portal kwenye browser. Chagua kifurushi, kisha angalia kinachoonekana badala ya ukurasa wa malipo. Ni skrini tupu, ujumbe wa hitilafu, au inarudi kwenye vifurushi?',
      'Connect one affected phone to the site’s Wi-Fi and open the portal in a browser. Select a package and look at what appears in place of the payment page. Is it a blank page, an error, or does it return to the packages?');
    default: return say(
      'Ni sehemu gani ya hatua niliyopendekeza huioni? Eleza ukurasa uliofungua au tuma picha yenye taarifa nyeti zimefichwa.',
      'Which part of the check is hard to find? Tell me what page you’re on or send a screenshot with private information hidden.');
  }
}

function guestAccessCheck(say: Say) {
  return say(
    'Nimeelewa. Kwenye simu iliyoathirika, je baada ya kujiunga na Wi-Fi mteja anaona ukurasa wa vocha au anaweza kutumia tovuti za kawaida bila vocha au malipo? Hakikisha unapoangalia simu inatumia Wi-Fi hiyo, data ya simu ikiwa imezimwa.',
    'I understand. On the affected phone, does joining Wi-Fi show the voucher page, or can the customer browse normal websites without a voucher or payment? When checking, make sure the phone is using that Wi-Fi with mobile data turned off.');
}

export function voucherPaymentPrompt(problem: string) {
  return symptomOf(problem) === 'voucher_session' &&
    /\b(?:kulip(?:ia|a)|malipo|alip(?:e|ie)|pay|payment)\b/i.test(problem);
}

export function paidRejoinCheck(say: Say) {
  return say(
    'Kwa mteja aliyeshalipia, hakiki kifurushi cha awali kabla ya kulipia tena. Angalia hali ya kifurushi cha simu hiyo kwenye mfumo. Kinaonekana bado kiko *Active* au muda wake umeisha?',
    'For a customer who already paid, check the original package before paying again. Check the package or session status for that phone in the dashboard. Does it still show *Active*, or has it expired?');
}

export function paidSignInPrompt(text:string) {
  return /\b(?:sign[ -]?in|authori[sz]ation|login) required\b/i.test(text) &&
    !/\b(?:admin|dashboard|akaunti|account|password|router|controller|invoice|not required)\b/i.test(text);
}

export function paidSignInHelp(say:Say) {
  return say('Ujumbe huo unaomba ruhusa ya kuingia kwenye mtandao. Hauonyeshi kuwa mteja amekatwa tena. Asilipe tena kwa sasa. Kwenye mfumo, kifurushi cha simu hiyo kinaonyesha *Active* au *Expired*?',
    'That prompt asks for network sign-in and does not confirm a second charge. Avoid paying again for now. Does the package for that phone show *Active* or *Expired* in the dashboard?');
}

export function paidRejoinObservation(text: string) {
  if (/[?？]|\b(?:sijui|sijaangalia|not sure|don.t know|if|kama)\b/i.test(text)) return;
  if (/\b(?:amekatwa|nimekatwa|imemkata|charged|deducted)\b.{0,30}\b(?:mara mbili|tena|twice|again)\b/i.test(text) &&
      !/\b(?:sijakatwa|hajakatwa|haijakatwa|hakukatwa|haikumkata|not|wasn.t|weren.t|isn.t|didn.t|never)\b.{0,30}\b(?:katwa|charged|deducted|mara mbili|twice|again)\b/i.test(text)) return 'charged_twice';
  if (/\b(?:hakijaisha|haijaisha|hasn.t expired|not expired)\b/i.test(text)) return 'active';
  if (/\b(?:muda (?:wake )?umeisha|kimeisha|imeisha|expired|time ran out)\b/i.test(text) &&
      !/\b(?:not expired|hakijaisha|haijaisha)\b/i.test(text)) return 'expired';
  if (/^(?:(?:kinaonyesha|inaonyesha|kifurushi|kipindi|package|session|it|shows|is|still|bado|kipo|kiko|ipo|iko|ni)\s+)*(?:active|hai|kinatumika|inatumika)(?:[,. ]+(?:mkuu|kaka|boss|still|bado))?[.! ]*$/i.test(text.trim())) return 'active';
}

export function supportAdminMessage(
  conversation: Conversation, support: SupportDetails, status: SupportAlertStatus, hasAttachment: boolean,
) {
  const say: Say = (sw) => sw;
  const customer = singleLine(conversation.customer_name) || 'Jina halijapatikana';
  const limit = (value: string | undefined, max: number) => value && value.length > max ? value.slice(0, max - 1) + '…' : value;
  const details = hasAttachment ? { ...support,
    problem: limit(support.problem, 220), checkResult: limit(support.checkResult, 140) } : support;
  const next = status === 'hardware_safety' ? 'Mpe fundi kipaumbele cha kukagua chanzo cha umeme au PoE, waya na sehemu za kuunganisha. Kifaa kibaki kimezimwa hadi kikaguliwe.'
    : status === 'payment_dispute' || status === 'payment_review'
    ? 'Kagua muamala ulioripotiwa kwenye rekodi za mfumo na uthibitishe akaunti kupitia njia rasmi. Soma maelezo kamili kwenye Inbox kabla ya kujibu.'
    : status === 'guidance'
    ? 'Soma mazungumzo na fuatilia ikiwa mteja ataripoti kuwa tatizo linaendelea.'
    : support.system && support.email
      ? `Fungua mazungumzo, kagua akaunti kwenye ${systemLabel(support.system)} kwa email hiyo, kisha mjibu mteja kwenye Inbox.`
      : 'Fungua mazungumzo kwenye Inbox, kagua dalili zilizotajwa na omba taarifa zinazohitajika kuendelea.';
  return [
    status === 'hardware_safety' ? '*CSbot | Usalama wa kifaa*' : status === 'payment_dispute' ? '*CSbot | Muamala unaobishaniwa*' : status === 'payment_review'
      ? '*CSbot | Ufuatiliaji wa muamala*' : '*CSbot | Msaada wa kiufundi*',
    [
      `*Hali* ${status === 'hardware_safety' || status === 'payment_dispute' ? 'Inahitaji ukaguzi wa haraka' :
        status === 'payment_review' ? 'Muamala unasubiri ukaguzi' : status === 'guidance' ? 'Mteja amepewa hatua za ukaguzi' :
        status === 'reopened' ? 'Mteja amesema tatizo bado lipo' :
        status === 'awaiting_help' ? 'Mteja amesema bado hajapata msaada' : 'Inasubiri mhudumu'}`,
      `*Mazungumzo* #${conversation.id}`,
      `*Mteja* ${customer}`,
      conversation.customer_phone && `*WhatsApp* +${conversation.customer_phone.replace(/^\+/, '')}`,
    ].filter(Boolean).join('\n'),
    supportDetails(details, say),
    hasAttachment && '*Kiambatisho* Picha ya mteja',
    `*Hatua inayofuata*\n${next}`,
  ].filter(Boolean).join('\n\n');
}

function needsAccountCheck(problem: string) {
  return symptomOf(problem) === 'access_payment' ||
    /\b(?:akaunti|account|dashboard|sign in|login|siwezi kuingia|[mn]imeshindwa kuingia|bili|billing|muamala|transaction)\b/i.test(problem);
}

/** Read-only checks based on the portal, trial and device flows in both platforms. */
export function voucherSalesMismatch(text: string) {
  return /\b(?:vocha|vouchers?)\b/i.test(text) &&
    /\b(?:[ak]auza|[ka]meuza|aliuza|mauzo|sold|sales|seller|muuzaji)\b/i.test(text) &&
    /\b(?:lakini|ila|tofauti|hayalingani|but|mismatch|discrepancy|don.t match)\b/i.test(text) &&
    /\b(?:anasema|mimi naona|ninaona|naona|inaonyesha|shows?|says?|reports?|records?)\b/i.test(text);
}

export function firstSupportStep(
  support: NonNullable<Conversation['memory']['support']>,
  say: (sw: string, en: string) => string,
): string | undefined {
  if (addressAcquisitionFailed(support.problem ?? '')) return ipScopePrompt(say);
  if (voucherSalesMismatch(support.problem ?? '')) return say(
    'Rekodi ya vocha pekee haithibitishi malipo. Kwenye site na tarehe husika, linganisha muda wa kila vocha na malipo aliyopokea muuzaji. Je, tofauti unaiona kwenye orodha ya vocha au kwenye ripoti ya mauzo? Usitume misimbo ya vocha.',
    'A voucher entry alone does not prove payment. Compare each voucher time with the payments the seller received for the same site and date. Is the discrepancy in the voucher list or the sales report? Keep voucher codes private.');
  const symptom = symptomOf(support.problem ?? '');
  if (symptom === 'paid_access_rejoin' && support.system) return paidRejoinCheck(say);
  if (symptom === 'unexpected_guest_access' && support.system) return guestAccessCheck(say);
  if (symptom === 'early_package_disconnect') return say(
    'Kwanza linganisha muda wa kuanza na kuisha kwa kifurushi kwenye dashboard. Kama kina kikomo cha data, angalia pia matumizi. Wakati mteja anakatikiwa, kifurushi kinaonyesha *Active* au *Expired*?',
    'Compare the package start and expiry times on the dashboard. If it has a data cap, check usage too. Does it show *Active* or *Expired* when the customer loses access?');
  if (symptom === 'voucher_redemption') return say(
    'Nimeelewa, mteja anapata token lakini anakwama baada ya kuiingiza. Portal inaonyesha ujumbe gani baada ya kubonyeza kuingia, au ukurasa unabaki vilevile? Tuma maandishi ya hitilafu bila kutuma token yenyewe.',
    'I understand the guest receives a code but gets stuck after entering it. Does the portal show an error or stay on the same page after they submit it? Send the error text without sharing the code.');
  if (symptom === 'voucher_creation') return say(
    'Fungua fomu ya kutengeneza vocha na kagua kama umechagua kifurushi. Ukibonyeza kutengeneza vocha, unaona ujumbe gani au ni sehemu gani imewekewa alama ya kosa?',
    'Open the voucher form and check whether a package is selected. When you try to create the voucher, what error appears or which field is highlighted?');
  if (symptom === 'omada_portal_bypass') return say(
    'Kwenye site husika ya Omada, angalia kama portal profile imewashwa na kama imechagua SSID ileile ambayo wageni wanatumia. Kifaa kinaweza kuonekana Online wakati SSID bado haijahusishwa na portal. SSID hiyo imechaguliwa kwenye profile?',
    'In the affected Omada site, check whether the portal profile is enabled and includes the same SSID your guests join. The AP can be online while the SSID is missing from the portal profile. Is that SSID selected in the profile?');
  if (symptom === 'package_edit') return say(
    'Fungua kifurushi ulichokuwa unahariri. Ukibonyeza kuhifadhi, je kuna sehemu iliyo na ujumbe wa hitilafu? Niambie ujumbe unaoonekana au kama kitufe cha kuhifadhi hakifanyi kazi.',
    'Open the package you were editing. When you try to save, is there an error next to a field? Tell me what the message says or if the save button does not respond.');
  if (symptom === 'checkout_page') return say(
    'Tujaribu simu moja yenye tatizo kwenye Wi-Fi hiyo. Fungua portal kwenye browser na chagua kifurushi. Je, simu hiyo inaona vifurushi halafu ukurasa wa malipo unashindwa kufunguka, au portal yenyewe haionekani?',
    'Let’s check one affected phone on that Wi-Fi. Open the portal in a browser and select a package. Can the phone see the packages but fail to open the payment page, or does the portal itself fail to appear?');
  if (symptom === 'voucher_purchase') return supportCheckHelp(support, say);
  if (symptom === 'paid_usage_period') return say(
    'Tuangalie tarehe inayotumika kwenye ripoti. Chagua siku ambayo mteja alijiunga na site husika. Ni tarehe gani mteja alijiunga, na ripoti inaonyesha matumizi kwenye tarehe gani?',
    'Let’s check the report period. Select the day the customer joined and the affected site. What date did the customer join, and what date does the report show the usage under?');
  if (symptom === 'power') return say(
    'Tuangalie umeme kwanza. Tatizo likitokea, taa ya power inazimika pia au ni Wi-Fi tu inayopotea?',
    'Let’s start with power. When it happens, does the power light also go out, or does only Wi-Fi drop?');
  if (symptom === 'wifi_join') return say(
    'Tujaribu simu moja yenye tatizo. Ikigusa jina la Wi-Fi, inashindwa kuunganishwa kabisa au inaunganishwa halafu ukurasa wa kuingia haufunguki?',
    'Let’s check one affected phone. When it taps the Wi-Fi name, does it fail to connect, or does it connect and then fail to open the sign-in page?');
  if (symptom === 'wifi_rejoin') return say(
    'Tujaribu simu moja inayoshindwa kurudi. Baada ya kukatika, inashindwa kuunganishwa tena kwenye Wi-Fi, au inaunganishwa lakini ukurasa wa kuingia haufunguki?',
    'Let’s check one phone that has trouble rejoining. After it drops, does it fail to reconnect to Wi-Fi, or does it reconnect but the sign-in page stays closed?');
  if (symptom === 'voucher_stage_unknown' && !/\b(?:vocha|vouchers?|portal|captive|sign[ -]?in page)\b/i.test(support.problem ?? '')) return say(
    'Tatizo linatokea kwenye simu ya mteja anapojaribu kujiunga na Wi-Fi, au kwenye dashboard unapojaribu kuunganisha kifaa?',
    'Does this happen on the customer’s phone while joining Wi-Fi, or in the dashboard while connecting the device?');
  if (symptom === 'voucher_stage_unknown') return say(
    'Tatizo linaonekana kabla mteja hajaingiza vocha, au baada ya kuiingiza?',
    'Does the issue appear before the customer enters their voucher, or after they submit it?');
  if (symptom === 'access_payment') return paidAccessCheck(support, say);
  if (symptom === 'wifi_no_internet') return connectivityScopeCheck(say);
  if (symptom === 'intermittent_connection') return intermittentConnectionCheck(say);
  if (symptom === 'guest_checkout_failure') return say(
    'Kwenye simu iliyoathirika, angalia kinachotokea baada ya mteja kuchagua kifurushi na kuanza malipo. Kama pesa imekatwa, subiri muamala ukaguliwe kabla ya kulipa tena. Je, ombi la kuthibitisha malipo linafika kwenye simu?',
    'On the affected phone, check what happens after the customer selects a package and starts checkout. If they were charged, wait for the transaction to be checked before paying again. Does the payment prompt reach the phone?');
  if (symptom === 'guest_payment_prompt_missing') return say(
    'Nimeelewa, ombi la kuthibitisha malipo halifiki kwenye simu. Tatizo linatokea kwenye mtandao gani wa simu, na linaathiri simu moja au wateja wengine pia?',
    'I understand the payment confirmation prompt isn’t reaching the phone. Which mobile network is affected, and does it happen on one phone or to other guests too?');
  if (symptom === 'payment_issue_unspecified') return say(
    'Tatizo linaanza mteja anapojaribu kulipa, au mteja ameshalipa lakini muamala hauonekani kwenye historia ya malipo au Wallet?',
    'Does the problem start when a customer tries to pay, or have they paid but the transaction is missing from payment history or Wallet?');
  if (symptom === 'checkout_failure') return say(
    (support.system ? `Kwenye ${systemLabel(support.system)}, ukianza malipo, ` : 'Ukianza malipo, ') +
      'ni ujumbe gani unaoonekana, au ukurasa unaendelea kupakia? Kama pesa imekatwa, subiri muamala ukaguliwe kabla ya kulipa tena.',
    (support.system ? `On ${systemLabel(support.system)}, when you start paying, ` : 'When you start paying, ') +
      'what message appears, or does the page keep loading? If you were charged, wait for the transaction to be checked before paying again.');
  if (!support.system) return;
  if (symptom === 'device_pending') return support.system === 'wotefy' ? say(
    'Kwenye WoteFy, *Pending* kwenye orodha ya vifaa inahusu kuunganishwa kwa kifaa na Controller. Fungua *Devices* kwenye site husika ya Omada Controller. Kifaa hicho kinaonekana kwenye orodha? Kinaonyesha hali gani hapo?',
    'In WoteFy, *Pending* in the device list refers to device enrollment with the controller. Open *Devices* for the affected site in Omada Controller. Is the device listed, and what status does it show there?') : say(
    'Kwenye LubFy, fungua site husika na angalia hali ya kifaa kwenye orodha ya vifaa. Ni modeli gani ya kifaa kilicho *Pending*?',
    'In LubFy, open the affected site and check the device status in its device list. What model is the device showing *Pending*?');
  if (symptom === 'device_enrollment') return say(
    `Kwenye ${systemLabel(support.system)}, hakikisha umechagua site unayotaka kuongeza kifaa. Kifaa kinaonekana kwenye orodha ya site hiyo, au unapata ujumbe unapojaribu kukiongeza?`,
    `In ${systemLabel(support.system)}, check that you selected the site where you want to add the device. Is it already listed there, or do you get an error when you try to add it?`);
  if (symptom === 'voucher_session') return say(
    `Kwa ${systemLabel(support.system)}, angalia muda uliowekwa kwenye kifurushi cha vocha, kisha linganisha na muda ambao mteja aliendelea kutumia Wi-Fi. Tatizo linatokea kwa vocha moja au kwa vocha nyingine za kifurushi hicho pia?`,
    `On ${systemLabel(support.system)}, compare the voucher package duration with how long the customer stayed connected. Does it happen with one voucher or also with others from that package?`);
  if (symptom === 'redirect') return say(
    `Kwa ${systemLabel(support.system)}, tuangalie kama shida ni portal yenyewe au simu kutofungua portal kiotomatiki. Unganisha simu moja kwenye Wi-Fi husika, kisha jaribu kufungua portal kwenye browser. Je, portal inafunguka kwa mkono?`,
    `On ${systemLabel(support.system)}, let’s check whether the portal works and the phone is failing to open it automatically. Connect one phone to the affected Wi-Fi and try opening the portal in a browser. Does it open manually?`);
  if (symptom === 'trial') return say(
    `Kwa ${systemLabel(support.system)}, tuanze na ujumbe halisi baada ya kubonyeza Free Trial. Jaribu kwenye simu ambayo haijatumia trial ya Wi-Fi hiyo. Ikiwa inagoma hapo pia, inasema nini?`,
    `For ${systemLabel(support.system)}, let’s start with the exact message after tapping Free Trial. Try on a phone that hasn’t used that Wi-Fi’s trial. What does it say if it still fails?`);
  if (symptom === 'offline' && support.system === 'lubfy' && !/\brouter\b/i.test(support.problem ?? '')) {
    if (/\b(?:ap|access point|eap\d*)\b/i.test(support.problem ?? '')) return say(
      'Angalia kama taa za AP zinawaka na kama waya wa mtandao umechomekwa vizuri. Kwenye LubFy, ni AP hiyo pekee iliyo Offline au vifaa vingine vya eneo hilo pia?',
      'Check the AP lights and make sure its network cable is firmly connected. In LubFy, is only this AP offline or are other devices at that site offline too?');
    return say(
      'Kwenye LubFy, angalia kifaa kilionekana online mara ya mwisho lini. Ni kifaa gani kinaonyesha Offline?',
      'In LubFy, check when the device was last online. Which device is showing Offline?');
  }
  if (symptom === 'offline') return support.system === 'wotefy' ? say(
    'Kwa WoteFy, hakikisha kifaa kina umeme na uplink, kisha angalia status yake kwenye Omada Controller. Kinaonekana Offline huko pia, au kwenye WoteFy pekee?',
    'For WoteFy, check the device power and uplink, then look up its status in Omada Controller. Is it offline there too, or only in WoteFy?') : say(
    'Kwa LubFy, hakikisha router ina umeme na WAN ina internet. Kisha angalia muda wa mwisho kifaa kilipoonekana online kwenye dashboard. Tatizo linahusu router moja au router zote za eneo hilo?',
    'For LubFy, check the router power and WAN connection, then look up when the device was last seen online in the dashboard. Does this affect one router or all routers at that site?');
  if (/\b(?:siwezi kuingia|[mn]imeshindwa kuingia|haikubali kuingia|login (?:inagoma|inashindwa|failed)|can.t log ?in|cannot log ?in)\b/i.test(support.problem ?? '')) return say(
    'Tuanzie kwenye ujumbe unaoonekana unapojaribu kuingia. Unaweza kunakili ujumbe huo au kutuma picha yake, bila kutuma nenosiri au OTP.',
    'Let’s start with the message you see when you try to sign in. You can copy it or send a screenshot. Keep your password and one-time code private.');
}

type SellerStep = 'purchase' | 'ownership' | 'platform';

export function sellerAccessHelp(text: string, pending: SellerStep | undefined, say: Say):
  { body: string; step?: SellerStep } | undefined {
  const line = text.trim().replace(/\s+/g, ' ');
  const seller = /\b(?:muuzaji|aliyen(i)?uzia|kuniuzia|mmiliki wa (?:zamani|awali)|seller|(?:previous|former|old) owner)\b/i.test(line);
  const service = /\b(?:wi[ -]?fi|hotspot|vocha|vou?r?chers?|mfumo|wotefy|lubfy|system)\b/i.test(line);
  const account = /\b(?:akaunti|account|login|dashboard|admin|access(?! points?\b)|kuingia|kwingili[ay]\w*|log in|sign in)\b/i.test(line);
  const risk = /\b(?:utapeli|kunitapeli|kunidhulumu|salama|scam|fraud|safe)\b/i.test(line);
  if (pending === 'purchase' && /^(?:ni )?(?:vocha|voucher|wifi pass)(?: tu| only)?[.! ]*$/i.test(line)) {
    return { body: say('Kwa vocha pekee, hakiki jina la Wi-Fi na muda wa kifurushi kwa muuzaji. Je, vocha imekubali kwenye portal?',
      'For a pass, confirm the Wi-Fi name and duration with the seller. Did the portal accept the voucher?') };
  }
  if (pending === 'ownership' && /^(?:(?:ni|natumia|bado|ile|ya|akaunti|account|yake|muuzaji|mimi|mwenyewe|yangu|mkuu)\s*)+[.! ]*$/i.test(line) &&
      /\b(?:yangu|yake|muuzaji)\b/i.test(line)) {
    return { step: 'platform', body: say(
      'Hakikisha timu imethibitisha akaunti yako kama mmiliki wa site. Kubadilisha nenosiri pekee hakuthibitishi uhamisho wa umiliki. Unatumia WoteFy au LubFy?',
      'Ask support to confirm your account owns the site. A password change alone does not confirm a transfer. Is this WoteFy or LubFy?') };
  }
  if (seller && account || pending && account && /\b(?:yake|zamani|zmn|old|still|his|her|their)\b/i.test(line)) {
    return { step: 'platform', body: say(
      'Anaweza kuingia ikiwa akaunti yake bado ina ruhusa kwenye site hiyo. Siwezi kuona ruhusa zake hapa. Hakiki nani ni mmiliki na nani ana ruhusa za usimamizi. Kama huna uhakika, omba timu ihakiki uhamisho wa umiliki. Unatumia WoteFy au LubFy?',
      'The seller could still sign in if their account retains access to the site. I can’t see those permissions here. Check who owns the site and who has management access. If unsure, ask support to verify the transfer. Is this WoteFy or LubFy?') };
  }
  if (pending === 'platform' && supportSystemAnswer(line)) {
    const lub = systemFrom(line) === 'lubfy';
    return { body: say(
      (lub ? 'Kwenye LubFy, hakiki akaunti ya mmiliki na orodha ya *Staff*.' : 'Kwa WoteFy, omba timu ihakiki mmiliki wa site na ruhusa za Omada Controller.') +
        ' Taja jina la site kwenye inbox ya msaada. Usitume nenosiri, PIN wala OTP.',
      (lub ? 'In LubFy, verify the owner account and review the *Staff* list.' : 'Ask WoteFy support to verify the site owner and Omada Controller permissions.') +
        ' Give support the site name privately. Never share a password, PIN or OTP.') };
  }
  if ((seller && service || pending === 'purchase') && risk ||
      pending === 'purchase' && /^(?:ni )?(?:mfumo|system)(?: mzima| wa (?:kuuza )?vocha)?[.! ]*$/i.test(line)) return { step: 'ownership', body: say(
    'Siwezi kuthibitisha uaminifu wa muuzaji kupitia ujumbe huu. Kwa mfumo wa kuuza vocha, hakiki umiliki wa site na akaunti inayopokea malipo. Umepewa akaunti yako kama mmiliki au bado unatumia akaunti ya muuzaji?',
    'I can’t verify the seller from this chat. For a voucher business, check site ownership and which account receives payments. Do you have your own owner account or are you using the seller’s login?') };
  if (service && /\b(?:nimechukua|nimenunua|nilinunua)\b.*\bkwa (?:mtu|mt|jamaa)\b/i.test(line) && line.split(' ').length <= 10) {
    return { step: 'purchase', body: say('Umenunua vocha ya kutumia Wi-Fi au mfumo mzima wa kuuza Wi-Fi kwa wateja?',
      'Did you buy a Wi-Fi pass for yourself or a whole system for selling Wi-Fi to customers?') };
  }
}

export function asksSessionNotification(text: string) {
  return /\b(?:notif(?:y|ied|ications?)|alerts?|remind\w*|sms|arifa|\w*(?:pata|pew[a]|tuma|tumiwa|pokea) (?:ujumbe|taarifa)|\w*kumbush\w*|\w*julish\w*)\b/i.test(text) &&
    /\b(?:sessions?|packages?|bundles?|vouchers?|wi[ -]?fi|vocha|kifurushi|muda|wateja|clients?)\b/i.test(text) &&
    /\b(?:ends?|expir\w*|(?:ku|u|wa|iki|uki|ki|kiki|ukiwa ume|una|kina|unapo|kinapo|inapo|zinapo)isha|kumalizika)\b/i.test(text) &&
    !/\b(?:subscription|reseller plan|ada ya mfumo|otp|failed|not receiving|hayafiki|hazifiki|haifiki|sijapokea)\b/i.test(text);
}

export function asksReminderSetup(text: string) {
  return /^(?:how (?:do|can) i (?:enable|activate|set up|turn on) (?:it|this|that|the reminder)|(?:na|ni|nina)i?(?:wash|wek|wezesh)(?:aje|e vipi)|nafanyaje)(?: mkuu| please)?[.!? ]*$/i.test(text.trim());
}

export function sessionNotificationHelp(system: string, say: Say, setup = false) {
  if (setup && system === 'wotefy') return say(
        'Kwenye WoteFy, fungua *Notifications → Customer SMS → Automations*. Washa *Package ending soon*, weka dakika kwenye *Minutes before expiry*, kisha bonyeza *Save SMS settings*.',
        'In WoteFy, open *Notifications → Customer SMS → Automations*. Enable *Package ending soon*, set *Minutes before expiry*, then select *Save SMS settings*.');
  if (setup && system === 'lubfy') return say(
          'Sijathibitisha sehemu ya kuwasha SMS ya kuisha kwa kifurushi kwenye LubFy. Unahitaji mteja aone muda kwenye portal au apokee ujumbe kwenye simu?',
          'I haven’t verified an expiry SMS setting in LubFy. Do you want customers to see remaining time on the portal or receive a text on their phone?');
  if (system === 'wotefy') return say(
    'WoteFy inaweza kutuma SMS kabla ya muda wa kifurushi kuisha. Kwenye *Notifications → Customer SMS*, angalia kama kikumbusho kimewashwa na dakika zilizowekwa. Hii haithibitishi kuwa SMS itatumwa muda unapoisha.',
    'WoteFy can send an SMS before a package expires. In *Notifications → Customer SMS*, check whether the reminder is enabled and how many minutes before expiry it is set to run. That does not guarantee a message at the exact end of the session.');
  if (system === 'lubfy') return say(
    'Kwenye LubFy, mteja anaweza kuona muda uliobaki kwenye ukurasa wa Wi-Fi baada ya kuunganishwa. Sijathibitisha kuwa SMS hutumwa moja kwa moja muda unapoisha.',
    'In LubFy, customers can see the remaining time on the Wi-Fi portal after connecting. I can’t confirm that an SMS is sent automatically when the session ends.');
  return say('Unaulizia arifa za kuisha kwa kifurushi kwenye WoteFy au LubFy?',
    'Are you asking about session expiry notifications in WoteFy or LubFy?');
}


function ipScopePrompt(say: Say) {
  return say(
    'Simu inakwama kupata anwani ya IP kabla ya kufika kwenye ukurasa wa malipo. Subiri kujaribu kulipa tena. Ukiwa hapo hapo, simu nyingine inaunganishwa na Wi-Fi hiyo na kufungua ukurasa wa kuingia?',
    'Your phone is getting stuck while requesting an IP address, before the payment page. Hold off on paying again. Can another phone in the same spot join that Wi-Fi and open the sign-in page?');
}

export function ipScopeReply(text: string, prompt: string | undefined, say: Say) {
  if (!prompt || ![ipScopePrompt(sw => sw), ipScopePrompt((_, en) => en)].includes(prompt)) return;
  const line = text.trim().replace(/[!. ]+$/, '');
  const isolated = /^(?:yes|yeah|ndiyo|ndio|yep)(?: mkuu| boss)?$|^(?:(?:yes|yeah|ndiyo|ndio)[, ]+)?(?:(?:other phones|another phone|the other phone) (?:connects?|works?)(?: fine)?|simu (?:nyingine|zingine) (?:zina|ina)(?:kubali|unganika|connect|fanya kazi)(?: vizuri)?)$/i.test(line);
  if (isolated) return say(
    'Kwa kuwa simu nyingine inaunganishwa, angalia mipangilio ya IP ya Wi-Fi hiyo kwenye simu inayokwama. Bila kubadili chochote, inaonyesha Automatic (DHCP) au Static?',
    'Since another phone connects, check the IP settings for that Wi-Fi on the affected phone. Without changing anything, does it show Automatic (DHCP) or Static?');
  if (/^(?:no|nope|hapana)(?: mkuu| boss)?$|^(?:(?:no|hapana)[, ]+)?(?:simu (?:zote|nyingine pia) (?:zinagoma|hazipati ip|haziunganishwi)|(?:all|both) phones (?:fail|are stuck)|other phones (?:fail|don.t connect)(?: too)?)$/i.test(line)) return say(
    'Tuangalie kama tatizo ni la mtandao huo. Simu nyingine pia inakwama kupata IP, au inaunganishwa lakini ukurasa wa kuingia haufunguki?',
    'Let’s narrow down where the other phone stops. Is it also stuck getting an IP address, or does it connect but fail to open the sign-in page?');
}

export function joinObservation(text: string, support: Intake | undefined, say: Say) {
  if (!support || support.waitingFor !== 'check' || symptomOf(support.problem ?? '') !== 'wifi_join') return;
  const scope = ipScopeReply(text, support.checkInstruction, say);
  if (scope) return {body:scope, support:{...support,checkInstruction:scope}};
  const line = text.trim().replace(/[.! ]+$/, '');
  if (/^(?:connected[, :–-]+(?:but )?not secure|imeunganishwa[ ,]+(?:lakini )?si salama)$/i.test(line)) {
    const body = say('Simu inaonyesha imeunganishwa. Unaona “Not secure” kwenye mipangilio ya Wi-Fi au kwenye browser unapofungua ukurasa wa vocha?',
      'The phone shows it is connected. Where do you see “Not secure”, in Wi-Fi settings or in the browser when opening the voucher page?');
    return {body, support:{...support,connectionWarning:true as const,checkInstruction:body}};
  }
  if (/^(?:ok(?:ay)?[, ]+i will(?: try| check)?|nitajaribu|ngoja niangalie)$/i.test(line)) {
    return {body:say('Sawa, ukishajaribu niambie kilichoonekana kwenye simu.', 'Okay, let me know what the phone shows when you check.'),support};
  }
  if (!support.connectionWarning) return;
  if (symptomOf(line) === 'wifi_join' && /\b(?:simu? za mkopo|baadhi ya simu|some phones|financed phones)\b/i.test(line)) {
    const body = say('Tulinganishe simu moja inayokwama na inayofanya kazi kwenye Wi-Fi hiyo hiyo. Zote zinaonyesha “Not secure”, au ni ile inayokwama tu?',
      'Compare one affected phone with a working phone on the same Wi-Fi. Do both show “Not secure”, or only the affected one?');
    if (body !== support.checkInstruction) return {body,support:{...support,checkInstruction:body}};
  }
  const browser = /^(?:(?:kwenye|in|on|the) )*(?:browser|chrome|safari|kivinjari|voucher page|ukurasa wa vocha)$/i.test(line);
  const settings = /^(?:(?:kwenye|in|on|the) )*(?:wi[ -]?fi(?: settings)?|settings|mipangilio(?: ya wi[ -]?fi)?)$/i.test(line);
  if (!browser && !settings) return;
  const body = browser
    ? say('Usiingize vocha au taarifa za akaunti kwenye ukurasa wenye onyo. Onyo hilo linaonekana kwenye simu nyingine kwenye Wi-Fi hiyo pia?',
      'Do not enter a voucher or account details on the page with the warning. Does another phone on the same Wi-Fi show the same warning?')
    : say('Hilo ni onyo kwenye orodha ya Wi-Fi. Simu ikishaunganishwa, ukurasa wa kuingia unafunguka au unabaki ukisubiri?',
      'That warning is in the Wi-Fi list. After the phone connects, does the sign-in page open or does it keep loading?');
  return {body,support:{...support,connectionWarning:undefined,checkInstruction:body,
    problem:support.problem + (browser ? ' · Not secure (browser)' : ' · Not secure (Wi-Fi)')}};
}

export function asksDirectCall(text:string) {
  return /\b(?:kuongea|kuzungumza|niongee|tuongee|kuwasiliana)\b/i.test(text) &&
    /\b(?:nanyinyi|nanyi|watoa huduma|nawatoa huduma|nawasaidizi|support|timu yenu|mhudumu)\b/i.test(text) &&
    /\b(?:mawasiliano|moja kwa\s*moja|nipige|simu|namba)\b/i.test(text) &&
    !/\b(?:kubadili|kubadilisha|portal|kuweka|wateja wangu)\b/i.test(text);
}
