import assert from 'node:assert/strict';
import test from 'node:test';
import { protectSignalLogs } from '../dist/signal-log.js';

test('Signal session logs omit keys and detailed errors while unrelated logs still work', () => {
  const entries = [];
  const record = (...args) => entries.push(args);
  const output = { info: record, warn: record, error: record };
  protectSignalLogs(output);
  const session = { currentRatchet: { rootKey: 'fixture' } };
  output.info('Closing session:', session);
  output.info('Opening session:', session);
  output.info('Removing old closed session:', session);
  output.warn('Session already closed', session);
  output.error('Session error: contains sensitive details', 'stack');
  output.warn('Something else', { code: 'EOTHER' });
  assert.deepEqual(entries, [
    ['Closing session:'],
    ['Opening session:'],
    ['Removing old closed session:'],
    ['Session already closed'],
    ['Signal session error'],
    ['Something else', { code: 'EOTHER' }],
  ]);
});
