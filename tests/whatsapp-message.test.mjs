import assert from 'node:assert/strict';
import test from 'node:test';
import { whatsappMessageText, emptyWhatsAppRichMessage } from '../dist/whatsapp-message.js';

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
