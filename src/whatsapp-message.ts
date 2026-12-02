import type { proto } from 'baileys';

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
