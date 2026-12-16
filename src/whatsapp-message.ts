import { normalizeMessageContent, type proto } from 'baileys';

export function customerMessageContent(message: proto.IMessage | null | undefined) {
  if (message?.senderKeyDistributionMessage) {
    const { senderKeyDistributionMessage, messageContextInfo, ...payload } = message;
    if (!Object.values(payload).some(value => value != null)) return;
    return normalizeMessageContent(payload);
  }
  return normalizeMessageContent(message);
}

export function supportMessageContext(message: proto.IMessage | null | undefined) {
  const content = message?.extendedTextMessage ?? message?.imageMessage;
  const context = content?.contextInfo;
  if (!context) return;
  const image = message?.extendedTextMessage ? undefined : message?.imageMessage ?? undefined;
  return { context, image, body: (image?.caption ?? message?.extendedTextMessage?.text ?? '').trim() };
}

export function taggedSupportConversation(body: string, addressedBot: boolean) {
  if (!addressedBot) return;
  const ids = [...body.matchAll(/\bchat\s*#([1-9]\d{0,17})\b/gi)];
  if (ids.length !== 1) return;
  return { conversationId: ids[0][1], body: body.replace(ids[0][0], '').trim() };
}

export function whatsappMessageText(message: proto.IMessage) {
  const template = message.templateMessage;
  // Read only text shown to the customer. Button IDs and flow JSON are internal payloads.
  return [message.conversation, message.extendedTextMessage?.text, message.imageMessage?.caption,
    message.videoMessage?.caption, message.documentMessage?.caption, message.buttonsResponseMessage?.selectedDisplayText,
    message.templateButtonReplyMessage?.selectedDisplayText, message.listResponseMessage?.title,
    message.interactiveResponseMessage?.body?.text, message.buttonsMessage?.contentText, message.listMessage?.description,
    template?.hydratedTemplate?.hydratedContentText, template?.hydratedFourRowTemplate?.hydratedContentText,
    template?.interactiveMessageTemplate?.body?.text, message.interactiveMessage?.body?.text,
  ].find(value => typeof value === 'string' && value.trim())?.trim();
}

export function emptyWhatsAppRichMessage(body: string) {
  return /^\[WhatsApp (?:template(?:ButtonReply)?|buttons(?:Response)?|list(?:Response)?|interactive(?:Response)?)\]$/i.test(body.trim());
}
