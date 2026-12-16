import assert from 'node:assert/strict';
import test from 'node:test';
import { customerMessageContent, whatsappMessageText, emptyWhatsAppRichMessage, supportMessageContext, taggedSupportConversation } from '../dist/whatsapp-message.js';

test('WhatsApp templates and interactive responses retain visible customer text', () => {
  assert.equal(whatsappMessageText({ templateMessage: { hydratedTemplate: { hydratedContentText: ' Naomba bei ya EAP 650 ' } } }),
    'Naomba bei ya EAP 650');
  assert.equal(whatsappMessageText({ templateMessage: { hydratedFourRowTemplate: { hydratedContentText: 'Nahitaji kujua LubFy' } } }),
    'Nahitaji kujua LubFy');
  assert.equal(whatsappMessageText({ templateMessage: { interactiveMessageTemplate: { body: { text: 'Nataka kuanza biashara ya Wi-Fi' } } } }),
    'Nataka kuanza biashara ya Wi-Fi');
  assert.equal(whatsappMessageText({ conversation: ' ', templateButtonReplyMessage: { selectedDisplayText: 'Tuma picha', selectedId: 'SKU_44' } }),
    'Tuma picha');
  assert.equal(whatsappMessageText({ interactiveResponseMessage: { body: { text: 'Nahitaji ushauri' }, nativeFlowResponseMessage: { paramsJson: '{"id":"42"}' } } }),
    'Nahitaji ushauri');
  assert.equal(whatsappMessageText({ imageMessage: { caption: 'Nabonyeza wapi hapo?' } }), 'Nabonyeza wapi hapo?');
});

test('empty rich messages never interpret internal metadata as the customer request', () => {
  assert.equal(whatsappMessageText({ templateButtonReplyMessage: { selectedId: 'order_create' } }), undefined);
  assert.equal(whatsappMessageText({ interactiveResponseMessage: { nativeFlowResponseMessage: { paramsJson: '{"id":"42"}' } } }), undefined);
  assert.equal(emptyWhatsAppRichMessage('[WhatsApp template]'), true);
  assert.equal(emptyWhatsAppRichMessage('[WhatsApp interactiveResponse]'), true);
  assert.equal(emptyWhatsAppRichMessage('[WhatsApp template]\nBei gani?'), false);
  assert.equal(emptyWhatsAppRichMessage('[WhatsApp image]'), false);
});

test('a reply to an alert photo and a new quoted photo use the correct quote and attachment', () => {
  const oldPhoto = { mimetype: 'image/png' };
  const contextInfo = { stanzaId:'case-alert', quotedMessage:{ imageMessage:oldPhoto } };
  const text = supportMessageContext({ extendedTextMessage:{ text:'Solved',contextInfo } });
  assert.equal(text.context.stanzaId,'case-alert');
  assert.equal(text.image,undefined);
  const newPhoto = { mimetype:'image/jpeg',caption:'Mjibu hivi: Hii ni hali ya kifaa.',contextInfo };
  const image = supportMessageContext({ imageMessage:newPhoto });
  assert.equal(image.image,newPhoto);
  assert.equal(image.body,newPhoto.caption);
  assert.equal(supportMessageContext({ imageMessage:{ caption:'Tume solve' } }),undefined);
});

test('an unquoted group update requires a real bot mention and exactly one case reference', () => {
  assert.deepEqual(taggedSupportConversation('@255700100002 chat #12 Solved',true),
    {conversationId:'12',body:'@255700100002  Solved'});
  assert.equal(taggedSupportConversation('@255700100002 chat #12 Solved',false),undefined);
  assert.equal(taggedSupportConversation('@255700100002 Solved',true),undefined);
  assert.equal(taggedSupportConversation('@255700100002 chat #12 chat #34 Solved',true),undefined);
});

test('sender key alongside a group turn preserves its text, reply context or media', () => {
  const key = { senderKeyDistributionMessage: {}, messageContextInfo: {} };
  assert.equal(customerMessageContent(key), undefined);
  for (const payload of [{ conversation: 'Vocha?' }, { extendedTextMessage: { text: 'ndio', contextInfo: { stanzaId: 'abc' } } }, { audioMessage: {} }]) {
    assert.deepEqual(customerMessageContent({ ...key, ...payload }), payload);
  }
});
