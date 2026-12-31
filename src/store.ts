import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { log, row, transaction } from './db.js';
import { adminSupportAction, understandAdminSupportReply } from './admin-support.js';
import { isAlertGroupJid } from './jid.js';
import { handoffPrompt, handoffPromptResponse, supportAdminMessage, type SupportAlertStatus } from './support.js';
import type { SharedNetworkContext } from './installation-guide.js';

export type Stage = 'inquiry' | 'quoted' | 'ready_to_pay' | 'payment_reported' | 'paid' | 'completed';
export const stages: Stage[] = ['inquiry', 'quoted', 'ready_to_pay', 'payment_reported', 'paid', 'completed'];

export interface Conversation {
  id: string;
  account_id: string;
  customer_jid: string;
  customer_phone: string | null;
  customer_name: string | null;
  mode: 'bot' | 'human';
  human_since: Date | null;
  stage: Stage;
  unread_count: number;
  last_body: string | null;
  last_at: Date | null;
  memory: {
    fragmentPromptAt?: number;
    replyStatus?: 'waiting' | 'answered';
    handoffPending?: true;
    humanReplyRequested?: true;
    supportUpdate?: { status: 'resolved' | 'details' | 'progress' | 'resolution_queued' | 'awaiting_confirmation' | 'reopened';
      alertAt?: string; owner?: string; outboundId?: string; resolvedAt?: string };
    diagnosticRequest?: { id: string; system: 'wotefy' | 'lubfy'; email: string; problem: string; expiresAt: string };
    onboarding?: boolean;
    wotefySignupPending?: true;
    extraAccountPending?: true;
    setup?: import('./installation-guide.js').SetupContext;
    apFit?: import('./installation-guide.js').ApFit;
    omadaCompatibility?: import('./installation-guide.js').OmadaCompatibilityContext;
    omadaBandChoicePending?: SharedNetworkContext;
    eap225MeshLabel?: { model?: 'EAP225' | 'EAP225-Outdoor'; version?: string; awaitingSpacing?: true };
    ssidHelp?: import('./installation-guide.js').SsidHelpContext;
    omadaExpansion?: import('./installation-guide.js').OmadaExpansionContext;
    omadaCapacityCheck?: import('./installation-quote.js').OmadaCapacityCheck;
    expiryPlatformPending?: true;
    expiryTopic?: 'wotefy' | 'lubfy';
    gatewaySetup?: string;
    gatewaySwitch?: { from: string; to: string; system?: 'wotefy' | 'lubfy'; confirm: boolean; checkingList?: boolean };
    paymentSettingsPending?: true;
    sellerBalancePending?: 'wotefy' | 'lubfy';
    paymentHelp?: import('./payment-help.js').PaymentHelpContext;
    preferredName?: string;
    nameAddressedAt?: number;
    profile?: import('./customer-text.js').CustomerProfile;
    system?: 'wotefy' | 'lubfy';
    systemInUse?: 'wotefy' | 'lubfy';
    billingChoicePending?: true;
    dashboardQuestion?: import('./dashboard-help.js').DashboardQuestion;
    paidUsageFeedbackPending?: true;
    deviceAddress?: import('./dashboard-help.js').DeviceAddressContext;
    passwordRecoverySystem?: 'wotefy' | 'lubfy';
    packageSetup?: { system?: 'wotefy' | 'lubfy'; requestedAt: number; assisted: boolean; blocked?: boolean };
    dashboardPackageSystem?: 'wotefy' | 'lubfy';
    withdrawalEvidenceMediaId?: string;
    withdrawalDestinationConcern?: true;
    missingResource?: true;
    sellerStep?: 'purchase' | 'ownership' | 'platform';
    freeVoucherStep?: 'platform' | 'instructions' | 'distribution';
    contactDisplay?: 'location' | 'portal' | 'missing';
    missingCreditKindPending?: true;
    withdrawalReportedStatus?: 'Pending' | 'Completed' | 'CompletedNotReceived';
    withdrawalObservations?: { debited?: true; noSms?: true };
    commissionCheck?: { system?: 'wotefy' | 'lubfy'; requested?: true; contact?: 'phone' };
    salesView?: import('./sales-ranking.js').SalesView;
    salesRanking?: import('./sales-ranking.js').SalesRanking;
    product?: { id: string; name: string };
    /** The device just discussed, which can differ from the one on the quote. */
    discussedProduct?: { id: string; name: string };
    priceNegotiation?: { productId: string; amount?: number; reviewRequested?: true };
    lastQuote?: string;
    installationQuote?: import('./installation-quote.js').InstallationQuoteContext;
    omadaSubscription?: import('./installation-quote.js').OmadaSubscription;
    plan?: { kind?: 'subscription' | 'wifi' | 'bundle'; site?: string };
    productOptions?: { id: string; name: string; sku?: string; price?: string; coverage?: number }[];
    /** The query behind productOptions, so "model zingine?" can widen the list. */
    optionQuery?: string;
    optionPhotosRequested?: boolean;
    comparingEquipment?: true;
    alternativePhotos?: { category: string; previousProductId?: string; shownIds: string[] };
    billingAccess?: { system: 'wotefy' | 'lubfy' };
    lineDiagnosis?: 'stage' | 'wifi' | 'connected';
    backupSizing?: { equipment?: boolean; hours?: number; totalWatts?: number };
    solarSizing?: { model?: string; hours?: number };
    deviceIdentification?: { purpose: 'help' | 'catalog'; brand?: string; model?: string };
    /** Order of the last model list, so "namba 2" means the second model shown. */
    lastOptionIds?: string[];
    /** What the site must do, collected before a model list is offered. */
    requirements?: { internetMbps?: number; coverageMeters?: number; users?: number;
      obstacles?: 'open' | 'obstructed'; environment?: 'indoor' | 'outdoor' | 'mixed' };
    /** Which planning flow produced the current shortlist. */
    survey?: { waitingFor: 'location' | 'site' | 'users' | 'pass_price' | 'internet_speed' | 'layout'; town?: string; site?: string;
      purpose?: 'viability'; payingDaily?: number; needsEquipment?: boolean };
    planning?: 'mesh' | 'coverage';
    meshSpacingMeters?: number;
    meshSpacingPending?: true;
    coverageExtension?: import('./network-planning.js').CoverageExtension;
    quoteFor?: 'product' | 'plan';
    documentRequest?: import('./quotation.js').DocumentRequest;
    documentReviewPending?: true;
    documentSummary?: string;
    lastDocument?: string;
    issuedProforma?: { number: string; order: import('./installation-quote.js').OrderPreview; summary: string };
    supersededProforma?: true;
    posQuotation?: { number: string; productId: string; quantity: number };
    /** Set while the bot waits for "yes" to its installation/cable offer. */
    awaitingService?: boolean;
    /** Support intake: the problem, the system, and the login email. */
    support?: { problem?: string; system?: 'wotefy' | 'lubfy'; email?: string; waitingFor?: 'problem' | 'email' | 'system' | 'device' | 'check'; attempts?: number; sameEmail?: boolean; checkInstruction?: string; evidenceMediaId?: string; paymentStatus?: string; refundDetail?: string; connectionQuality?: 'scope' | 'speed' | 'signal';
      guestDebitCheck?: true;
      connectionWarning?: true;
      appScope?: 'app' | 'device_setup_reminder';
      portalPreviewPending?: true;
      portalLinkPending?: true;
      transferPending?: true;
      portalConnectivityCheck?: true;
      portalCheckClarified?: true;
      internetAccessCheck?: true;
      wifiDistanceCheck?: true;
      reachStep?: 'distance' | 'obstacles';
      scopeCheck?: true;
      fleetSnapshot?: { online?: number; total?: number; percent?: number; emptyList?: true };
      deviceObservation?: { state: 'online' | 'missing' | 'adopt'; text: string } };
    /** Last completed support intake, kept for the admin alert and audits. */
    lastSupport?: { brandName?: string; siteName?: string; problem?: string; checkResult?: string; system?: 'wotefy' | 'lubfy'; email?: string; sameEmail?: boolean; evidenceMediaId?: string;
      paymentKind?: 'withdrawal';
      verifiedCheck?: { summary: string; checkedAt: string } };
    recentTopic?: string;
    guestDeviceSetup?: true;
    /** Chat language, so a bare model name does not flip the reply to English. */
    language?: 'sw' | 'en';
    /** Explicit choice for replies, including when the customer copies text in another language. */
    preferredLanguage?: 'sw' | 'en';
    /**
     * Open-ended site facts the bot picked up ("coverage_m": "300", "site":
     * "obstructed", "equipment": "EAP 610 · OMADA", "use": "hotel", "budget":
     * "200000"). Stored as text so a new question the shop starts asking does
     * not need a schema change. This is the single home for what the customer
     * told us; identity and consent live in the `customers` table.
     */
    facts?: Record<string, string>;
    /** Why the last answer said what it said, surfaced in the admin playground. */
    trace?: string[];
  };
}

export interface Incoming {
  accountId: string;
  providerId: string;
  image?: { mimetype: string; bytes: Buffer };
  /** A WhatsApp voice note, stored so the worker can read the words out of it. */
  audio?: { mimetype: string; bytes: Buffer };
  jid: string;
  alternateJid?: string;
  name?: string;
  body: string;
  kind: string;
  occurredAt: Date;
  fromMe?: boolean;
  historical?: boolean;
  recovered?: boolean;
  sessionVersion?: number;
  quotedProviderId?: string;
  groupJid?: string;
  taggedConversationId?: string;
  fetchSupportImage?: () => Promise<Incoming['image']>;
}

export function phoneOf(jid: string) {
  return /^(\d{7,15})@s\.whatsapp\.net$/.exec(jid)?.[1];
}

export async function ingest(message: Incoming) {
  return transaction(async client => {
    const { accountId, jid, fromMe } = message;
    let historical = message.historical;
    // Serialize identity resolution and prevent simultaneous support replies for one account.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('ingest:' || $1, 0))", [accountId]);
    const account = await row(client, `SELECT enabled,session_version,
      $2::text=ANY(alert_group_jids) AND alert_groups_version=session_version AND
        alert_groups @> jsonb_build_array(jsonb_build_object('jid',$2::text)) AS group_allowed
      FROM accounts WHERE id=$1 ${message.groupJid ? 'FOR SHARE' : ''}`, [accountId, message.groupJid ?? null]);
    if (!account?.enabled || (message.sessionVersion !== undefined && account.session_version !== message.sessionVersion)) return;
    if (fromMe && await row(client,
      'SELECT 1 FROM outbound WHERE account_id=$1 AND provider_id=$2', [accountId, message.providerId])) return;
    const aliases = [...new Set([jid, message.alternateJid].filter((value): value is string => Boolean(value)))];
    const phone = aliases.map(phoneOf).find(Boolean) ?? null;
    const supportReplyKind = message.kind === 'text' || Boolean(message.groupJid && message.kind === 'image');
    const supportAnchor = message.quotedProviderId || message.groupJid && message.taggedConversationId;
    if (message.groupJid && (!isAlertGroupJid(message.groupJid) ||
        !account.group_allowed || fromMe || historical || message.recovered ||
        !phone || !supportReplyKind || !supportAnchor)) return;
    if (!fromMe && phone && await row(client, 'SELECT 1 FROM admin_numbers WHERE account_id=$1 AND phone=$2',
      [accountId, phone])) {
      if (!historical && supportReplyKind && supportAnchor) {
        await applyAdminSupportReply(client, message, phone);
      }
      if (!historical) log.info({ account: accountId }, 'WhatsApp inbound routed to admin handling');
      return;
    }
    if (message.groupJid) return;
    let conversation = await row<Conversation>(client, `SELECT c.* FROM contact_aliases a
      JOIN conversations c ON c.id=a.conversation_id WHERE a.account_id=$1 AND a.jid=ANY($2)
      ORDER BY (a.jid=$3) DESC LIMIT 1`, [accountId, aliases, phone ? `${phone}@s.whatsapp.net` : jid]);
    if (!conversation) {
      conversation = (await row<Conversation>(client, `INSERT INTO conversations
        (account_id, customer_jid, customer_phone, customer_name, updated_at)
        VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (account_id,customer_jid) DO UPDATE SET customer_jid=EXCLUDED.customer_jid RETURNING *`,
      [accountId, jid, phone, message.name ?? null, message.occurredAt]))!;
    }
    await client.query(`INSERT INTO contact_aliases (account_id,jid,conversation_id)
      SELECT $1, unnest($2::text[]), $3 ON CONFLICT DO NOTHING`, [accountId, aliases, conversation.id]);
    if (message.recovered && !historical) {
      // A reply from the phone or a more recent live turn can supersede an offline delivery.
      historical = Boolean(await row(client, `SELECT 1 FROM messages WHERE conversation_id=$1 AND occurred_at>$2
        AND (direction='outbound' OR kind NOT LIKE 'history:%') LIMIT 1`, [conversation.id, message.occurredAt]));
    }
    if (!fromMe && !historical) {
      // Every real inbound message refreshes the customer 360 record.
      await upsertCustomer(client, accountId, jid, message.occurredAt,
        { phone, name: message.name });
    }
    const inserted = await row(client, `INSERT INTO messages
      (conversation_id, provider_id, direction, actor, body, kind, occurred_at, processing, auto_reply)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (conversation_id,direction,provider_id) DO UPDATE SET processing='pending', auto_reply=EXCLUDED.auto_reply
      WHERE $8='pending' AND messages.processing='done'
        AND ($10::boolean OR messages.received_at > clock_timestamp() - interval '5 minutes')
        AND messages.kind LIKE 'history:%'
      RETURNING id, kind`,
    [conversation.id, message.providerId, fromMe ? 'outbound' : 'inbound', fromMe ? 'admin' : 'customer',
      message.body, historical ? `history:${message.kind}` : message.kind, message.occurredAt,
      historical || fromMe ? 'done' : 'pending', conversation.mode === 'bot', Boolean(message.recovered)]);
    if ((message.image || message.audio) && !fromMe && !historical) {
      // Make the attachment visible to the worker in the same commit as the pending turn.
      const attachment = message.image ?? message.audio!;
      const kind = message.image ? 'image' : 'audio';
      const { bytes, mimetype } = attachment;
      const media = await row(client, `INSERT INTO media
        (account_id,conversation_id,provider_id,kind,mimetype,bytes,size)
        VALUES ($1,$2,$3,$7,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [accountId, conversation.id, message.providerId, mimetype, bytes, bytes.length, kind]);
      if (media) await client.query(`UPDATE messages SET media_id=$3
        WHERE conversation_id=$1 AND provider_id=$2 AND direction='inbound'`,
      [conversation.id, message.providerId, media.id]);
    }
    if (!inserted) {
      if (!historical && !fromMe) log.info({ account: accountId }, 'WhatsApp inbound already in message history');
      return conversation.id;
    }
    if (!historical && inserted.kind.startsWith('history:')) {
      await client.query('UPDATE messages SET kind=$2, received_at=clock_timestamp() WHERE id=$1',
        [inserted.id, message.kind]);
    }
    await client.query(`UPDATE conversations SET
      customer_phone=COALESCE($2::text,customer_phone), customer_name=COALESCE($3::text,customer_name),
      updated_at=GREATEST(updated_at,$4::timestamptz)
      WHERE id=$1 AND ((customer_phone IS NULL AND $2::text IS NOT NULL) OR
        ($3::text IS NOT NULL AND customer_name IS DISTINCT FROM $3) OR updated_at<$4)`,
    [conversation.id, phone, fromMe ? null : message.name ?? null, message.occurredAt]);
    if (!historical) {
      // The inbox needs a recent preview and a real unread counter without joining the message table.
      await client.query(`UPDATE conversations SET last_body=left($2,240),last_at=$3,
        unread_count=unread_count+CASE WHEN $4 THEN 1 ELSE 0 END WHERE id=$1`,
      [conversation.id, message.body, message.occurredAt, !fromMe]);
    }
    if (fromMe && !historical) {
      // A message sent from another linked device (phone, or an automated
      // notifier sharing the number) arrives as fromMe. Only treat it as a
      // human takeover when the customer actually just wrote, so scheduled
      // billing/withdrawal notices cannot silence the bot for hours.
      const answering = await row(client, `SELECT 1 FROM messages WHERE conversation_id=$1 AND direction='inbound'
        AND occurred_at > $2::timestamptz - interval '3 hours' LIMIT 1`, [conversation.id, message.occurredAt]);
      if (conversation.mode === 'human' || answering) await setMode(client, conversation.id, 'human');
    }
    if (!historical && !fromMe) log.info({ account: accountId, message: inserted.id, mode: conversation.mode },
      'WhatsApp inbound queued for processing');
    return conversation.id;
  });
}

export async function setMode(client: PoolClient, id: string, mode: Conversation['mode'], pendingHandoff = false) {
  await client.query(`UPDATE conversations SET mode=$2,
    human_since=CASE WHEN $2='human' THEN now() ELSE NULL END,
    memory=CASE WHEN $2='human' AND $3::boolean THEN memory || '{"handoffPending":true}'::jsonb
      WHEN $2='bot' THEN memory - 'handoffPending' - 'humanReplyRequested' ELSE memory - 'handoffPending' END, updated_at=now() WHERE id=$1`, [id, mode, pendingHandoff]);
  if (mode === 'human') {
    await client.query(`UPDATE outbound SET state='canceled',reason='human_takeover'
      WHERE conversation_id=$1 AND origin IN ('bot','handoff') AND state IN ('queued','sending')`, [id]);
  }
  await client.query(`UPDATE messages SET auto_reply=$2
    WHERE conversation_id=$1 AND direction='inbound' AND processing='pending'`, [id, mode === 'bot']);
}

export async function enqueue(client: PoolClient, item: {
  accountId: string; conversationId: string; jid: string; body: string;
  origin: 'bot' | 'admin' | 'alert' | 'handoff'; imageUrl?: string; requestKey?: string;
  document?: { id: string; name: string; hash: string };
  supportReply?: boolean;
  replyAnchor?: string;
}) {
  const providerId = '3EB0' + randomBytes(10).toString('hex').toUpperCase();
  return row(client, `INSERT INTO outbound (account_id, conversation_id, jid, body, origin, image_url, provider_id, request_key, document_id, document_name, document_hash, support_reply, reply_anchor_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (conversation_id,request_key) DO NOTHING RETURNING id,state`,
  [item.accountId, item.conversationId, item.jid, item.body, item.origin, item.imageUrl ?? null, providerId,
    item.requestKey ?? null, item.document?.id ?? null, item.document?.name ?? null, item.document?.hash ?? null,
    item.supportReply ?? false, item.replyAnchor ?? null]);
}

export function recipient(conversation: Conversation) {
  return conversation.customer_jid;
}

async function applyAdminSupportReply(client: PoolClient, message: Incoming, phone: string) {
  const alertJid = message.groupJid ?? phone + '@s.whatsapp.net';
  const alert = await row<{ conversation_id: string; alert_at: string }>(client, `SELECT conversation_id,
    created_at::text AS alert_at FROM outbound
    WHERE account_id=$1 AND jid=$2 AND origin='alert' AND support_reply AND state='sent'
      AND (provider_id=$3 OR ($3::text IS NULL AND conversation_id=$4::bigint))
    ORDER BY created_at DESC,id DESC LIMIT 1`,
  [message.accountId, alertJid, message.quotedProviderId ?? null, message.groupJid ? message.taggedConversationId ?? null : null]);
  if (!alert) return;
  const group = Boolean(message.groupJid);
  const exact = adminSupportAction(message.body, group);
  if (exact?.kind === 'internal') return;

  const conversation = await row<Conversation>(client, `SELECT * FROM conversations
    WHERE id=$1 AND account_id=$2 FOR NO KEY UPDATE`, [alert.conversation_id, message.accountId]);
  if (!conversation) return;
  const requestKey = 'whatsapp-support:' + createHash('sha256').update(phone + ':' + message.providerId).digest('hex');
  const to = recipient(conversation);
  const confirm = (body: string) => enqueue(client, {
    accountId: message.accountId, conversationId: conversation.id, jid: alertJid,
    origin: 'alert', body, requestKey: requestKey + ':ack',
  });
  if (await row(client, 'SELECT 1 FROM outbound WHERE conversation_id=$1 AND request_key=$2',
    [conversation.id, requestKey + ':ack'])) return;
  const newer = await row(client, `SELECT 1 FROM outbound WHERE conversation_id=$1
    AND support_reply AND state IN ('queued','sending','sent') AND created_at>$2::timestamptz LIMIT 1`,
  [conversation.id, alert.alert_at]);
  const previous = conversation.memory.supportUpdate;
  const closedAfterAlert = previous?.status === 'resolved' && previous.resolvedAt &&
    Date.parse(previous.resolvedAt) >= Date.parse(alert.alert_at);
  if (newer || closedAfterAlert || (previous?.alertAt === alert.alert_at && ['resolved', 'resolution_queued', 'awaiting_confirmation', 'reopened'].includes(previous.status))) {
    await confirm('Kesi hii imefungwa au kuna arifa mpya zaidi. Fungua Inbox uangalie mazungumzo ya sasa.');
    return;
  }
  if (await customerOptedOut(client, message.accountId, conversation.customer_jid)) {
    await confirm('Mteja amesitisha ujumbe wa bot. Taarifa haijatumwa.');
    return;
  }
  const action = exact ?? await understandAdminSupportReply(message.body, group);
  if (action?.kind === 'internal') return;
  if (!action) {
    await confirm('Niambie kama suala limetatuliwa, taarifa gani zinahitajika, au ujumbe gani nimfikishie mteja.');
    return;
  }
  const english = conversation.memory.language === 'en';
  if (action.kind === 'progress') {
    const queued = await enqueue(client, {
      accountId: message.accountId, conversationId: conversation.id, jid: to, origin: 'admin',
      body: english ? 'Our support team is working on your case. We’ll share an update here when we have more information.'
        : 'Timu yetu ya msaada inaendelea kushughulikia tatizo lako. Tutakujulisha hapa tukipata taarifa zaidi.',
      requestKey: 'support-progress:' + alert.alert_at,
    });
    if (queued) await cancelFollowUps(client, conversation.id, ['handoff_ping']);
    if (queued && !(previous?.status === 'details' && previous.alertAt === alert.alert_at)) {
      await client.query(`UPDATE conversations SET memory=memory || $2::jsonb,updated_at=now()
        WHERE id=$1`, [conversation.id, { supportUpdate: { status: 'progress', alertAt: alert.alert_at, owner: phone } }]);
    }
    await confirm(queued ? `Taarifa ya kazi inayoendelea imewekwa kwenye foleni ya WhatsApp kwa mteja wa chat #${conversation.id}.`
      : `Taarifa ya kazi inayoendelea tayari iliandaliwa kwa chat #${conversation.id}.`);
    return;
  }
  const body = action.kind === 'reply' ? action.text
    : action.kind === 'details'
      ? (english ? '*We need a few details to continue*' : '*Taarifa zinazohitajika kwa ombi lako*') + '\n\n' + action.text
      : [
        english ? '*Update from support*\nThe team has reported that the issue is resolved.'
          : '*Taarifa kutoka timu ya support*\nTimu imethibitisha kuwa tatizo limetatuliwa.',
        action.text,
        english ? 'Could you try it again and tell us whether it’s working now?'
          : 'Unaweza kujaribu tena kisha utuambie kama sasa inafanya kazi?',
      ].filter(Boolean).join('\n\n');
  const image = group && message.kind === 'image' ? message.image ?? await message.fetchSupportImage?.() : undefined;
  const attachment = image && await row<{ id: string }>(client, `INSERT INTO media
    (account_id,conversation_id,provider_id,kind,mimetype,bytes,size)
    VALUES ($1,$2,$3,'image',$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
  [message.accountId, conversation.id, message.providerId, image.mimetype, image.bytes, image.bytes.length]);
  const queued = await enqueue(client, {
    accountId: message.accountId, conversationId: conversation.id, jid: to,
    origin: 'admin', body: body.slice(0, attachment ? 1000 : 3500), requestKey,
    imageUrl: attachment ? 'csbot-media:' + attachment.id : undefined,
  });
  if (!queued) return;
  if (action.kind === 'resolved') {
    await cancelFollowUps(client, conversation.id, ['handoff_ping', 'post_support']);
    await client.query(`UPDATE conversations SET memory=(memory - 'support') || $2::jsonb,updated_at=now()
      WHERE id=$1`, [conversation.id, { supportUpdate: { status: 'resolution_queued', alertAt: alert.alert_at, owner: phone, outboundId: queued.id } }]);
  } else if (action.kind === 'details') {
    await client.query(`UPDATE conversations SET memory=memory || $2::jsonb,updated_at=now() WHERE id=$1`,
      [conversation.id, { supportUpdate: { status: 'details', alertAt: alert.alert_at, owner: phone } }]);
  }
  await confirm(`Taarifa imewekwa kwenye foleni ya WhatsApp kwa mteja wa chat #${conversation.id}.` +
    (message.kind === 'image' && !attachment ? ' Picha haikuweza kuambatanishwa.' : ''));
}

export async function copyInvoiceToAdmins(
  client: PoolClient, input: { accountId: string; conversationId: string; outboundId: string;
    customerJid: string; customerName?: string | null; customerPhone?: string | null;
    document: { id: string; name: string; hash: string } },
) {
  const admins = await client.query<{ phone: string }>('SELECT phone FROM admin_numbers WHERE account_id=$1', [input.accountId]);
  const customerPhone = input.customerPhone ?? phoneOf(input.customerJid);
  const customer = input.customerName?.replace(/\s+/g, ' ').trim();
  const label = /^Proforma-PF-/i.test(input.document.name) ? 'Proforma' : 'Invoice';
  const body = [
    `*CSbot | ${label} imetumwa kwa mteja*`,
    `*Mazungumzo* #${input.conversationId}`,
    customer && `*Mteja* ${customer}`,
    customerPhone && `*WhatsApp* +${customerPhone}`,
    `*${label}* ${input.document.name}`,
  ].filter(Boolean).join('\n');
  for (const { phone } of admins.rows) {
    if (phone === customerPhone || phone + '@s.whatsapp.net' === input.customerJid) continue;
    await enqueue(client, {
      accountId: input.accountId, conversationId: input.conversationId, jid: phone + '@s.whatsapp.net',
      origin: 'alert', body, document: input.document, requestKey: `invoice-copy:${input.outboundId}:${phone}`,
    });
  }
}

export async function handleHandoffFeedback(
  client: PoolClient, conversation: Conversation, text: string,
  previous: { direction: string; actor: string; body: string } | undefined, messageIds: string[],
) {
  const status = conversation.memory.supportUpdate?.status;
  if (status && status !== 'reopened' || previous?.direction !== 'outbound' || previous.actor !== 'bot') return false;
  const feedback = handoffPromptResponse(text, previous.body);
  if (!feedback) return false;
  const english = previous.body === handoffPrompt.en;
  const say = (sw: string, en: string) => english ? en : sw;
  await cancelFollowUps(client, conversation.id, ['handoff_ping']);
  const waiting = feedback === 'waiting';
  const notified = waiting && await alertAdmins(client, conversation, 'Mteja bado anasubiri msaada', undefined, 'awaiting_help');
  const body = waiting
    ? notified
      ? say('Asante kwa kunijulisha. Nimeikumbusha timu kuwa bado unasubiri msaada.',
        'Thanks for letting me know. I’ve reminded the team that you’re still waiting for help.')
      : say('Asante kwa kunijulisha. Nimepokea taarifa kuwa bado unasubiri msaada.',
        'Thanks for letting me know. I’ve recorded that you’re still waiting for help.')
    : say('Asante kwa kuthibitisha kuwa umepata msaada. Ukiwa na swali jingine, tutaendelea hapa.',
      'Thanks for letting me know you received help. We can continue here if you have another question.');
  await enqueue(client, { accountId: conversation.account_id, conversationId: conversation.id, jid: recipient(conversation),
    origin: 'handoff', body });
  await client.query("UPDATE messages SET processing='done' WHERE id=ANY($1::bigint[])", [messageIds]);
  return true;
}

export async function alertAdmins(
  client: PoolClient, conversation: Conversation, title: string, imageUrl?: string, supportStatus?: SupportAlertStatus,
  handoff = false, staffNote?: string,
) {
  const { id, account_id: accountId, memory } = conversation;
  const admins = await client.query<{ phone: string }>('SELECT phone FROM admin_numbers WHERE account_id=$1', [accountId]);
  const support = memory.documentSummary ? undefined : memory.support ?? memory.lastSupport;
  const groups = (await client.query<{ jid: string }>(`SELECT configured.jid FROM accounts
    CROSS JOIN LATERAL unnest(alert_group_jids) AS configured(jid)
    WHERE id=$1 AND alert_groups_version=session_version
      AND alert_groups @> jsonb_build_array(jsonb_build_object('jid',configured.jid))`, [accountId])).rows;
  if (!admins.rows.length && !groups.length) {
    log.warn({ conversation: id, account: accountId }, 'No admin destination configured for this alert');
    return false;
  }
  const customer = [conversation.customer_name, conversation.customer_phone, `chat #${id}`].filter(Boolean).join(' · ');
  const subject = memory.documentSummary ? 'Mauzo ya Connect Solution' : support?.system
    ? `Msaada wa kiufundi · ${support.system === 'wotefy' ? 'WoteFy' : 'LubFy'}`
    : (memory.quoteFor === 'plan' ? memory.system : memory.product?.name ?? memory.system)
      ?? 'Bidhaa au huduma inahitaji kufafanuliwa';
  const detail = [
    staffNote,
    memory.documentSummary,
    support?.problem && 'Tatizo: ' + support.problem,
    !memory.support && memory.lastSupport?.checkResult && support && 'Matokeo ya ukaguzi: ' + memory.lastSupport.checkResult,
    support?.email && 'Email ya akaunti: ' + support.email,
    !memory.documentSummary && !support && memory.lastQuote && 'Bei ya kumbukumbu: ' + memory.lastQuote,
    !memory.documentSummary && !support && memory.recentTopic?.slice(0, 280),
  ].filter(Boolean).join('\n');
  const body = supportStatus && support
    ? supportAdminMessage(conversation, support, supportStatus, Boolean(imageUrl))
    : `CSbot — ${title}\n${customer}\n${subject}${detail ? '\n' + detail : ''}`;
  const supportReply = handoff || Boolean(supportStatus && support);
  for (const admin of admins.rows) {
    await enqueue(client, { accountId, conversationId: id, jid: admin.phone + '@s.whatsapp.net',
      body: supportReply
        ? body + '\n\nJibu arifa hii ueleze kilichofanyika au taarifa unazohitaji kutoka kwa mteja.'
        : body,
      origin: 'alert', imageUrl, supportReply });
  }
  for (const group of groups) await enqueue(client, {
    accountId, conversationId: id, jid: group.jid, origin: 'alert', imageUrl, supportReply,
    body: supportReply
      ? body + '\n\nAdmin aliyeidhinishwa anaweza kutumia Reply au kutag CSbot pamoja na chat #' + id +
        '. Eleza kama tatizo linashughulikiwa, limetatuliwa au taarifa gani zinahitajika. Kwa picha ya kumtumia mteja, eleza atakachoona au ujumbe wa kuambatanisha.'
      : body,
  });
  return true;
}

/* ------------------------------------------------------------------------- *
 * Customer 360 and follow-ups
 * ------------------------------------------------------------------------- */

/**
 * One identity record per WhatsApp number. Called on every inbound message so
 * first_seen/last_seen stay honest and a renamed contact updates the record.
 */
export async function upsertCustomer(
  client: PoolClient, accountId: string, jid: string, seen: Date,
  identity: { phone?: string | null; name?: string | null },
) {
  await client.query(`INSERT INTO customers (account_id,jid,phone,name,first_seen,last_seen)
    VALUES ($1,$2,$3,$4,$5,$5)
    ON CONFLICT (account_id,jid) DO UPDATE SET
      phone = COALESCE(EXCLUDED.phone, customers.phone),
      name  = COALESCE(EXCLUDED.name,  customers.name),
      last_seen = GREATEST(customers.last_seen, EXCLUDED.last_seen)`,
  [accountId, jid, identity.phone ?? null, identity.name ?? null, seen]).catch(error =>
    log.debug({ code: (error as Error).name }, 'Customer record not upserted'));
}

/** Refresh activity and what the bot has since learned (language, segment). */
export async function enrichCustomer(
  client: PoolClient, accountId: string, jid: string,
  patch: { language?: string; email?: string; segment?: string },
) {
  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (column: string, value: string | undefined) => {
    if (value) { sets.push(`${column}=COALESCE($${values.length + 1},${column})`); values.push(value); }
  };
  add('language', patch.language); add('email', patch.email); add('segment', patch.segment);
  if (!sets.length) return;
  await client.query(`UPDATE customers SET ${sets.join(', ')} WHERE account_id=$${values.length + 1} AND jid=$${values.length + 2}`,
    [...values, accountId, jid]).catch(error =>
    log.debug({ code: (error as Error).name }, 'Customer record not enriched'));
}

/** Has this number asked the bot to leave it alone? */
export async function customerOptedOut(client: PoolClient, accountId: string, jid: string) {
  const found = await row<{ opted_out: boolean }>(client,
    'SELECT opted_out FROM customers WHERE account_id=$1 AND jid=$2', [accountId, jid]);
  return found?.opted_out ?? false;
}

export async function setCustomerOptedOut(client: PoolClient, accountId: string, jid: string, out = true) {
  await client.query(`INSERT INTO customers (account_id,jid,opted_out,opted_out_at,last_seen)
    VALUES ($1,$2,$3,CASE WHEN $3 THEN now() ELSE NULL END,now())
    ON CONFLICT (account_id,jid) DO UPDATE SET opted_out=$3,
      opted_out_at=CASE WHEN $3 THEN now() ELSE NULL END, last_seen=now()`,
  [accountId, jid, out]);
}

export type FollowUpKind = 'quote_nudge' | 'payment_reminder' | 'handoff_ping' | 'post_support';

/** Schedule one follow-up, replacing an open one of the same kind for this chat. */
export async function scheduleFollowUp(
  client: PoolClient, input: {
    accountId: string; conversationId: string; jid: string;
    kind: FollowUpKind; body: string; at: Date;
  },
) {
  await client.query(`INSERT INTO follow_ups (account_id,conversation_id,jid,kind,body,scheduled_at)
    VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (conversation_id,kind) WHERE sent_at IS NULL AND canceled_at IS NULL
      DO UPDATE SET body=EXCLUDED.body, scheduled_at=EXCLUDED.scheduled_at`,
  [input.accountId, input.conversationId, input.jid, input.kind, input.body, input.at]).catch(error =>
    log.debug({ code: (error as Error).name }, 'Follow-up not scheduled'));
}

/** A reply that advances the chat makes the queued nudges for those kinds moot. */
export async function cancelFollowUps(
  client: PoolClient, conversationId: string, kinds: FollowUpKind[] = ['quote_nudge', 'payment_reminder', 'handoff_ping', 'post_support'],
) {
  await client.query(`UPDATE follow_ups SET canceled_at=now()
    WHERE conversation_id=$1 AND kind=ANY($2::text[]) AND sent_at IS NULL AND canceled_at IS NULL`,
  [conversationId, kinds]).catch(error =>
    log.debug({ code: (error as Error).name }, 'Follow-ups not canceled'));
}

/** Follow-ups whose time has come, for the worker sweep to enqueue. */
export async function dueFollowUps(client: PoolClient, limit: number) {
  const found = await client.query<{ id: string; account_id: string; conversation_id: string; jid: string; kind: FollowUpKind; body: string; created_at: Date }>(
    `SELECT f.id,f.account_id,f.conversation_id,f.jid,f.kind,f.body,f.created_at
      FROM follow_ups f JOIN conversations c ON c.id=f.conversation_id
      WHERE f.sent_at IS NULL AND f.canceled_at IS NULL AND f.scheduled_at <= now()
      ORDER BY f.scheduled_at,f.id LIMIT $1 FOR NO KEY UPDATE OF c SKIP LOCKED`, [limit]);
  return found.rows;
}

export async function markFollowUpSent(client: PoolClient, id: string) {
  await client.query('UPDATE follow_ups SET sent_at=now() WHERE id=$1', [id]).catch(error =>
    log.debug({ code: (error as Error).name }, 'Follow-up not marked sent'));
}
