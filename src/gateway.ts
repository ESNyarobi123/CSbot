import {groupMemory} from './group-learning.js';
import { setTimeout as sleep } from 'node:timers/promises';
import makeWASocket, { Browsers, DisconnectReason, downloadContentFromMessage, fetchLatestWaWebVersion, isLidUser, isPnUser,
  jidNormalizedUser, normalizeMessageContent, proto, type WAMessage } from 'baileys';
import { understandImage } from './brain.js';
import { config, sessionKey } from './config.js';
import { shop } from './csolution-pos.js';
import { db, log, row, transaction } from './db.js';
import { readLabel } from './product-photo.js';
import { localControllerDiagnostic, groupReviewExcerpts, groupConnectionStatus, groupScreenAllowed, groupScreenIssue, botDiscussionText, discussionText, GroupDiscussion, groupHelp, groupImageHelp, publicGroupText, type GroupPlatform } from './group-help.js';
import { beat } from './heartbeat.js';
import { isAlertGroupJid, isIgnoredJid, pairingNumber } from './jid.js';
import { downloadImage, maxImageBytes } from './media.js';
import { audioType, maxAudioBytes, transcribe } from './voice.js';
import { blockedLinkStates, canRetryBadSession, codeRequestMs, qrLifetimeMs } from './pairing.js';
import { seal } from './secrets.js';
import { protectSignalLogs } from './signal-log.js';
import { copyInvoiceToAdmins, customerOptedOut, ingest, phoneOf } from './store.js';
import { whatsappAuth } from './whatsapp-auth.js';
import { customerMessageContent, emptyWhatsAppRichMessage, supportMessageContext, taggedSupportConversation, whatsappMessageText } from './whatsapp-message.js';
import { classifyWhatsAppUpsert, reconnectWindow } from './whatsapp-upsert.js';

interface Account {
  id: string;
  phone: string | null;
  mode: 'mock' | 'baileys';
  status: string;
  session_version: number;
  last_whatsapp_online_at: Date | null;
  pairing_phone: string | null;
  pending_pairing_id: string | null;
  alert_groups_requested_at: Date | null;
  alert_groups_checked_at: Date | null;
  alert_group_jids: string[];
  help_groups: Record<string, GroupPlatform>;
}
type Socket = ReturnType<typeof makeWASocket>;

let webVersion: Awaited<ReturnType<typeof fetchLatestWaWebVersion>>['version'] | undefined;
let nextVersionCheck = 0;
let versionRequest: Promise<void> | undefined;

async function whatsappWebVersion() {
  if (!versionRequest && Date.now() >= nextVersionCheck) {
    versionRequest = (async () => {
      const latest = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(8000) });
      nextVersionCheck = Date.now() + (latest.isLatest ? 5 * 60_000 : 60_000);
      if (latest.isLatest) {
        if (latest.version.join('.') !== webVersion?.join('.')) {
          log.info({ webVersion: latest.version.join('.') }, 'Resolved WhatsApp Web version');
        }
        webVersion = latest.version;
      }
    })().finally(() => { versionRequest = undefined; });
  }
  await versionRequest;
  return webVersion;
}

interface Outbound {
  id: string;
  conversation_id: string;
  jid: string;
  origin: 'bot' | 'handoff' | 'admin' | 'alert';
  body: string;
  image_url: string | null;
  reply_anchor_id: string | null;
  document_id: string | null;
  document_name: string | null;
  document_hash: string | null;
  provider_id: string;
  request_key: string | null;
}

class Session {
  private socket?: Socket;
  private open = false;
  private stopped = false;
  private connecting = false;
  private pendingSend?: Promise<void>;
  private presenceBusy = false;
  private requestedCode?: string;
  private qrOffered = false;
  private verifying = false;
  private eventChain = Promise.resolve();
  private helpGroupChain = Promise.resolve();
  private helpDiscussions = new Map<string, { platform: GroupPlatform; discussion: GroupDiscussion }>();
  private historyJobs = new Set<Promise<void>>();
  private reconnectAt = 0;
  private failures = 0;
  private blocked = false;
  private lastBadSessionRetryAt?: number;
  private disconnectedAt?: number;
  private checkpointAfter = 0;
  private groupRead?: Promise<void>;

  constructor(public account: Account) {
    this.blocked = blockedLinkStates.includes(account.status);
    if (account.mode === 'baileys' && !this.blocked) {
      this.disconnectedAt = reconnectWindow(account.last_whatsapp_online_at?.getTime(), Date.now())?.from;
      if (this.disconnectedAt !== undefined) log.info({ account: account.id }, 'Restored WhatsApp reconnect checkpoint');
    }
  }

  canCheckpoint(now: number) {
    return this.account.mode === 'baileys' && this.open && now >= this.checkpointAfter;
  }

  /** The gateway re-reads accounts every tick so a pairing request is picked up without a restart. */
  update(account: Account) {
    this.account = account;
    for (const [jid, state] of this.helpDiscussions) {
      if (account.help_groups[jid] !== state.platform) this.helpDiscussions.delete(jid);
    }
  }

  private async status(status: string, qr?: string) {
    const { id, session_version: version } = this.account;
    await db.query(`UPDATE accounts SET status=$3,qr=$4,
      qr_at=CASE WHEN $4::text IS NOT NULL THEN now() ELSE NULL END
      WHERE id=$1 AND session_version=$2 AND enabled`,
    [id, version, status, qr ? seal(qr, `qr:${id}:${version}`) : null]);
  }

  private retry(immediate = false) {
    this.open = false;
    if (immediate) {
      // restartRequired is routine: WhatsApp asks every client to reopen after pairing or a session change.
      this.reconnectAt = 0;
      return;
    }
    this.failures += 1;
    this.reconnectAt = Date.now() + Math.min(60000, 1000 * 2 ** Math.min(this.failures, 6));
  }

  private onEvent(work: () => Promise<void>, helpGroup = false) {
    const chain = helpGroup ? 'helpGroupChain' : 'eventChain';
    this[chain] = this[chain].then(async () => {
      if (this.stopped) return;
      for (let attempt = 1; ; attempt += 1) {
        try { await work(); return; } catch (error) {
          if (attempt >= 4 || this.stopped) {
            log.error({ account: this.account.id, code: (error as Error).name }, 'WhatsApp event could not be saved');
            return;
          }
          await sleep(1000 * attempt);
        }
      }
    });
  }

  private async consume(socket: Socket, message: WAMessage, historical: boolean, recovered = false, receivedAt = Date.now()) {
    const actual = socket.user?.id && phoneOf(jidNormalizedUser(socket.user.id));
    // Before a QR link completes the account has no number yet; consume adopts it on connect.
    if (this.account.phone && actual !== this.account.phone) return;
    const rawJid = message.key.remoteJid;
    const id = message.key.id;
    if (rawJid && id && isAlertGroupJid(rawJid)) {
      const platform = this.account.help_groups[rawJid];
      if (platform && !historical && !recovered) {
        log.info({ account: this.account.id, platform, fromMe: Boolean(message.key.fromMe),
          hasContent: Boolean(message.message) }, 'WhatsApp help group message received');
      }
      if (historical || message.key.fromMe) return;
      if (this.account.alert_group_jids.includes(rawJid)) {
        if (!recovered) await this.consumeAlertGroupReply(socket, message, rawJid, id);
      } else if (platform) {
        await this.consumeHelpGroupQuestion(socket, message, rawJid, id, platform, receivedAt, recovered);
      }
      return;
    }
    if (!rawJid || !id || isIgnoredJid(rawJid) || (!isPnUser(rawJid) && !isLidUser(rawJid))) return;
    const stub = message.messageStubType;
    const missed = stub === proto.WebMessageInfo.StubType.CALL_MISSED_VOICE ||
      stub === proto.WebMessageInfo.StubType.CALL_MISSED_VIDEO;
    if (missed) {
      const occurredAt = new Date(Number(message.messageTimestamp) * 1000);
      if (historical || message.key.fromMe || !Number.isFinite(occurredAt.getTime()) ||
        Math.abs(Date.now() - occurredAt.getTime()) > 120_000) return;
      await ingest({ accountId: this.account.id, providerId: id, jid: jidNormalizedUser(rawJid),
        alternateJid: message.key.remoteJidAlt ?? undefined, kind: 'missed_call',
        body: stub === proto.WebMessageInfo.StubType.CALL_MISSED_VIDEO ? '[Missed WhatsApp video call]' : '[Missed WhatsApp voice call]',
        occurredAt, sessionVersion: this.account.session_version });
      return;
    }
    const content = customerMessageContent(message.message);
    if (!content || content.protocolMessage || content.reactionMessage || content.senderKeyDistributionMessage) {
      if (!historical && !message.key.fromMe) {
        log.info({ account: this.account.id,
          reason: content?.protocolMessage ? 'protocol' : content?.reactionMessage ? 'reaction'
            : content?.senderKeyDistributionMessage ? 'sender_key' : 'empty' }, 'WhatsApp event has no customer turn');
      }
      return;
    }
    const text = whatsappMessageText(content);
    const key = Object.keys(content).find(value => value.endsWith('Message')) ?? 'text';
    const rawKind = key.replace(/Message$/, '');
    const isRichMessage = emptyWhatsAppRichMessage(`[WhatsApp ${rawKind}]`);
    if (isRichMessage && !text) {
      if (!historical && !message.key.fromMe) log.info({ account: this.account.id, reason: 'rich_message_without_visible_text' },
        'WhatsApp event has no customer turn');
      return;
    }
    const kind = content.conversation || content.extendedTextMessage || isRichMessage ? 'text' : rawKind;
    const jid = jidNormalizedUser(rawJid);
    const alt = message.key.remoteJidAlt ??
      (isLidUser(jid) ? await socket.signalRepository.lidMapping.getPNForLID(jid) : undefined);
    const timestamp = Number(message.messageTimestamp ?? 0);
    const image = !historical && !message.key.fromMe && content.imageMessage
      ? await this.readImage(content.imageMessage) : undefined;
    // A voice note carries the question itself, so its bytes are kept for the worker.
    const voice = !historical && !message.key.fromMe && content.audioMessage
      ? await this.readMedia(content.audioMessage, 'audio') : undefined;
    const conversationId = await ingest({
      image,
      audio: voice,
      accountId: this.account.id, providerId: id, jid,
      alternateJid: alt && (isPnUser(alt) || isLidUser(alt)) ? jidNormalizedUser(alt) : undefined,
      name: message.key.fromMe ? undefined : message.pushName?.slice(0, 100) ?? undefined,
      body: text?.slice(0, 3500) || `[WhatsApp ${kind}]`, kind,
      occurredAt: timestamp > 0 && timestamp < 4102444800 ? new Date(timestamp * 1000) : new Date(),
      fromMe: Boolean(message.key.fromMe), historical, recovered, sessionVersion: this.account.session_version,
      quotedProviderId: content.extendedTextMessage?.contextInfo?.stanzaId ?? undefined,
    });
    if (!conversationId || historical || message.key.fromMe) return;
    // Blue ticks tell the customer that CSbot has received the message.
    await socket.readMessages([message.key]).catch(() => undefined);
  }

  private async consumeHelpGroupQuestion(socket: Socket, message: WAMessage, jid: string, id: string, platform: GroupPlatform, receivedAt: number, recovered: boolean) {
    const elapsed = receivedAt - Number(message.messageTimestamp) * 1000;
    const skip = (reason: string) => log.info({ account: this.account.id, platform, reason },
      'WhatsApp help group message skipped');
    if (!Number.isFinite(elapsed) || elapsed < -30_000 || (!recovered && elapsed > 300_000)) return skip('timestamp_outside_live_window');
    const content = customerMessageContent(message.message);
    const imageMessage = content?.imageMessage;
    const audioMessage = content?.audioMessage;
    if (!content || content.protocolMessage || content.reactionMessage || content.senderKeyDistributionMessage) {
      return skip('non_conversation_event');
    }
    const body = whatsappMessageText(content) ?? '';
    const context = (content.extendedTextMessage ?? imageMessage ?? audioMessage ?? content.videoMessage ??
      content.documentMessage ?? content.buttonsResponseMessage ?? content.templateButtonReplyMessage ??
      content.listResponseMessage ?? content.interactiveResponseMessage)?.contextInfo;
    const self = [socket.user?.id, socket.user?.lid, socket.user?.phoneNumber,
      this.account.phone ? this.account.phone + '@s.whatsapp.net' : undefined];
    const isSelf = (target: string) => self.some(user => user && jidNormalizedUser(user) === jidNormalizedUser(target));
    const quotedId = context?.remoteJid && context.remoteJid !== jid ? undefined : context?.stanzaId ?? undefined;
    const quotedParticipant = context?.participant;
    const quotedPhone = quotedId && quotedParticipant && !isSelf(quotedParticipant) && isLidUser(quotedParticipant)
      ? await socket.signalRepository.lidMapping.getPNForLID(jidNormalizedUser(quotedParticipant)).catch(() => undefined)
      : undefined;
    const quotedBot = Boolean(quotedId && quotedParticipant &&
      (isSelf(quotedParticipant) || (quotedPhone && isSelf(quotedPhone))));
    const caption = body.replace(/(^|\s)@\d+\b/g, '$1').trim();
    if (!publicGroupText(caption)) return skip('private_content');
    let state = this.helpDiscussions.get(jid);
    if (!state || state.platform !== platform) {
      state = { platform, discussion: new GroupDiscussion(platform,groupMemory(this.account.id,jid,platform)) };
      this.helpDiscussions.set(jid, state);
    }
    let quotedExcerpt: string | undefined;
    if (quotedId && context?.quotedMessage) {
      const quoted = normalizeMessageContent(context.quotedMessage);
      const quotedText = quoted && whatsappMessageText(quoted);
      if (quotedText) {
        quotedExcerpt = quotedBot ? botDiscussionText(quotedText) : discussionText(quotedText);
        if (quotedBot) state.discussion.restoreBotQuote(quotedId, quotedText, receivedAt);
        else state.discussion.restoreQuote(quotedId, quotedText, receivedAt, quotedParticipant || quotedId);
      }
    }
    const replyToBot = quotedBot || state.discussion.isBotReply(quotedId, receivedAt);
    if (recovered && elapsed > 120_000 && !replyToBot) return skip('recovered_without_bot_quote');
    const addressedBot = replyToBot || (context?.mentionedJid?.some(isSelf) ?? false);
    const turn = { id, member: message.key.participantAlt ?? message.key.participant ?? id,
      text: body, seenAt: Date.now() };
    let text: string | undefined;
    let imageSkip = 'image_without_supported_topic';
    let omitQuote = false;
    if (imageMessage) {
      const image = await this.readImage(imageMessage);
      let ocrFailed = false;
      const raw = image ? await readLabel(image.bytes).catch(() => { ocrFailed = true; return ''; }) : '';
      if (!groupScreenAllowed(raw, platform, caption)) {
        text = localControllerDiagnostic(raw, caption, platform);
        if (!text) return skip('excluded_screen');
        omitQuote = true;
        turn.text = 'Lost connection to Omada Controller';
        quotedExcerpt = undefined;
      } else {
        text = groupConnectionStatus(raw, caption, platform);
      }
      if (text && !caption) turn.text = text.includes('mawasiliano na Omada Controller') ? 'Lost connection to Omada Controller' : text.includes('TZS') ? 'Malipo yanaanzia ' + text.match(/TZS [0-9,]+/)?.[0] : 'Connected / Pending';
      const issue = !text && groupScreenIssue(raw, platform);
      if (issue) {
        turn.text = caption || issue;
        text = issue === 'Login failed' ? groupImageHelp({kind:'error',confidence:1,summary:'',brand:'',model:'',screenProblem:'login_error'}, caption, platform)
          : groupHelp(issue, platform, addressedBot);
      }
      const seen = !text && image && await understandImage({ mimetype: image.mimetype, base64: image.bytes.toString('base64') });
      if (!image) imageSkip = 'image_download_unavailable';
      else if (!text && !seen) imageSkip = ocrFailed ? 'image_ocr_failed_no_classification'
        : raw.trim() ? 'image_text_unmatched_no_classification' : 'image_no_text_no_classification';
      else if (seen && seen.confidence < 0.75) imageSkip = 'image_low_confidence';
      if (seen) {
        text = groupImageHelp(seen, caption, platform);
        // Retain only a verified category for follow-ups, never the model's summary.
        if (text && !caption) turn.text = seen.screenProblem!.replaceAll('_', ' ');
      }
      if (!text) text = groupHelp(body, platform, addressedBot);
    } else if (audioMessage) {
      const audio = await this.readMedia(audioMessage, 'audio');
      const heard = audio && await transcribe(audio, config.GOOGLE_SPEECH_CREDENTIALS ? 'sw' : 'en');
      if (heard && /[a-z]{2}/i.test(heard.text) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(heard.text)) {
        if (!discussionText(heard.text)) return skip('private_voice');
        turn.text = heard.text;
        text = groupHelp(heard.text, platform, addressedBot);
      } else {
        text = state.discussion.unclearMedia(turn, 'audio', quotedId, addressedBot);
      }
    } else {
      text = groupHelp(body, platform, addressedBot);
    }
    if (!imageMessage && !audioMessage && (replyToBot || (!quotedId && !recovered && !context?.mentionedJid?.length)) &&
        await state.discussion.confirmResolution(turn,quotedId).catch(error=>{
          log.warn({code:(error as Error).name}, 'Group confirmation unavailable');
          return false;
        })) return skip('confirmed_resolution');
    if (state.discussion.isPeerAdvice(turn, quotedId, addressedBot)) {
      state.discussion.record(turn);
      return skip('peer_advice');
    }
    if (!imageMessage && !quotedId && !addressedBot && state.discussion.recentlyAnswered(turn)) {
      return skip('recently_answered_repeat');
    }
    if (!text) text = await state.discussion.suggest(turn, quotedId, addressedBot);
    if (!text && imageMessage) text = state.discussion.unclearMedia(turn, 'image', quotedId, addressedBot);
    state.discussion.record(turn);
    if (!text) {
      const reason = quotedId && !replyToBot ? 'quoted_message_without_supported_contribution'
        : turn.text ? replyToBot ? 'no_supported_bot_follow_up' : 'no_supported_contribution'
        : audioMessage ? 'voice_not_transcribed' : imageMessage ? imageSkip : 'no_readable_content';
      const review = groupReviewExcerpts(turn.text, quotedExcerpt);
      log.info({ account: this.account.id, platform, reason, ...review, replyToBot }, 'WhatsApp help group message skipped');
      if (reason !== 'no_readable_content') {
        await db.query(`INSERT INTO whatsapp_group_review_skips
          (account_id,group_jid,inbound_id,platform,kind,reason,addressed_bot,question_excerpt,quoted_excerpt)
          SELECT id,$2,$3,$4,$5,$6,$7,$8,$9 FROM accounts
          WHERE id=$1 AND session_version=$10 AND enabled AND help_groups->>$2=$4
            AND NOT ($2=ANY(alert_group_jids))
          ON CONFLICT DO NOTHING`, [this.account.id,jid,id,platform,imageMessage ? 'image' : audioMessage ? 'audio' : 'text',
            reason,addressedBot,review.questionExcerpt,review.quotedExcerpt,this.account.session_version])
          .catch(error => log.warn({ code: (error as Error).name }, 'Group skip review unavailable'));
      }
      return;
    }
    if (this.stopped || this.socket !== socket || Date.now() - receivedAt > 120_000) return skip('processing_window_closed');

    const { rowCount } = await db.query(`INSERT INTO whatsapp_group_answers (account_id,group_jid,inbound_id)
      SELECT id,$2,$3 FROM accounts
      WHERE id=$1 AND session_version=$4 AND enabled AND help_groups->>$2=$5
        AND NOT ($2=ANY(alert_group_jids))
      ON CONFLICT DO NOTHING`, [this.account.id, jid, id, this.account.session_version, platform]);
    if (!rowCount) return skip('already_claimed_or_group_disabled');
    try {
      const sent = await socket.sendMessage(jid, { text }, omitQuote ? {} : { quoted: message });
      if (sent?.key.id) {
        state.discussion.record({ id: sent.key.id, member: 'bot', text, seenAt: Date.now(), bot: true, replyingTo: turn.member });
        await db.query(`UPDATE whatsapp_group_answers SET sent_at=now(),kind=$4,
          question_excerpt=$5,answer_excerpt=$6,quoted_excerpt=$7
          WHERE account_id=$1 AND group_jid=$2 AND inbound_id=$3`,
        [this.account.id, jid, id, imageMessage ? 'image' : audioMessage ? 'audio' : 'text',
          discussionText(turn.text), botDiscussionText(text), quotedExcerpt]);
        log.info({ account: this.account.id, platform, replyToBot }, 'WhatsApp help group reply sent');
      }
    } catch (error) {
      // A transport failure can occur after delivery, so keep the claim to avoid duplicate replies.
      log.warn({ account: this.account.id, code: (error as Error).name }, 'WhatsApp help group reply could not be confirmed');
    }
  }

  private async consumeAlertGroupReply(socket: Socket, message: WAMessage, groupJid: string, providerId: string) {
    const participant = message.key.participant;
    const reply = supportMessageContext(customerMessageContent(message.message));
    const image = reply?.image;
    const elapsed = Date.now() - Number(message.messageTimestamp) * 1000;
    if (!participant || (!isPnUser(participant) && !isLidUser(participant)) ||
        !reply || (!reply.body && !image) || (reply.context.remoteJid && reply.context.remoteJid !== groupJid) ||
        !Number.isFinite(elapsed) || elapsed < -30_000 || elapsed > 10 * 60_000) return;
    const self = [socket.user?.id, socket.user?.lid, socket.user?.phoneNumber,
      this.account.phone ? this.account.phone + '@s.whatsapp.net' : undefined]
      .filter((jid): jid is string => Boolean(jid)).map(jid => jidNormalizedUser(jid));
    const tagged = reply.context.stanzaId ? undefined : taggedSupportConversation(reply.body,
      reply.context.mentionedJid?.some(jid => self.includes(jidNormalizedUser(jid))) ?? false);
    if (!reply.context.stanzaId && !tagged) return;
    const jid = jidNormalizedUser(participant);
    const alternate = isLidUser(jid) && (message.key.participantAlt ||
      await socket.signalRepository.lidMapping.getPNForLID(jid));
    await ingest({
      accountId: this.account.id, sessionVersion: this.account.session_version,
      groupJid, providerId, jid, alternateJid: alternate && isPnUser(alternate) ? jidNormalizedUser(alternate) : undefined,
      body: (tagged?.body ?? reply.body).slice(0, 3500), kind: image ? 'image' : 'text',
      occurredAt: new Date(Number(message.messageTimestamp) * 1000), quotedProviderId: reply.context.stanzaId ?? undefined,
      taggedConversationId: tagged?.conversationId,
      fetchSupportImage: image ? () => this.readImage(image) : undefined,
    });
  }

  private async readImage(image: proto.Message.IImageMessage) {
    if (!image?.mimetype || !/^image\/(?:jpeg|png|webp)$/.test(image.mimetype)) return;
    return this.readMedia(image, 'image');
  }

  /**
   * Download an attachment under a size cap. A voice note is what a customer
   * actually said, so it is fetched the same way a photo is.
   */
  private async readMedia(
    attachment: proto.Message.IImageMessage | proto.Message.IAudioMessage, kind: 'image' | 'audio',
  ) {
    const { mimetype } = attachment;
    const stated = Number(attachment.fileLength ?? 0);
    if (!mimetype) return;
    if (kind === 'image' && stated > maxImageBytes) return;
    if (kind === 'audio' && stated > maxAudioBytes) return;
    try {
      const stream = await downloadContentFromMessage(attachment, kind,
        { options: { signal: AbortSignal.timeout(8000) } });
      const chunks: Buffer[] = [];
      const limit = kind === 'image' ? maxImageBytes : maxAudioBytes;
      let size = 0;
      for await (const chunk of stream) {
        size += Buffer.byteLength(chunk);
        if (size > limit) {
          await stream.destroy?.();
          return;
        }
        chunks.push(Buffer.from(chunk));
      }
      if (!chunks.length) return;
      const bytes = Buffer.concat(chunks);
      return { bytes, mimetype: kind === 'image' ? mimetype : audioType(mimetype) };
    } catch (error) {
      log.warn({ account: this.account.id, kind, code: (error as Error).name }, 'Inbound media could not be stored');
    }
  }

  private async pumpPresence() {
    if (!this.open || this.stopped) return;
    // Drain ephemeral typing signals even for mock accounts so the table never grows without a socket.
    const signals = await db.query<{ jid: string; kind: 'composing' | 'paused' }>(
      `DELETE FROM gateway_signals WHERE id IN (
        SELECT id FROM gateway_signals WHERE account_id=$1 ORDER BY id LIMIT 25) RETURNING jid,kind`,
      [this.account.id]);
    if (this.account.mode !== 'baileys' || !this.socket) return;
    for (const signal of signals.rows) {
      await this.socket.sendPresenceUpdate(signal.kind, signal.jid).catch(() => undefined);
    }
  }

  private async requestPairing(socket: Socket, phone: string, requestId: string) {
    const { id, session_version: version } = this.account;
    try {
      const code = await socket.requestPairingCode(pairingNumber(phone));
      await db.query(`UPDATE accounts SET pairing_code=$3,pairing_code_at=now()
        WHERE id=$1 AND session_version=$2 AND enabled AND pairing_request_id=$4
          AND pairing_requested_at > now()-($5::int * interval '1 ms')`,
      [id, version, seal(code, `pairing:${id}:${version}`), requestId, codeRequestMs]);
    } catch (error) {
      await db.query(`UPDATE accounts SET pairing_error=true
        WHERE id=$1 AND session_version=$2 AND pairing_request_id=$3`, [id, version, requestId]);
      log.warn({ account: id, code: (error as Error).name }, 'Pairing code request failed');
    }
  }

  /** Delivery and read receipts arrive as messages.update; they never contain message content. */
  private async acknowledge(providerId: string, status: number) {
    if (status < proto.WebMessageInfo.Status.DELIVERY_ACK) return;
    await db.query(`UPDATE outbound SET delivered_at=COALESCE(delivered_at,now()),
      read_at=CASE WHEN $3::int >= 4 THEN COALESCE(read_at,now()) ELSE read_at END
      WHERE account_id=$1 AND provider_id=$2`, [this.account.id, providerId, status]);
  }

  async tick() {
    if (this.stopped || this.blocked) return;
    if (this.account.mode === 'mock' && !this.open) {
      if (!config.ALLOW_MOCK) return;
      await this.status('mock');
      this.open = true;
    }
    if (this.open && !this.pendingSend) {
      this.pendingSend = this.dispatch().catch(error => {
        log.warn({ account: this.account.id, code: (error as Error).name }, 'Outbound check failed');
      }).finally(() => { this.pendingSend = undefined; });
    }
    if (this.open && !this.presenceBusy) {
      this.presenceBusy = true;
      void this.pumpPresence().catch(error => {
        log.warn({ account: this.account.id, code: (error as Error).name }, 'Presence update failed');
      }).finally(() => { this.presenceBusy = false; });
    }
    const { pending_pairing_id: requestId, pairing_phone: phone } = this.account;
    const socket = this.socket;
    const requestedAt = this.account.alert_groups_requested_at;
    if (socket && this.open && !this.groupRead && requestedAt &&
        requestedAt.getTime() > (this.account.alert_groups_checked_at?.getTime() ?? 0) &&
        Date.now() - requestedAt.getTime() < 45_000) {
      this.groupRead = this.refreshAlertGroups(socket, requestedAt).catch(error => {
        log.warn({ account: this.account.id, code: (error as Error).name }, 'WhatsApp alert groups could not be refreshed');
      }).finally(() => { this.groupRead = undefined; });
    }
    if (socket && this.qrOffered && !this.verifying && !this.open && requestId && phone &&
        this.requestedCode !== requestId) {
      this.requestedCode = requestId;
      this.onEvent(async () => {
        if (this.socket === socket && !this.verifying && !this.open && this.account.pending_pairing_id === requestId) {
          await this.requestPairing(socket, phone, requestId);
        }
      });
    }
    if (this.account.mode === 'mock' || this.socket || this.connecting || Date.now() < this.reconnectAt) return;
    this.connecting = true;
    void this.connect().catch(async error => {
      this.retry();
      log.warn({ account: this.account.id, code: (error as Error).name }, 'WhatsApp connection could not start');
      await this.status('reconnecting').catch(() => undefined);
    }).finally(() => { this.connecting = false; });
  }

  private async refreshAlertGroups(socket: Socket, requestedAt: Date) {
    const { id, session_version } = this.account;
    try {
      const groups = Object.values(await socket.groupFetchAllParticipating())
        .filter(group => isAlertGroupJid(group.id) && !group.isCommunity && !group.isCommunityAnnounce && !group.announce)
        .map(group => ({ jid: group.id, name: group.subject?.trim().slice(0, 120) || group.id }));
      if (this.stopped || this.socket !== socket || !this.open) return;
      await db.query(`UPDATE accounts SET alert_groups=$3,alert_groups_version=$2,alert_groups_checked_at=now()
        WHERE id=$1 AND session_version=$2 AND enabled AND alert_groups_requested_at=$4`,
      [id, session_version, JSON.stringify(groups), requestedAt]);
    } catch (error) {
      await db.query(`UPDATE accounts SET alert_groups_requested_at=NULL
        WHERE id=$1 AND session_version=$2 AND alert_groups_requested_at=$3`, [id, session_version, requestedAt]);
      throw error;
    }
  }

  private async connect() {
    const auth = await whatsappAuth(this.account.id, this.account.session_version);
    await this.status(this.verifying ? 'verifying' : 'connecting');
    const version = await whatsappWebVersion();
    if (this.stopped) return;
    const socket = makeWASocket({
      ...(version ? { version } : {}),
      // macOS Chrome is the browser profile WhatsApp expects from a linked device; Desktop can fail to issue a QR.
      auth: auth.state, browser: Browsers.macOS('Chrome'), logger: log.child({}, { level: 'silent' }),
      emitOwnEvents: false, markOnlineOnConnect: false, syncFullHistory: config.SYNC_FULL_HISTORY,
      connectTimeoutMs: 20000, defaultQueryTimeoutMs: 10000, qrTimeout: qrLifetimeMs,
      // Only configured group traffic is admitted; ordinary Inbox traffic is unchanged.
      shouldIgnoreJid: jid => !this.account.alert_group_jids.includes(jid) && !this.account.help_groups[jid] && isIgnoredJid(jid),
    });
    let hadConnected = false;
    const connectedAttemptAt = Date.now();
    let recovery = reconnectWindow(this.disconnectedAt, connectedAttemptAt);
    // Preserve the old checkpoint if a restart interrupts the offline delivery window itself.
    this.checkpointAfter = recovery?.until ?? 0;
    let drained = false;
    this.socket = socket;
    socket.ev.on('creds.update', () => this.onEvent(async () => { await auth.saveCreds(); }));
    socket.ev.on('connection.update', update => {
      if (this.socket !== socket || this.stopped) return;
      if (update.isNewLogin || update.qr) {
        recovery = undefined;
        this.disconnectedAt = undefined;
        this.checkpointAfter = 0;
      }
      if (update.receivedPendingNotifications) drained = true;
      if (update.connection === 'close') {
        this.open = false;
        if (hadConnected && (!recovery || drained || Date.now() > recovery.until)) this.disconnectedAt = Date.now();
      }
      this.onEvent(async () => {
        if (this.socket !== socket) return;
        if (update.isNewLogin) {
          this.verifying = true;
          this.qrOffered = false;
          await this.status('verifying');
        }
        if (update.qr && !this.verifying) {
          this.failures = 0;
          this.qrOffered = true;
          await this.status('pairing', update.qr);
        }
        if (update.connection === 'open') {
          const actual = socket.user?.id && phoneOf(jidNormalizedUser(socket.user.id));
          if (actual && !this.account.phone) {
            // The QR flow links first and learns the number second, so the shop never has to type it.
            try {
              await db.query('UPDATE accounts SET phone=$2 WHERE id=$1 AND phone IS NULL', [this.account.id, actual]);
              this.account.phone = actual;
              log.info({ account: this.account.id }, 'WhatsApp number learned from the linked device');
            } catch (error) {
              log.warn({ account: this.account.id, code: (error as Error).name }, 'Linked number could not be stored');
            }
          }
          if (actual !== this.account.phone) {
            this.blocked = true;
            this.socket = undefined;
            socket.end(undefined);
            await this.status('wrong_number');
            return;
          }
          this.verifying = false;
          this.qrOffered = false;
          await db.query(`UPDATE accounts SET status='connected',qr=NULL,qr_at=NULL,
            pairing_phone=NULL,pairing_code=NULL,pairing_request_id=NULL,pairing_code_at=NULL,
            pairing_requested_at=NULL,pairing_error=false
            WHERE id=$1 AND session_version=$2 AND enabled`, [this.account.id, this.account.session_version]);
          this.failures = 0;
          hadConnected = true;
          this.open = true;
          log.info({ account: this.account.id }, 'WhatsApp session connected');
        }
        if (update.connection === 'close') {
          this.socket = undefined;
          this.qrOffered = false;
          const error = update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined;
          const code = error?.output?.statusCode;
          // Refresh sooner when WhatsApp rejects this client version.
          if (code === 405) nextVersionCheck = Math.min(nextVersionCheck, Date.now() + 60_000);
          // A restart request is normal: WhatsApp wants the client to reopen, so reconnect without backoff.
          this.verifying = this.verifying && code === DisconnectReason.restartRequired;
          this.retry(code === DisconnectReason.restartRequired);
          const now = Date.now();
          const retryBadSession = code === DisconnectReason.badSession && canRetryBadSession(hadConnected, this.lastBadSessionRetryAt, now);
          if (retryBadSession) this.lastBadSessionRetryAt = now;
          const blocked = code === DisconnectReason.loggedOut || (code === DisconnectReason.badSession && !retryBadSession)
            ? 'logged_out' : code === DisconnectReason.connectionReplaced ? 'replaced'
              : code === DisconnectReason.forbidden || code === DisconnectReason.multideviceMismatch ? 'blocked' : '';
          this.blocked = Boolean(blocked);
          if (code !== DisconnectReason.restartRequired) {
            log.warn({ account: this.account.id, disconnectCode: code ?? null,
              reason: code === DisconnectReason.connectionLost ? 'connectionLostOrTimedOut'
                : code === undefined ? 'unknown' : DisconnectReason[code] ?? 'unknown',
              nextState: blocked || 'reconnecting',
              retryInMs: blocked ? null : Math.max(0, this.reconnectAt - Date.now()) }, 'WhatsApp connection closed');
          }
          await this.status(blocked || (this.verifying ? 'verifying' : 'reconnecting'));
        }
      });
    });
    // Compare the carrier frame with the decoded event to distinguish delivery from decoding.
    socket.ws.on('CB:message', (node: { attrs?: { from?: string; offline?: string } }) => {
      if (this.socket !== socket || this.stopped) return;
      const jid = node.attrs?.from;
      const platform = jid && this.account.help_groups[jid];
      if (platform) log.info({ account: this.account.id, platform, offline: Boolean(node.attrs?.offline) },
        'WhatsApp help group transport received');
    });
    socket.ev.on('messages.upsert', event => {
      if (this.socket !== socket || this.stopped) return;
      const receivedAt = Date.now();
      let recentInbound = 0;
      let recoveredInbound = 0;
      const recoveredMessages: WAMessage[] = [];
      for (const message of event.messages) {
        const classification = classifyWhatsAppUpsert(event.type, Boolean(message.key.fromMe),
          Number(message.messageTimestamp), receivedAt, recovery);
        const historical = classification === 'history';
        const recovered = classification === 'recovered';
        const jid = message.key.remoteJid;
        const platform = jid && this.account.help_groups[jid];
        if (platform) {
          log.info({ account: this.account.id, platform, upsert: event.type, classification,
            fromMe: Boolean(message.key.fromMe), hasContent: Boolean(message.message),
            ciphertext: message.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT },
          'WhatsApp help group transport decoded');
        }
        if (!historical && !message.key.fromMe && message.message && jid &&
            !isIgnoredJid(jid) && (isPnUser(jid) || isLidUser(jid))) {
          recentInbound += 1;
          if (recovered) recoveredInbound += 1;
        }
        if (recovered && !platform) recoveredMessages.push(message);
        else this.onEvent(() => this.consume(socket, message, historical, recovered, receivedAt), Boolean(platform));
      }
      // Index staff messages in the same catch-up batch before considering a delayed reply.
      for (const message of recoveredMessages) this.onEvent(() => this.consume(socket, message, false, true));
      if (recentInbound) log.info({ account: this.account.id, upsert: event.type, count: recentInbound, recovered: recoveredInbound },
        'WhatsApp inbound messages received');
    });
    socket.ev.on('messages.update', updates => {
      if (this.socket !== socket || this.stopped) return;
      for (const item of updates) {
        const status = Number(item.update.status ?? 0);
        if (item.key.id && status >= proto.WebMessageInfo.Status.DELIVERY_ACK) {
          this.onEvent(() => this.acknowledge(item.key.id!, status));
        }
      }
    });
    socket.ev.on('message-receipt.update', updates => {
      if (this.socket !== socket || this.stopped) return;
      for (const item of updates) {
        if (item.key.id && item.key.remoteJid && this.account.alert_group_jids.includes(item.key.remoteJid) &&
            (item.receipt.receiptTimestamp || item.receipt.readTimestamp)) {
          this.onEvent(() => this.acknowledge(item.key.id!, proto.WebMessageInfo.Status.DELIVERY_ACK));
        }
      }
    });
    socket.ev.on('messaging-history.set', event => {
      if (this.socket !== socket || this.stopped) return;
      const job = (async () => {
        for (const message of event.messages) {
          if (this.stopped || this.socket !== socket) break;
          await this.consume(socket, message, true);
        }
      })().catch(error => log.warn({ account: this.account.id, code: error.name }, 'History import interrupted'));
      this.historyJobs.add(job);
      void job.finally(() => this.historyJobs.delete(job));
    });
  }

  private pickOutbound() {
    const { id, session_version: version } = this.account;
    return row<Outbound>(db, `UPDATE outbound o SET state='sending',attempted_at=now()
      WHERE o.id=(SELECT out.id FROM outbound out JOIN accounts a ON a.id=out.account_id
        WHERE out.account_id=$1 AND out.state='queued' AND a.enabled AND a.session_version=$2 ORDER BY out.id LIMIT 1
        FOR UPDATE OF out SKIP LOCKED) RETURNING o.*`, [id, version]);
  }

  private async dispatch() {
    const { id, session_version: version } = this.account;
    const picked = await this.pickOutbound();
    if (!picked) return;
    const mock = this.account.mode === 'mock';
    const image = !mock && picked.image_url ? await downloadImage(picked.image_url).catch(() => undefined) : undefined;
    try {
      await transaction(async client => {
        const conversation = await row<{ mode: string; customer_jid: string; customer_name: string | null; customer_phone: string | null }>(
          client, 'SELECT mode,customer_jid,customer_name,customer_phone FROM conversations WHERE id=$1 FOR NO KEY UPDATE',
          [picked.conversation_id]);
        const sendState = await row(client, 'SELECT state FROM outbound WHERE id=$1', [picked.id]);
        if (sendState?.state !== 'sending') return;
        const group = isAlertGroupJid(picked.jid);
        const account = await row(client, `SELECT enabled,session_version,
          $2::text=ANY(alert_group_jids) AND alert_groups_version=session_version
          AND alert_groups @> jsonb_build_array(jsonb_build_object('jid',$2::text)) AS group_allowed
          FROM accounts WHERE id=$1`, [id, picked.jid]);
        const canceled = !account?.enabled || account.session_version !== version ||
          (picked.origin === 'bot' && conversation?.mode !== 'bot') ||
          (group ? picked.origin !== 'alert' || !account.group_allowed : picked.origin === 'alert' && !await row(client, `SELECT 1 FROM admin_numbers
            WHERE account_id=$1 AND phone=$2`, [id, phoneOf(picked.jid)]));
        if (canceled) {
          await client.query("UPDATE outbound SET state='canceled',reason='settings_changed' WHERE id=$1", [picked.id]);
          return;
        }
        if (picked.reply_anchor_id && conversation && (
          await customerOptedOut(client, id, conversation.customer_jid) ||
          await row(client, `SELECT 1 FROM messages WHERE conversation_id=$1 AND direction='inbound'
            AND kind NOT LIKE 'history:%' AND id>$2 LIMIT 1`, [picked.conversation_id, picked.reply_anchor_id]))) {
          await client.query("UPDATE outbound SET state='canceled',reason='request_superseded' WHERE id=$1", [picked.id]);
          return;
        }
        if (picked.origin === 'admin' && picked.request_key?.startsWith('whatsapp-support:') &&
            conversation?.customer_jid && await customerOptedOut(client, id, conversation.customer_jid)) {
          await client.query("UPDATE outbound SET state='canceled',reason='customer_opt_out' WHERE id=$1", [picked.id]);
          return;
        }
        if (!this.open || this.stopped || (!mock && !this.socket)) {
          await client.query("UPDATE outbound SET state='queued',attempted_at=NULL WHERE id=$1", [picked.id]);
          return;
        }
        const document = picked.document_id && await row<{ bytes: Buffer }>(client,
          "SELECT bytes FROM media WHERE id=$1 AND conversation_id=$2 AND kind='document'",
          [picked.document_id, picked.conversation_id]);
        if (picked.document_hash && !document) {
          await client.query("UPDATE outbound SET state='canceled',reason='document_expired' WHERE id=$1", [picked.id]);
          return;
        }
        let body = picked.body;
        if (picked.image_url && !mock && !image) body += '\nPicha haipatikani kwa sasa / Photo unavailable right now.';
        if (!mock) {
          const socket = this.socket!;
          // Close the socket on the deadline to avoid leaving a send in flight after releasing the conversation lock.
          const deadline = setTimeout(() => {
            this.open = false;
            socket.end(new Error('Message submission timed out'));
          }, 20000);
          try {
            const content = document ? { document: document.bytes, mimetype: 'application/pdf',
              fileName: picked.document_name ?? 'Invoice.pdf', caption: body }
              : image ? { ...image, caption: body } : { text: body };
            const sent = await socket.sendMessage(picked.jid, content,
              { messageId: picked.provider_id, mediaUploadTimeoutMs: 10000 });
            if (!sent?.key.id) throw new Error('Message submission was not confirmed');
          } finally {
            clearTimeout(deadline);
          }
        }
        await client.query(`UPDATE outbound SET state='sent',body=$2,sent_at=now(),
          delivered_at=CASE WHEN $3 THEN COALESCE(delivered_at,now()) ELSE delivered_at END WHERE id=$1`,
        [picked.id, body, mock]);
        if (picked.origin !== 'alert') {
          await client.query(`INSERT INTO messages (conversation_id,provider_id,direction,actor,body,kind,occurred_at,media_id)
            VALUES ($1,$2,'outbound',$3,$4,$5,now(),$6) ON CONFLICT DO NOTHING`,
          [picked.conversation_id, picked.provider_id, picked.origin === 'admin' ? 'admin' : 'bot',
            body, document ? 'document' : image || (mock && picked.image_url) ? 'image' : 'text',
            document ? picked.document_id : null]);
          await client.query('UPDATE conversations SET last_body=left($2,240),last_at=now() WHERE id=$1',
            [picked.conversation_id, body]);
        }
        if (picked.origin !== 'alert' && picked.document_id && picked.document_hash && document && conversation) {
          await copyInvoiceToAdmins(client, {
            accountId: id, conversationId: picked.conversation_id, outboundId: picked.id,
            customerJid: conversation.customer_jid, customerName: conversation.customer_name, customerPhone: conversation.customer_phone,
            document: { id: picked.document_id, name: picked.document_name ?? 'Invoice.pdf', hash: picked.document_hash },
          });
        }
      });
      if (picked.origin !== 'alert') await this.socket?.sendPresenceUpdate('paused', picked.jid).catch(() => undefined);
    } catch (error) {
      await db.query("UPDATE outbound SET state='uncertain',reason='submission_unconfirmed' WHERE id=$1 AND state='sending'",
        [picked.id]);
      log.warn({ account: id, outboundId: picked.id, code: (error as Error).name }, 'WhatsApp submission unconfirmed');
    }
  }

  async stop() {
    this.stopped = true;
    this.open = false;
    this.socket?.end(undefined);
    await Promise.allSettled([this.pendingSend, this.eventChain, this.helpGroupChain, ...this.historyJobs]);
  }
}

protectSignalLogs(console);
sessionKey();
const owner = await db.connect();
const sessions = new Map<string, Session>();
let stopping = false;
let hasLock = false;
let lockLost = false;
const stop = () => { stopping = true; };
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop);
owner.on('error', () => { lockLost = true; stop(); });

try {
  // A session gateway holds this PostgreSQL connection for its lifetime.
  while (!stopping && !hasLock) {
    hasLock = Boolean((await row(owner, "SELECT pg_try_advisory_lock(hashtextextended('csbot-gateway',0)) AS owns"))?.owns);
    if (!hasLock) await sleep(2000);
  }
  if (hasLock && !stopping) {
    await owner.query(`UPDATE outbound SET state='uncertain',reason='gateway_restarted'
      WHERE state='sending'`);
    await owner.query(`UPDATE accounts SET status='offline', qr=NULL, qr_at=NULL
      WHERE status NOT IN ('logged_out','wrong_number','replaced','blocked')`);
    log.info('WhatsApp gateway started');
  }
  let lastBeat = 0;
  while (!stopping) {
    const accounts = (await owner.query<Account>(`SELECT id,phone,mode,status,session_version,pairing_phone,last_whatsapp_online_at,
      alert_group_jids,help_groups,alert_groups_requested_at,alert_groups_checked_at,
      CASE WHEN NOT pairing_error AND pairing_code IS NULL AND pairing_requested_at >
        now()-($1::int * interval '1 ms') THEN pairing_request_id END AS pending_pairing_id
      FROM accounts WHERE enabled`, [codeRequestMs])).rows;
    const byId = new Map(accounts.map(account => [account.id, account]));
    for (const [id, session] of sessions) {
      if (byId.get(id)?.session_version === session.account.session_version) continue;
      await session.stop();
      sessions.delete(id);
    }
    for (const account of accounts) {
      let session = sessions.get(account.id);
      if (!session) {
        session = new Session(account);
        sessions.set(account.id, session);
      } else {
        session.update(account);
      }
      await session.tick();
    }
    // Health checks read this row; writing it every ten seconds also proves the DB connection is alive.
    if (Date.now() - lastBeat > 10000) {
      lastBeat = Date.now();
      const connected = [...sessions.values()].filter(session => session.canCheckpoint(lastBeat)).map(session => session.account);
      if (connected.length) await owner.query(`UPDATE accounts a SET last_whatsapp_online_at=now()
        FROM unnest($1::text[], $2::integer[]) AS online(id,version)
        WHERE a.id=online.id AND a.session_version=online.version AND a.enabled AND a.status='connected'`,
      [connected.map(account => account.id), connected.map(account => account.session_version)]);
      await beat('whatsapp-gateway', { sessions: sessions.size, accounts: accounts.length });
    }
    if (!stopping) await sleep(500);
  }
} finally {
  await Promise.allSettled([...sessions.values()].map(session => session.stop()));
  if (hasLock && !lockLost) {
    await owner.query(`UPDATE accounts SET status='offline',qr=NULL,qr_at=NULL
      WHERE status IN ('connecting','pairing','verifying','connected','reconnecting','mock')`).catch(() => undefined);
    await owner.query("SELECT pg_advisory_unlock(hashtextextended('csbot-gateway',0))").catch(() => undefined);
  }
  owner.release();
  await Promise.all([db.end(), shop?.end()]);
}
if (lockLost) throw new Error('Gateway leadership connection was lost');
