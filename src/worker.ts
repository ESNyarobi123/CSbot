import { appSupportRequest, asksWhichDevicesOnline, wotefySignupTurn } from './app-support.js';
import { asksNewCommercialQuestion, supportConfirmation } from './admin-support.js';
import { pendingCaseName, pendingCasePlatform, asksHowToCheck, confirmsActivePlanDuringDeviceCheck, guestDevicePortalStep, guestPortalNavigation, handoffPrompt, hardwareHazardOf, paidSignInPrompt, paidRejoinObservation, pendingDeviceReply, portalPreviewOpened, asksDirectCall, reportsUnansweredSupportCall, requestsHumanReply, supportIntroductionOnly, repeatsSupportReceipt, supportProgress, supportResponseTime, supportSystemAnswer } from './support.js';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { customerTurn as respond, type Outcome } from './assistant.js';
import { replyEligible, standaloneLinkPrompt } from './reply-policy.js';
import { emptyWhatsAppRichMessage } from './whatsapp-message.js';
import { awaitsProforma, confirmsProforma, requestsOrderPdf } from './quotation.js';
import { config } from './config.js';
import { shop } from './csolution-pos.js';
import { db, log, row, transaction } from './db.js';
import { beat } from './heartbeat.js';
import { advanceSale, currentSale, withoutQuote } from './sales.js';
import { asksForLocalLanguage, conversationalReaction, languagePreference, latestConsent, platformNotice, rideShareReceipt, smallTalkOnly, stripPromotionalNotice, stripRideShare, symptomOf, wantsPaidGuestsOnline } from './customer-text.js';
import {
  alertAdmins, cancelFollowUps, customerOptedOut, dueFollowUps, enrichCustomer, enqueue, handleHandoffFeedback,
  markFollowUpSent, recipient, scheduleFollowUp, setCustomerOptedOut, setMode, type Conversation,
} from './store.js';
import { asksAboutUnreadVoice, audioAllowed, pendingVoice, transcribe } from './voice.js';
import { offerDiagnostic } from './support-diagnostics.js';
import { dashboardLesson, reportedCheckoutLimit, onlinePaymentMismatch, passwordRecoveryIssue } from './dashboard-help.js';
import { acknowledgesCatalogWait, runCommercialRetry } from './commercial-retry.js';
import { queueTurnFeedback, queueKnowledgeReview, queueUnansweredQuestion } from './learning.js';
import { referencedPhotoIds, referencesImageContext, type IncomingPhoto } from './product-photo.js';
import { asksAboutPendingFunds, balanceComparisonFollowUp, openWithdrawalCase, paymentDetailsForReview, pendingStatusScreen, pendingWithdrawalTurn, reportedBalanceComparison, reportsUnauthorizedPayment, voucherCheckoutObservation } from './payment-help.js';

interface Presence { accountId: string; jid: string }

async function startSupportConfirmation(client: Parameters<typeof respond>[0], conversation: Conversation) {
  const update = conversation.memory.supportUpdate;
  if (update?.status !== 'resolution_queued') return;
  update.status = 'awaiting_confirmation';
  await client.query(`UPDATE conversations SET memory=jsonb_set(memory,'{supportUpdate,status}','"awaiting_confirmation"')
    WHERE id=$1`, [conversation.id]);
  await scheduleFollowUp(client, { accountId: conversation.account_id, conversationId: conversation.id,
    jid: recipient(conversation), kind: 'post_support', at: new Date(Date.now() + 2 * 3600_000),
    body: conversation.memory.language === 'en'
      ? 'Were you able to try the fix? Let us know whether the issue is resolved.'
      : 'Ulipata nafasi ya kujaribu? Tuambie kama tatizo limeisha au bado lipo.' });
}

async function beginPresence(conversationId: string): Promise<Presence | undefined> {
  const target = await row<{ account_id: string; customer_jid: string; mode: string }>(db, `SELECT c.account_id,
    c.customer_jid,a.mode FROM conversations c JOIN accounts a ON a.id=c.account_id
    WHERE c.id=$1 AND c.mode='bot' AND a.enabled AND a.mode='baileys'`, [conversationId]);
  if (!target) return;
  // Written outside the reply transaction so the gateway can show "typing" before the reply is ready.
  await db.query("INSERT INTO gateway_signals (account_id,jid,kind) VALUES ($1,$2,'composing')",
    [target.account_id, target.customer_jid]).catch(() => undefined);
  return { accountId: target.account_id, jid: target.customer_jid };
}

async function endPresence(presence: Presence | undefined) {
  if (!presence) return;
  await db.query("INSERT INTO gateway_signals (account_id,jid,kind) VALUES ($1,$2,'paused')",
    [presence.accountId, presence.jid]).catch(() => undefined);
}

/**
 * Read the words out of a stored voice note. Returns undefined when the file is
 * not audio, when it is too large, or when every transcription attempt failed.
 */
async function heardAudio(client: Parameters<typeof respond>[0], mediaId: string, language?: 'sw' | 'en') {
  try {
    const stored = await row<{ bytes: Buffer; mimetype: string }>(client,
      'SELECT bytes,mimetype FROM media WHERE id=$1', [mediaId]);
    if (!stored?.bytes?.length || !audioAllowed(stored.mimetype, stored.bytes.length)) return undefined;
    return await transcribe(stored, language);
  } catch {
    return undefined;
  }
}

/**
 * Keep the newest readable images for support screenshot albums.
 */
async function replyPhotos(client: Parameters<typeof respond>[0], ids: string[]): Promise<IncomingPhoto> {
  try {
    const found = await client.query<{ id: string; bytes: Buffer; mimetype: string }>(
      `SELECT m.id,m.bytes,m.mimetype FROM messages msg JOIN media m ON m.id=msg.media_id
       WHERE msg.id = ANY($1::bigint[]) AND m.mimetype IN ('image/jpeg','image/png','image/webp')
       AND octet_length(m.bytes) BETWEEN 1 AND 8388608 ORDER BY msg.id DESC LIMIT 3`, [ids]);
    const images = found.rows.map(image =>
      ({ base64: image.bytes.toString('base64'), mimetype: image.mimetype, mediaId: image.id }));
    if (ids.length === 1 && images[0]) return images[0];
    return { count: ids.length, images };
  } catch { return { count: ids.length }; }
}

/**
 * Queue the follow-up that matches where this turn just landed. The sweep only
 * sends it if the customer stays silent, so a chat that keeps moving never gets
 * an outdated nudge.
 */
async function planFollowUps(
  client: Parameters<typeof respond>[0], conversation: Conversation, outcome: Outcome,
) {
  const { account_id: accountId, id: conversationId, customer_jid: jid } = conversation;
  const inHours = (n: number) => new Date(Date.now() + n * 3600_000);
  const en = outcome.memory.language === 'en';
  const product = outcome.memory.quoteFor === 'plan'
    ? (outcome.memory.system === 'lubfy' ? 'LubFy package' : outcome.memory.system === 'wotefy' ? 'WoteFy package' : undefined)
    : outcome.memory.product?.name ?? conversation.memory.product?.name;
  // A closed sale has nothing left to nudge.
  if (outcome.stage === 'paid' || outcome.stage === 'completed') {
    await cancelFollowUps(client, conversationId);
    return;
  }
  if (outcome.memory.support || outcome.memory.documentRequest || outcome.retryCommercial) {
    await cancelFollowUps(client, conversationId, ['quote_nudge', 'payment_reminder']);
    return;
  }
  if (outcome.stage === 'quoted' && config.FOLLOWUP_QUOTE_HOURS) {
    await cancelFollowUps(client, conversationId, ['payment_reminder', 'handoff_ping']);
    await scheduleFollowUp(client, {
      accountId, conversationId, jid, kind: 'quote_nudge', at: inHours(config.FOLLOWUP_QUOTE_HOURS),
      body: en
        ? `Hi! Did you get a chance to look at ${product ?? 'the quote'}? Would you like help checking whether it fits your needs?`
        : `Habari! Ulipata muda kuangalia ${product ?? 'bei tuliyojadili'}? Ungependa nikusaidie kuthibitisha kama inakidhi mahitaji yako?`,
    });
  } else if (outcome.stage === 'ready_to_pay' && config.FOLLOWUP_PAYMENT_HOURS) {
    await cancelFollowUps(client, conversationId, ['quote_nudge', 'handoff_ping']);
    await scheduleFollowUp(client, {
      accountId, conversationId, jid, kind: 'payment_reminder', at: inHours(config.FOLLOWUP_PAYMENT_HOURS),
      body: en
        ? "Hi! Once you've paid, send the receipt and I'll connect you with the team to confirm."
        : 'Habari! Ukishafanya malipo, nitumie risiti nikuunganishe na timu kuthibitisha.',
    });
  } else if (outcome.handoff && config.FOLLOWUP_HANDOFF_HOURS) {
    await cancelFollowUps(client, conversationId, ['quote_nudge', 'payment_reminder']);
    await scheduleFollowUp(client, {
      accountId, conversationId, jid, kind: 'handoff_ping', at: inHours(config.FOLLOWUP_HANDOFF_HOURS),
      body: handoffPrompt[en ? 'en' : 'sw'],
    });
  } else if (outcome.memory.survey && config.FOLLOWUP_QUOTE_HOURS) {
    await cancelFollowUps(client, conversationId, ['payment_reminder', 'handoff_ping']);
    const town = outcome.memory.survey.town;
    const named = town ? town.charAt(0).toUpperCase() + town.slice(1).toLowerCase() : '';
    await scheduleFollowUp(client, {
      accountId, conversationId, jid, kind: 'quote_nudge', at: inHours(config.FOLLOWUP_QUOTE_HOURS),
      body: en
        ? `Hi, shall we continue planning${named ? ' the ' + named + ' Wi-Fi site' : ''}? One detail is enough: the kind of place, or how many people would be online at once.`
        : `Habari, tuendelee na mpango${named ? ' wa ' + named : ''}? Jambo moja linatosha: aina ya eneo, au watu wangapi watakuwa mtandaoni kwa pamoja.`,
    });
  }
}

const name = 'conversation-replies';
const producer = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1, commandTimeout: 5000 });
const consumer = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue<{ conversationId: string; firstMessage: string }>(name, { connection: producer });
queue.on('error', error => log.error({ code: error.name }, 'Queue connection error'));

const worker = new Worker<{ conversationId: string; firstMessage: string }>(name, async job => {
  let presence: Promise<Presence | undefined> | undefined;
  try {
    await transaction(async client => {
      const { conversationId, firstMessage } = job.data;
      const conversation = await row<Conversation>(client, 'SELECT * FROM conversations WHERE id=$1 FOR NO KEY UPDATE',
        [conversationId]);
      if (!conversation) return;
      const account = await row(client, 'SELECT enabled FROM accounts WHERE id=$1', [conversation.account_id]);
      if (!account?.enabled) return;
      const batch = (await client.query<{ id: string; body: string; occurred_at: Date; auto_reply: boolean;
        media_id: string | null; kind: string }>(
        `SELECT id,body,occurred_at,auto_reply,media_id,kind
        FROM messages WHERE conversation_id=$1 AND processing='pending' ORDER BY id LIMIT 20`, [conversationId])).rows;
      if (batch[0]?.id !== firstMessage) return;
      const ids = batch.map(message => message.id);
      const pending = batch.flatMap(message => {
        const body = message.kind === 'text' ? stripPromotionalNotice(message.body) ?? message.body : message.body;
        if (emptyWhatsAppRichMessage(body) || (message.kind === 'text' && (!body.trim() || platformNotice(body)))) return [];
        return [{ ...message, body }];
      });
      if (!pending.length) {
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      const optedOut = await customerOptedOut(client, conversation.account_id, conversation.customer_jid);
      const textConsent = latestConsent(pending);
      const awaitingAgent = conversation.mode === 'human' && conversation.memory.handoffPending === true;
      const canAssist = conversation.mode === 'bot' || awaitingAgent;
      const mayTranscribe = !optedOut && textConsent !== 'stop' && canAssist;
      // A voice note is the customer's own words, so the words are recovered
      // before anything is classified. A customer who cannot type should not be
      // asked to type their question again.
      const hasVoice = pending.some(message => pendingVoice(message.body) && message.media_id);
      // Show typing while the note is being read: listening takes a few seconds,
      // and silence reads as "the bot is broken".
      if (hasVoice && canAssist) presence = beginPresence(conversationId).catch(() => undefined);
      for (const message of pending) {
        if (message.kind !== 'audio' || !pendingVoice(message.body)) continue;
        if (!message.media_id || !mayTranscribe) continue;
        const heard = await heardAudio(client, message.media_id, conversation.memory.language);
        if (heard?.text) {
          message.body = heard.text;
          await client.query('UPDATE messages SET body=$2 WHERE id=$1', [message.id, heard.text]);
        }
      }
      const unreadVoiceNotes = pending.filter(message => message.kind === 'audio' && pendingVoice(message.body));
      const spoken = pending.some(message => !pendingVoice(message.body) && message.kind === 'audio');
      let hasRideShare = false;
      for (const message of pending) {
        const body = message.kind === 'text' ? stripRideShare(message.body) : undefined;
        if (body === undefined) continue;
        message.body = body;
        hasRideShare = true;
      }
      const history = (await client.query<{ id: string; direction: 'inbound' | 'outbound'; actor: string; body: string; occurred_at: Date }>(`SELECT id,direction,actor,body,occurred_at
        FROM messages WHERE conversation_id=$1 AND processing='done'
        AND occurred_at <= $2 ORDER BY occurred_at DESC,id DESC LIMIT 16`,
      [conversationId, new Date(Math.max(...pending.map(message => message.occurred_at.getTime())))])).rows
        .reverse().flatMap(line => {
          if (line.direction !== 'inbound') return [line];
          const withCustomerText = stripPromotionalNotice(line.body) ?? line.body;
          const body = stripRideShare(withCustomerText) ?? withCustomerText;
          return body && !platformNotice(body) && !emptyWhatsAppRichMessage(body) ? [{ ...line, body }] : [];
        });
      const newest = pending.filter(message => message.kind !== 'missed_call' && !(message.kind === 'audio' && pendingVoice(message.body)))
        .map(message => message.body.slice(0, 1200)).filter(Boolean).join('\n').slice(-4500);
      // A photo is part of the question: "hii ni nini?" with a picture of the
      // box. The bytes go to the model only for identification, never stored in
      // the prompt history.
      const hasPhoto = pending.some(message => message.kind === 'image');
      const eligible = replyEligible(newest, hasPhoto);
      // A number that asked to be left alone stays silent unless it asks to come
      // back. Opt-out beats every sales branch, or the number gets reported.
      const consent = latestConsent(pending);
      const freshRequest = optedOut && eligible && pending.some(message =>
        message.kind === 'text' && (asksNewCommercialQuestion(message.body) || supportIntroductionOnly(message.body)));
      const resume = consent === 'resume' || (consent !== 'stop' && freshRequest);
      if (consent === 'stop') {
        await client.query('DELETE FROM commercial_retries WHERE conversation_id=$1', [conversationId]);
        await setCustomerOptedOut(client, conversation.account_id, conversation.customer_jid, true);
        await cancelFollowUps(client, conversationId);
        await client.query(`UPDATE outbound SET state='canceled',reason='customer_opt_out'
          WHERE conversation_id=$1 AND origin IN ('bot','handoff') AND state IN ('queued','sending')`, [conversationId]);
        if (!optedOut && (awaitingAgent || (canAssist && pending.some(message => message.auto_reply)))) await enqueue(client, { accountId: conversation.account_id, conversationId, jid: recipient(conversation),
          origin: awaitingAgent ? 'handoff' : 'bot', body: 'Sawa, sitakutumia ujumbe tena. Ukihitaji msaada tena, tuma swali lako au andika "anza".' });
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      if (optedOut && !resume) {
        await client.query('DELETE FROM commercial_retries WHERE conversation_id=$1', [conversationId]);
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      if (resume && optedOut) await setCustomerOptedOut(client, conversation.account_id, conversation.customer_jid, false);
      if (requestsHumanReply(newest) || (conversation.mode === 'human' && conversation.memory.humanReplyRequested)) {
        const first = !conversation.memory.humanReplyRequested;
        if (first) {
          await setMode(client, conversationId, 'human');
          await client.query(`UPDATE conversations SET memory=memory || '{"humanReplyRequested":true}'::jsonb WHERE id=$1`, [conversationId]);
          await cancelFollowUps(client, conversationId);
          await client.query('DELETE FROM commercial_retries WHERE conversation_id=$1', [conversationId]);
        }
        await alertAdmins(client, conversation, first ? 'Mteja ameomba kujibiwa na mtu' : 'Ujumbe mpya kwa mhudumu',
          undefined, undefined, true, newest.slice(0, 400));
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      // A bot handoff stays in the team's inbox while the bot handles new
      // messages. A staff takeover clears the pending flag and stops bot replies.
      let mode = conversation.mode;
      if (eligible && mode === 'human' && !awaitingAgent && config.HANDOFF_IDLE_MINUTES > 0) {
        const since = conversation.human_since ? new Date(conversation.human_since).getTime() : 0;
        if (!since || Date.now() - since >= config.HANDOFF_IDLE_MINUTES * 60_000) {
          await setMode(client, conversationId, 'bot');
          mode = 'bot';
          for (const message of pending) message.auto_reply = true;
          log.info({ conversation: conversationId }, 'Idle handoff released back to the bot');
        }
      }
      const canReply = awaitingAgent || (mode === 'bot' && pending.some(message => message.auto_reply));
      if (hasRideShare && !newest.trim() && !hasPhoto) {
        if (canReply) await enqueue(client, { accountId: conversation.account_id, conversationId, jid: recipient(conversation),
          origin: awaitingAgent ? 'handoff' : 'bot', body: rideShareReceipt(conversation.memory.language) });
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      const linkPrompt = pending.every(message => message.kind === 'text') &&
        standaloneLinkPrompt(newest, conversation.memory.language);
      if (linkPrompt && canReply && eligible) {
        await enqueue(client, { accountId: conversation.account_id, conversationId, jid: recipient(conversation),
          origin: awaitingAgent ? 'handoff' : 'bot', body: linkPrompt });
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      if (!resume) await queueTurnFeedback(client, conversation, pending, history.filter(line => line.direction === 'inbound'));
      if (canReply && mode === 'bot' && pending.every(message => message.kind === 'text' && acknowledgesCatalogWait(message.body)) &&
        await row(client, `UPDATE commercial_retries SET last_inbound_id=$2
          WHERE conversation_id=$1 RETURNING conversation_id`, [conversationId, ids[ids.length - 1]])) {
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      await client.query('DELETE FROM commercial_retries WHERE conversation_id=$1', [conversationId]);
      if (pending.every(message => message.kind === 'missed_call')) {
        if (canReply && !await row(client, `SELECT 1 FROM outbound
          WHERE conversation_id=$1 AND request_key LIKE 'missed-call:%'
            AND created_at >= now()-interval '15 minutes' AND state IN ('queued','sending','sent','uncertain') LIMIT 1`, [conversationId])) {
          await enqueue(client, { accountId: conversation.account_id, conversationId, jid: recipient(conversation),
            requestKey: `missed-call:${firstMessage}`, origin: awaitingAgent ? 'handoff' : 'bot',
            body: conversation.memory.language === 'en'
              ? 'We missed your call. Send us a message or voice note here and we’ll help you.'
              : 'Tumeona simu yako. Tuandikie hapa au tuma voice note, tukusaidie.',
          });
        }
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      const update = conversation.memory.supportUpdate;
      const unansweredVoice = unreadVoiceNotes.length > 0;
      const asksAboutVoice = !hasPhoto && asksAboutUnreadVoice(newest, history);
      const pendingHazard = conversation.memory.handoffPending && update?.status !== 'resolved' &&
        hardwareHazardOf(conversation.memory.lastSupport?.problem ?? '');
      const needsIndependentReply = Boolean(!hasPhoto && dashboardLesson(newest,history,conversation.memory.systemInUse || conversation.memory.system || conversation.memory.support?.system || conversation.memory.lastSupport?.system || '',sw=>sw) || unansweredVoice || asksAboutVoice || hardwareHazardOf(newest, Boolean(pendingHazard)) || asksDirectCall(newest) || reportsUnansweredSupportCall(newest) ||
        asksForLocalLanguage(newest) || languagePreference(newest) || appSupportRequest(newest) || asksWhichDevicesOnline(newest) || wantsPaidGuestsOnline(newest) || wotefySignupTurn(newest, conversation.memory.wotefySignupPending) ||
        conversation.memory.dashboardQuestion === 'online_devices_platform' && supportSystemAnswer(newest));
      const previousTurn = history.at(-1);
      const justAsksForSupport = !hasPhoto && supportIntroductionOnly(newest);
      const justReacted = !hasPhoto && Boolean(conversationalReaction(newest));
      const portalIssue = conversation.memory.support?.waitingFor === 'check' ? conversation.memory.support.problem
        : !conversation.memory.support && conversation.memory.handoffPending && update?.status !== 'resolved'
          ? conversation.memory.lastSupport?.problem : undefined;
      const asksForInstructions = asksHowToCheck(newest) || guestDevicePortalStep(newest, conversation.memory.guestDeviceSetup) || !hasPhoto &&
        (pendingDeviceReply(newest, conversation.memory.support, sw => sw) || portalPreviewOpened(newest, conversation.memory.support) ||
          portalIssue && symptomOf(portalIssue) === 'redirect' && guestPortalNavigation(newest, undefined, sw => sw));
      const passwordRecovery = !hasPhoto && passwordRecoveryIssue(newest, conversation.memory.passwordRecoverySystem);
      const commercialQuestion = asksNewCommercialQuestion(newest) ||
        !hasPhoto && Boolean(conversation.memory.documentRequest?.order) &&
          (awaitsProforma(newest) || confirmsProforma(newest)) ||
        Boolean(conversation.memory.installationQuote?.order || conversation.memory.documentReviewPending) && requestsOrderPdf(newest);
      if (canReply && !resume && !unansweredVoice && !asksAboutVoice && !hasPhoto &&
        await handleHandoffFeedback(client, conversation, newest, previousTurn, ids)) return;
      const asksCaseStatus = Boolean(!hasPhoto && repeatsSupportReceipt(newest, history) || supportProgress(newest, conversation.memory, sw => sw) ||
        !hasPhoto && supportResponseTime(newest, conversation.memory, sw => sw,
          previousTurn?.direction === 'outbound' ? previousTurn.body : undefined));
      const priorRequest = history.at(-1)?.direction === 'outbound' && history.at(-2)?.direction === 'inbound' ? history.at(-2)?.body : undefined;
      const paymentContext = conversation.memory.dashboardQuestion ?? (!hasPhoto &&
        (openWithdrawalCase(conversation.memory) || priorRequest && pendingWithdrawalTurn(priorRequest)) ? 'pending_withdrawal_details' : undefined);
      const paymentQuestion = !hasPhoto && (onlinePaymentMismatch(newest) || reportedCheckoutLimit(newest,sw=>sw)) || reportsUnauthorizedPayment(newest) ||
        reportedBalanceComparison(newest, conversation.memory.paymentHelp?.kind === 'balance') ||
        conversation.memory.paymentHelp?.comparison && (balanceComparisonFollowUp(newest) || supportSystemAnswer(newest)) ||
        symptomOf(newest) === 'paid_access_rejoin' ||
        !hasPhoto && symptomOf(conversation.memory.support?.problem ?? '') === 'paid_access_rejoin' && (paidSignInPrompt(newest) || paidRejoinObservation(newest)) ||
        (!hasPhoto && voucherCheckoutObservation(newest, conversation.memory)) ||
        confirmsActivePlanDuringDeviceCheck(newest, conversation.memory.support) ||
        pendingWithdrawalTurn(newest, paymentContext, hasPhoto,
          conversation.memory.withdrawalReportedStatus === 'Completed' || conversation.memory.withdrawalReportedStatus === 'CompletedNotReceived') ||
        pendingStatusScreen(newest, conversation.memory) ||
        asksAboutPendingFunds(newest, conversation.memory.dashboardQuestion === 'pending_payment_type') ||
        paymentDetailsForReview(newest, paymentContext);
      if (update?.status === 'resolution_queued' && update.outboundId &&
        await row(client, 'SELECT 1 FROM outbound WHERE id=$1 AND conversation_id=$2 AND delivered_at IS NOT NULL',
          [update.outboundId, conversationId])) await startSupportConfirmation(client, conversation);
      if (canReply && update?.status === 'awaiting_confirmation' && eligible && !resume &&
        !needsIndependentReply && !paymentQuestion && !passwordRecovery && !asksCaseStatus && !asksForInstructions && !justAsksForSupport && !justReacted && !smallTalkOnly(newest) && !platformNotice(newest) && !commercialQuestion) {
        const feedback = await supportConfirmation(newest, conversation.memory.lastSupport?.problem);
        if (feedback === 'confirmed' || feedback === 'still_broken') {
          const fixed = feedback === 'confirmed';
          const memory: Conversation['memory'] = { ...conversation.memory,
            supportUpdate: { ...update, status: fixed ? 'resolved' : 'reopened',
              resolvedAt: fixed ? new Date().toISOString() : undefined },
            lastSupport: { ...conversation.memory.lastSupport, checkResult: newest.slice(0, 280) },
          };
          await client.query('UPDATE conversations SET memory=$2,updated_at=now() WHERE id=$1', [conversationId, memory]);
          await cancelFollowUps(client, conversationId, ['handoff_ping', 'post_support']);
          if (fixed && update.outboundId) {
            const resolution = await row<{ body: string }>(client, 'SELECT body FROM outbound WHERE id=$1 AND conversation_id=$2',
              [update.outboundId, conversationId]);
            if (resolution) await queueKnowledgeReview(client, { ...conversation, memory }, firstMessage, 'resolved',
              [memory.lastSupport?.problem, resolution.body].filter(Boolean).join('\n'));
          }
          if (fixed && awaitingAgent) await setMode(client, conversationId, 'bot');
          if (!fixed) {
            if (!awaitingAgent) await setMode(client, conversationId, 'human', true);
            await alertAdmins(client, { ...conversation, memory }, 'Mteja ameripoti tatizo bado lipo', undefined, 'reopened');
          }
          await enqueue(client, { accountId: conversation.account_id, conversationId, jid: recipient(conversation),
            origin: fixed ? 'bot' : 'handoff',
            body: memory.language === 'en'
              ? fixed ? 'Thanks for testing. I’ve marked the issue resolved.' : 'Thanks for testing. I’ve reopened this issue with the team.'
              : fixed ? 'Asante kwa kujaribu. Nimefunga kesi baada ya uthibitisho wako.' : 'Asante kwa kujaribu. Nimefungua kesi hii tena kwa timu.',
          });
          await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
          return;
        }
      }
      if (conversation.memory.supportUpdate?.status === 'details' &&
          eligible && !resume && !needsIndependentReply && !paymentQuestion && !passwordRecovery && !asksCaseStatus && !asksForInstructions && !justAsksForSupport && !justReacted && !smallTalkOnly(newest) && !platformNotice(newest) && !commercialQuestion && !/\?\s*$/.test(newest)) {
        const memory = { ...conversation.memory };
        delete memory.supportUpdate;
        delete memory.documentSummary;
        const attachment = [...pending].reverse().find(message => message.kind === 'image' && message.media_id)?.media_id;
        const summary = newest === '[WhatsApp image]' ? 'Mteja ametuma picha' : newest.slice(0, 280);
        const platform = !hasPhoto && pendingCasePlatform(newest, conversation.memory);
        const caseName = !hasPhoto && pendingCaseName(newest, conversation.memory);
        if (caseName) {
          memory.lastSupport = caseName.details;
        } else if (platform) {
          memory.system = platform;
          memory.lastSupport = { ...memory.lastSupport, system: platform };
        } else {
          memory.lastSupport = { ...memory.lastSupport, checkResult: summary };
        }
        await client.query('UPDATE conversations SET memory=$2,updated_at=now() WHERE id=$1', [conversationId, memory]);
        await alertAdmins(client, { ...conversation, memory }, 'Mteja ametuma taarifa za ziada',
          attachment ? 'csbot-media:' + attachment : undefined, 'handoff');
        if (canReply) await enqueue(client, {
          accountId: conversation.account_id, conversationId, jid: recipient(conversation),
          origin: awaitingAgent ? 'handoff' : 'bot',
          body: memory.language === 'en' ? 'Thank you. I’ve shared these details with support.'
            : 'Asante. Nimewasilisha taarifa hizi kwa timu ya support.',
        });
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        return;
      }
      if (unansweredVoice && canReply) {
        const attachments = unreadVoiceNotes.filter(note => note.media_id).length;
        const writtenContext = newest.replace(/\[WhatsApp (?:image|album|video)\]/gi, '').trim();
        const staffNote = [
          attachments ? 'Fungua chat hii kwenye Inbox na bonyeza Play voice note kusikiliza sauti iliyohifadhiwa.'
            : 'Sauti haikuhifadhiwa kwenye Inbox. Mteja anaweza kuituma tena au kuandika maelezo.',
          writtenContext && 'Maelezo yaliyopatikana pamoja na sauti: ' + writtenContext.slice(0, 280),
        ].filter(Boolean).join('\n');
        const memory = { ...conversation.memory, recentTopic: 'Mteja ametuma voice note ambayo haikusomeka' };
        await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
        await client.query('UPDATE conversations SET memory=$2,updated_at=now() WHERE id=$1',
          [conversationId, memory]);
        if (!awaitingAgent) await setMode(client, conversationId, 'human', true);
        await alertAdmins(client, { ...conversation, memory }, 'Voice note inahitaji kusikilizwa', undefined, undefined, true, staffNote);
        await enqueue(client, {
          accountId: conversation.account_id, conversationId, jid: recipient(conversation), origin: 'handoff',
          body: attachments
            ? memory.language === 'en'
              ? 'Your voice note is in the team’s Inbox for someone to listen to. If you can, share a short summary here so I can help sooner.'
              : 'Voice note yako ipo kwenye Inbox ya timu ili isikilizwe. Ukiweza, niandikie kwa kifupi unachohitaji ili nianze kukusaidia hapa.'
            : memory.language === 'en'
              ? 'I received your voice note, but the audio didn’t come through. You can resend it or share a short summary here.'
              : 'Nimepokea voice note yako, lakini sauti haikufika. Unaweza kuituma tena au kuniandikia kwa kifupi.',
        });
        log.warn({ conversation: conversationId }, 'Voice note could not be transcribed; handed to a person');
        return;
      }
      // Show typing and decode images only when this batch is eligible for a reply.
      if (eligible && canReply && !presence) presence = beginPresence(conversationId).catch(() => undefined);
      const imageIds = pending.filter(message => message.kind === 'image' && (awaitingAgent || message.auto_reply)).map(message => message.id);
      if (eligible && canReply && !imageIds.length && referencesImageContext(newest)) {
        // An attachment and the customer's question can be processed in separate batches.
        const recent = await client.query<{ id: string; kind: string; body: string; occurred_at: Date }>(
          `SELECT id,kind,body,occurred_at FROM messages WHERE conversation_id=$1 AND id<$2 AND direction='inbound'
           AND kind NOT LIKE 'history:%' AND occurred_at BETWEEN $3::timestamptz - interval '3 minutes' AND $3
           ORDER BY occurred_at DESC,id DESC LIMIT 5`, [conversationId, firstMessage, pending[0].occurred_at]);
        imageIds.push(...referencedPhotoIds(recent.rows));
      }
      let photo: Parameters<typeof respond>[5];
      if (eligible && canReply && imageIds.length) photo = await replyPhotos(client, imageIds);
      const payoutEvidence = conversation.memory.withdrawalEvidenceMediaId;
      if (eligible && canReply && !photo && !hasPhoto && payoutEvidence &&
          conversation.memory.dashboardQuestion === 'pending_withdrawal_details' &&
          pendingWithdrawalTurn(newest, 'pending_withdrawal_details') === 'pending_status') {
        const saved = await row<{ id: string }>(client, `SELECT msg.id FROM messages msg JOIN media m ON m.id=msg.media_id
          WHERE msg.conversation_id=$1 AND msg.direction='inbound' AND msg.kind='image'
            AND m.id=$2 AND m.account_id=$3 AND m.conversation_id=$1 LIMIT 1`,
        [conversationId, payoutEvidence, conversation.account_id]);
        if (saved) photo = await replyPhotos(client, [saved.id]);
      }
      const replyStarted = Date.now();
      const outcome = await respond(client, conversation, newest,
        history.map(line => ({ ...line, body: line.body.slice(0, 700) })), !canReply, photo, spoken, `${conversation.account_id}:${firstMessage}`);
      if (canReply && !resume && outcome.unresolvedQuestion) {
        await queueUnansweredQuestion(client, conversation, pending);
      }
      if (canReply && outcome.retryCommercial) {
        if (mode === 'bot' && !['paid', 'completed', 'ready_to_pay', 'payment_reported'].includes(conversation.stage)) {
          await client.query(`INSERT INTO commercial_retries (conversation_id,last_inbound_id,question)
            VALUES ($1,$2,$3)`, [conversationId, ids[ids.length - 1], newest]);
        } else {
          outcome.memory.documentSummary = newest.slice(0, 500);
          outcome.notify = true;
          outcome.alertTitle = 'Taarifa za mauzo zinahitaji ukaguzi';
          outcome.body = outcome.memory.language === 'en'
            ? 'I’ve shared your request with the sales team so they can verify the current details.'
            : 'Nimepeleka ombi lako kwa timu ya mauzo ili ithibitishe taarifa za sasa.';
        }
      }
      if (canReply && outcome.handoff && outcome.supportAlert === 'handoff') {
        const link = await offerDiagnostic(client, { ...conversation, memory: outcome.memory });
        if (link) outcome.body += '\n\n' + link;
      }
      const replyMs = Date.now() - replyStarted;
      if (replyMs >= 5000) log.warn({ conversation: conversationId, replyMs, batchSize: pending.length,
        withPhoto: Boolean(photo), withVoice: spoken, canReply }, 'Slow reply generation');
      await client.query('UPDATE conversations SET memory=$2,updated_at=now() WHERE id=$1', [conversationId, outcome.memory]);
      if (canReply && outcome.handoff && !awaitingAgent) await setMode(client, conversationId, 'human', true);
      let document;
      if (canReply && outcome.document) {
        const { name, bytes } = outcome.document;
        const attachment = (await row<{ id: string }>(client, `INSERT INTO media
          (account_id,conversation_id,provider_id,kind,mimetype,bytes,size)
          VALUES ($1,$2,$3,'document','application/pdf',$4,$5) RETURNING id`,
        [conversation.account_id, conversationId, randomUUID(), bytes, bytes.length]))!;
        document = { id: attachment.id, name, hash: createHash('sha256').update(bytes).digest('hex') };
      }
      if (canReply && outcome.body) await enqueue(client, {
        accountId: conversation.account_id, conversationId, jid: recipient(conversation),
        origin: outcome.handoff || awaitingAgent ? 'handoff' : 'bot', body: outcome.body.slice(0, 3600), imageUrl: outcome.imageUrl,
        document,
      });
      if (canReply) {
        for (const image of outcome.additionalImages ?? []) await enqueue(client, {
          accountId: conversation.account_id, conversationId, jid: recipient(conversation),
          origin: awaitingAgent ? 'handoff' : 'bot', ...image,
        });
      }
      const updated = { ...conversation, memory: outcome.memory };
      if (canReply && outcome.confirmedSupportCheck) {
        await cancelFollowUps(client, conversationId, ['handoff_ping', 'post_support']);
        const instruction = conversation.memory.support?.checkInstruction;
        if (instruction) await queueKnowledgeReview(client, updated, firstMessage, 'resolved',
          [outcome.memory.lastSupport?.problem, instruction, newest].filter(Boolean).join('\n'));
      }
      if (outcome.stage) {
        const sale = await currentSale(client, conversationId);
        const receipt = outcome.stage === 'payment_reported'
          ? [...pending].reverse().find(message => message.kind === 'image' && message.media_id && /\b(?:nimelipa|nimeshalipa|risiti|receipt|paid|payment sent)\b/i.test(message.body))?.media_id
            ?? (pending.length === 2 && pending.some(message => message.body === '[WhatsApp image]')
              ? pending.find(message => message.body === '[WhatsApp image]')?.media_id : undefined) : undefined;
        await advanceSale(client, updated, sale, outcome.stage, 'customer_message', receipt ?? undefined);
      }
      if (canReply && (outcome.notify || (!outcome.stage && outcome.handoff))) {
        const closedOrder = conversation.stage === 'completed' || conversation.stage === 'paid';
        const memory = closedOrder && !outcome.alertTitle ? withoutQuote(updated.memory) : updated.memory;
        let attachment = memory.lastSupport && !memory.documentSummary && outcome.handoff
          ? [...pending].reverse().find(message => message.kind === 'image' && message.media_id)?.media_id
          : undefined;
        const evidenceId = (outcome.supportAlert === 'handoff' || outcome.supportAlert === 'payment_review' || outcome.supportAlert === 'hardware_safety') && memory.lastSupport?.evidenceMediaId;
        if (!attachment && evidenceId) {
          attachment = (await row<{ id: string }>(client, `SELECT id FROM media
            WHERE id=$1 AND account_id=$2 AND conversation_id=$3 AND kind='image'`,
          [evidenceId, conversation.account_id, conversationId]))?.id;
        }
        await alertAdmins(client, { ...updated, memory },
          outcome.alertTitle ?? (outcome.handoff ? 'Mazungumzo yanahitaji mhudumu' : 'Tatizo jipya la mfumo'),
          attachment ? 'csbot-media:' + attachment : undefined, outcome.supportAlert, outcome.handoff);
      }
      if (canReply && !platformNotice(newest)) {
        // Keep the 360 record current with what this turn revealed, then queue
        // the follow-up for wherever the chat just landed. A LubFy admin alert
        // must not refresh a sales nudge.
        await enrichCustomer(client, conversation.account_id, conversation.customer_jid, {
          language: outcome.memory.language,
          email: outcome.memory.support?.email ?? outcome.memory.lastSupport?.email,
          segment: outcome.memory.facts?.use,
        });
        if (!awaitingAgent || outcome.handoff) await planFollowUps(client, conversation, outcome);
      }
      await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [ids]);
    });
  } finally {
    await endPresence(await presence);
  }
}, { connection: consumer, concurrency: config.WORKER_CONCURRENCY });

worker.on('error', error => log.error({ code: error.name }, 'Reply worker error'));
worker.on('failed', (job, error) =>
  log.warn({ job: job?.id, code: error.name, attempts: job?.attemptsMade }, 'Reply processing failed'));

let stopping = false;
let commercialRetryRun: Promise<void> | undefined;
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { stopping = true; });
try {
  await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
  log.info('Reply worker started');
  let lastBeat = 0;
  let lastSweep = 0;
  let lastFollowUp = 0;
  let lastCommercialRetry = 0;
  while (!stopping) {
    if (Date.now() - lastBeat > 10000) {
      lastBeat = Date.now();
      await beat('worker', { concurrency: config.WORKER_CONCURRENCY });
    }
    if (!commercialRetryRun && Date.now() - lastCommercialRetry > 10000) {
      lastCommercialRetry = Date.now();
      commercialRetryRun = runCommercialRetry().catch(error =>
        log.warn({ code: (error as Error).name }, 'Deferred catalog check failed'))
        .finally(() => { commercialRetryRun = undefined; });
    }
    // Receipt photos live in PostgreSQL, so old ones are pruned on a schedule to keep the table small.
    if (Date.now() - lastSweep > 3600000) {
      lastSweep = Date.now();
      await db.query(`DELETE FROM media WHERE created_at < now() - ($1::int * interval '1 day')`,
        [config.MEDIA_RETENTION_DAYS]).catch(error =>
        log.warn({ code: (error as Error).name }, 'Stored media could not be pruned'));
      await db.query(`DELETE FROM whatsapp_group_review_skips WHERE created_at < now() - interval '7 days'`)
        .catch(error => log.warn({ code: (error as Error).name }, 'Group skip review could not be pruned'));
      await db.query(`UPDATE whatsapp_group_answers SET question_excerpt=NULL,answer_excerpt=NULL,quoted_excerpt=NULL
        WHERE sent_at < now() - interval '7 days'
          AND (question_excerpt IS NOT NULL OR answer_excerpt IS NOT NULL OR quoted_excerpt IS NOT NULL)`)
        .catch(error => log.warn({ code: (error as Error).name }, 'Old group answer excerpts could not be cleared'));
      await db.query('DELETE FROM knowledge_reply_cache WHERE expires_at<=now()')
        .catch(error => log.warn({ code: (error as Error).name }, 'Expired knowledge replies could not be pruned'));
    }
    try {
      const { rows } = await db.query<{ id: string; first: string }>(`SELECT c.id, min(m.id) AS first
        FROM messages m JOIN conversations c ON c.id=m.conversation_id
        JOIN accounts a ON a.id=c.account_id WHERE a.enabled AND m.processing='pending'
        GROUP BY c.id HAVING max(m.received_at) <= now()-($1::int * interval '1 millisecond')
           OR min(m.received_at) <= now()-interval '8 seconds' OR count(*) >= 20
        ORDER BY min(m.received_at) LIMIT $2`, [config.DEBOUNCE_MS, config.WORKER_CONCURRENCY * 8]);
      if (rows.length) {
        // PostgreSQL remains the durable inbox. A new minute bucket makes exhausted or lost jobs eligible again.
        const bucket = Math.floor(Date.now() / 60000);
        await queue.addBulk(rows.map(item => ({
          name: 'reply', data: { conversationId: item.id, firstMessage: item.first },
          opts: { jobId: `${item.id}-${item.first}-${bucket}`, attempts: 5,
            backoff: { type: 'exponential', delay: 1000, jitter: 0.3 },
            removeOnComplete: { age: 300, count: 5000 }, removeOnFail: { age: 86400, count: 5000 } },
        })));
      }
    } catch (error) {
      log.warn({ code: (error as Error).name }, 'Could not schedule pending messages');
    }
    // Follow-ups fire only when their time has come, the customer has stayed
    // silent since they were queued, and the number has not opted out. Swept
    // every 30s: more often would just churn the connection pool.
    if (Date.now() - lastFollowUp > 30000) {
      lastFollowUp = Date.now();
      try {
        await transaction(async client => {
          const resolutions = await client.query<Conversation>(`SELECT c.* FROM conversations c
            JOIN outbound o ON o.conversation_id=c.id AND o.id::text=c.memory#>>'{supportUpdate,outboundId}'
            WHERE c.memory#>>'{supportUpdate,status}'='resolution_queued'
              AND o.state='sent' AND o.delivered_at IS NOT NULL
            ORDER BY o.id LIMIT 20 FOR NO KEY UPDATE OF c SKIP LOCKED`);
          for (const conversation of resolutions.rows) await startSupportConfirmation(client, conversation);
          const due = await dueFollowUps(client, 20);
          for (const fu of due) {
            if (await customerOptedOut(client, fu.account_id, fu.jid)) {
              await cancelFollowUps(client, fu.conversation_id);
              continue;
            }
            const lastIn = await row<{ occurred_at: Date }>(client,
              `SELECT occurred_at FROM messages WHERE conversation_id=$1 AND direction='inbound'
               ORDER BY id DESC LIMIT 1`, [fu.conversation_id]);
            // The customer wrote after this nudge was queued, so it is stale.
            if (lastIn && lastIn.occurred_at.getTime() > fu.created_at.getTime()) {
              await cancelFollowUps(client, fu.conversation_id, [fu.kind]);
              continue;
            }
            const mode = await row<{ mode: string; stage: string }>(client,
              'SELECT mode,stage FROM conversations WHERE id=$1', [fu.conversation_id]);
            if (!mode || (fu.kind !== 'post_support' && ['paid', 'completed', 'payment_reported'].includes(mode.stage)) ||
                (!['handoff_ping', 'post_support'].includes(fu.kind) && mode.mode !== 'bot')) {
              await cancelFollowUps(client, fu.conversation_id, [fu.kind]);
              continue;
            }
            // A handoff ping is pointless once the chat is back with the bot.
            if (fu.kind === 'handoff_ping' && mode?.mode !== 'human') {
              await cancelFollowUps(client, fu.conversation_id, ['handoff_ping']);
              continue;
            }
            const account = await row(client, 'SELECT enabled FROM accounts WHERE id=$1', [fu.account_id]);
            if (!account?.enabled) { await cancelFollowUps(client, fu.conversation_id); continue; }
            await enqueue(client, { accountId: fu.account_id, conversationId: fu.conversation_id,
              jid: fu.jid, origin: fu.kind === 'handoff_ping' || fu.kind === 'post_support' ? 'handoff' : 'bot', body: fu.body });
            await markFollowUpSent(client, fu.id);
          }
        });
      } catch (error) {
        log.warn({ code: (error as Error).name }, 'Could not send due follow-ups');
      }
    }
    if (!stopping) await sleep(500);
  }
} finally {
  await commercialRetryRun;
  await worker.close();
  await queue.close();
  producer.disconnect();
  consumer.disconnect();
  await Promise.all([db.end(), shop?.end()]);
}
