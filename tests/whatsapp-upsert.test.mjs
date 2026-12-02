import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyWhatsAppUpsert, reconnectDrainMs } from '../dist/whatsapp-upsert.js';

const receivedAt = Date.UTC(2026, 11, 2, 6, 30);
const timestamp = receivedAt / 1000;

test('fresh WhatsApp messages delivered during reconnect enter the live reply flow', () => {
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 10, receivedAt), 'live');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 300, receivedAt), 'live');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp + 5, receivedAt), 'live');
});

test('old, undated, future-dated and self-sent append messages stay historical', () => {
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 301, receivedAt), 'history');
  assert.equal(classifyWhatsAppUpsert('append', false, NaN, receivedAt), 'history');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp + 61, receivedAt), 'history');
  assert.equal(classifyWhatsAppUpsert('append', true, timestamp, receivedAt), 'history');
});

test('notify upserts stay live independently of append policy', () => {
  assert.equal(classifyWhatsAppUpsert('notify', false, timestamp - 301, receivedAt), 'live');
  assert.equal(classifyWhatsAppUpsert('notify', true, NaN, receivedAt), 'live');
});

test('a confirmed outage recovers older direct messages only during the reconnect window', () => {
  const recovery = { from: receivedAt - 20 * 60_000, until: receivedAt + reconnectDrainMs };
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 12 * 60, receivedAt, recovery), 'recovered');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 22 * 60, receivedAt, recovery), 'history');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 31 * 60, receivedAt,
    { ...recovery, from: receivedAt - 40 * 60_000 }), 'history');
  assert.equal(classifyWhatsAppUpsert('append', false, timestamp - 12 * 60, recovery.until + 1, recovery), 'history');
  assert.equal(classifyWhatsAppUpsert('append', true, timestamp - 12 * 60, receivedAt, recovery), 'history');
});
