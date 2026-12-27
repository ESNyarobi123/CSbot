import { messageLanguage } from './customer-text.js';
import { config } from './config.js';
import { documentJson } from './pos.js';
import { z } from 'zod';
import { log } from './db.js';
import { JWT } from 'google-auth-library';

/**
 * A voice note is a first-class customer message in this market. WhatsApp sends
 * it as an OGG/Opus file, so the bytes are stored like any other attachment and
 * the words are recovered here before the conversation engine sees the turn.
 */
export const maxAudioBytes = 16 * 1024 * 1024;

const allowed = new Set([
  'audio/ogg', 'audio/opus', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr', 'audio/wav', 'audio/webm',
]);

/** The base type without WhatsApp's `; codecs=opus` parameter. */
export function audioType(mimetype: string) {
  return mimetype.split(';')[0].trim().toLowerCase();
}

export function audioAllowed(mimetype: string, bytes: number) {
  const type = audioType(mimetype);
  return allowed.has(type) && bytes > 0 && bytes <= maxAudioBytes;
}

/** A placeholder body means "a voice note arrived and nothing has read it yet". */
export function pendingVoice(body: string) {
  return /^\[WhatsApp (?:audio|voice note)\]$/i.test(body.trim());
}

type VoiceHistory = readonly { direction: string; actor?: string; body: string }[];

export function asksAboutUnreadVoice(text: string, history: VoiceHistory) {
  const question = text.trim().replace(/\s+/g, ' ');
  const asking = /^(?:(?:yani|yaani|kwahiyo|kwahy|kwa hiyo|so)\s+)?(?:tatizo|shida)\s+(?:(?:ni|ndio|ndo)\s+)?(?:lipi?|ipi|gani|nini)(?:\s+(?:hapo|sasa?|sas|mkuu|kaka))*[.!? ]*$/i.test(question) ||
    /^(?:what(?:'s| is) (?:the )?(?:issue|problem)|why (?:couldn.t|can.t|didn.t) you (?:hear|read|listen to) (?:my|the) (?:audio|voice note))(?: (?:there|then))?[.!? ]*$/i.test(question) ||
    /^(?:kwanini|mbona|mbn)\s+(?:huja(?:sikiliza|soma)|hujai(?:sikiliza|soma)|hu(?:wezi|jaweza) ku(?:sikiliza|soma))\s+(?:sauti|voice note|audio)\b/i.test(question) ||
    /^(?:mbona|mbn)\s+(?:kimya|kmy)(?:\s+(?:sasa|sas|mkuu))?[.!? ]*$/i.test(question);
  if (!asking) return false;
  // A human reply or a newer answer about a different topic ends the voice-note context.
  const recent = history.slice(-10);
  const replies = recent.filter(line => line.direction === 'outbound');
  const last = replies.at(-1);
  if (!last || last.actor === 'admin') return false;
  const voiceReply = /^(?:Nimepokea voice note yako\.|Voice note yako ipo kwenye Inbox|Bado sijapata maneno ya voice note|I received your voice note|Your voice note is in the team.s Inbox|I don.t have the words from your voice note yet)/i;
  if (voiceReply.test(last.body)) return true;
  if (!/^(?:Nimeongeza picha kwenye kesi yako|I.ve added the screenshot to your case)/i.test(last.body)) return false;
  const previous = replies.at(-2);
  return Boolean(previous && previous.actor !== 'admin' && voiceReply.test(previous.body));
}

const heard = z.object({ text: z.string() });
let retryAfter = 0;
let googleAuth: JWT | undefined;

async function transcribeSwahili(audio: { mimetype: string; bytes: Buffer }) {
  const raw = config.GOOGLE_SPEECH_CREDENTIALS;
  const type = audioType(audio.mimetype);
  if (!raw || !['audio/ogg', 'audio/wav'].includes(type) || audio.bytes.length > 7 * 1024 * 1024) return;
  try {
    if (!googleAuth) {
      const account = z.object({ type: z.literal('service_account'), client_email: z.email(),
        private_key: z.string().min(1) }).parse(JSON.parse(raw));
      googleAuth = new JWT({ email: account.client_email, key: account.private_key,
        scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
    }
    const token = (await googleAuth.getAccessToken()).token;
    if (!token) return;
    const response = await fetch('https://speech.googleapis.com/v1/speech:recognize', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({
        config: { languageCode: 'sw-TZ', alternativeLanguageCodes: ['en-US'], model: 'command_and_search',
          ...(type === 'audio/ogg' ? { encoding: 'OGG_OPUS', sampleRateHertz: 48000 } : {}) },
        audio: { content: audio.bytes.toString('base64') },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      log.warn({ status: response.status }, 'Google Speech could not transcribe a voice note');
      return;
    }
    const result = z.object({ results: z.array(z.object({
      alternatives: z.array(z.object({ transcript: z.string() })),
    })).default([]) }).parse(await documentJson(response));
    const text = result.results.map(item => item.alternatives[0]?.transcript ?? '')
      .join(' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
    return text ? { text } : undefined;
  } catch (error) {
    log.warn({ code: (error as Error).name }, 'Google Speech transcription was unavailable');
  }
}

// A previous English greeting does not establish the language of the next
// recording. The English ASR endpoint can return fluent unrelated text.
export function usableEnglishTranscript(text: string) {
  if (!/[a-z]{2}/i.test(text) || /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text)) return false;
  const language = messageLanguage(text);
  if (language) return language === 'en';
  return /\b(?:yes|no|okay|help|router|wi[ -]?fi|vouchers?|packages?|payments?|internet|hotspot|billing|access point|connection|network|offline|connected|wotefy|lubfy)\b/i.test(text);
}

export async function transcribe(
  audio: { mimetype: string; bytes: Buffer }, language?: 'sw' | 'en',
): Promise<{ text: string } | undefined> {
  if (!audioAllowed(audio.mimetype, audio.bytes.length)) return;
  if (language !== 'en') return transcribeSwahili(audio);
  const key = config.DEEPSEEK_API_KEY;
  const type = audioType(audio.mimetype);
  if (!key || Date.now() < retryAfter ||
      !['audio/ogg', 'audio/wav'].includes(type) || !audio.bytes.length || audio.bytes.length > 8 * 1024 * 1024) return;

  try {
    const form = new FormData();
    const extension = type === 'audio/ogg' ? 'ogg' : 'wav';
    form.set('file', new Blob([new Uint8Array(audio.bytes)], { type }), `voice.${extension}`);
    const response = await fetch('https://api.deepseek.com/v1/tools/asr', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { authorization: 'Bearer ' + key }, body: form,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429 || response.status === 503) retryAfter = Date.now() + 30_000;
      log.warn({ status: response.status }, 'DeepSeek speech recognition returned an error');
      return;
    }
    const text = heard.parse(await documentJson(response)).text.replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!usableEnglishTranscript(text)) {
      log.warn('English voice transcript could not be verified');
      return;
    }
    return { text };
  } catch (error) {
    log.warn({ code: (error as Error).name }, 'DeepSeek speech recognition was unavailable');
  }
}
