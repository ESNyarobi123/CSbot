import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'postgres://localhost/test';
const { groupHelp, groupImageHelp } = await import('../dist/group-help.js');

test('customer group answers use the configured platform and its actual voucher steps', () => {
  assert.match(groupHelp('Nawezaje kutengeneza vocha?', 'wotefy', false), /Generate vouchers/);
  assert.match(groupHelp('Nawezaje kutengeneza vocha?', 'lubfy', false), /Add voucher/);
  assert.equal(groupHelp('Nawezaje kutengeneza vocha kwenye WoteFy?', 'lubfy', false), undefined);
});

test('a technical problem can get a first step without a question mark', () => {
  assert.match(groupHelp('Portal haifunguki kwenye simu', 'wotefy', false), /browser/);
});

test('ordinary chatter, unrelated questions and account details do not trigger public replies', () => {
  for (const body of ['Habari za jioni', 'Hali ya hewa ikoje?', 'Nawezaje kutengeneza vocha? Email yangu ni test@example.com',
    'Mbona portal haifunguki? Namba yangu ni 0712 345 678', 'Mbona salio halionekani?']) {
    assert.equal(groupHelp(body, 'lubfy', false), undefined);
  }
});

test('screenshots use only verified support categories and never repeat image text', () => {
  const screen = { kind: 'error', screenProblem: 'device_pending', screenSystem: 'wotefy',
    confidence: 0.95, summary: 'Customer account test@example.com' };
  assert.match(groupImageHelp(screen, '', 'wotefy'), /Omada Controller/);
  assert.doesNotMatch(groupImageHelp(screen, '', 'wotefy'), /example.com/);
  assert.equal(groupImageHelp(screen, '', 'lubfy'), undefined);
  assert.equal(groupImageHelp({ ...screen, confidence: 0.2 }, '', 'wotefy'), undefined);
  assert.equal(groupImageHelp({ ...screen, kind: 'receipt', screenProblem: undefined }, '', 'wotefy'), undefined);
});
