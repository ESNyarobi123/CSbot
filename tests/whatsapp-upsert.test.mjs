import assert from 'node:assert/strict';
import test from 'node:test';
import { isHistoricalUpsert } from '../dist/whatsapp-upsert.js';

const receivedAt = Date.UTC(2026, 11, 2, 6, 30);
const timestamp = receivedAt / 1000;

test('fresh WhatsApp messages delivered during reconnect enter the live reply flow', () => {
  assert.equal(isHistoricalUpsert('append', false, timestamp - 10, receivedAt), false);
  assert.equal(isHistoricalUpsert('append', false, timestamp - 300, receivedAt), false);
  assert.equal(isHistoricalUpsert('append', false, timestamp + 5, receivedAt), false);
});

test('old, undated, future-dated and self-sent append messages stay historical', () => {
  assert.equal(isHistoricalUpsert('append', false, timestamp - 301, receivedAt), true);
  assert.equal(isHistoricalUpsert('append', false, NaN, receivedAt), true);
  assert.equal(isHistoricalUpsert('append', false, timestamp + 61, receivedAt), true);
  assert.equal(isHistoricalUpsert('append', true, timestamp, receivedAt), true);
});

test('notify upserts stay live independently of append policy', () => {
  assert.equal(isHistoricalUpsert('notify', false, timestamp - 301, receivedAt), false);
  assert.equal(isHistoricalUpsert('notify', true, NaN, receivedAt), false);
});
