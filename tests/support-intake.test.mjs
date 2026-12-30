import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.CSOLUTION_POS_DB_URL;

// Built output, the same module the worker loads.
const { supportIntake, supportQuestion, supportSummary, emailOf } = await import('../dist/assistant.js');
const { relevantKnowledge } = await import('../dist/assistant.js');
const { supportProgress, handoffPrompt, handoffPromptResponse } = await import('../dist/support.js');
const { handleHandoffFeedback } = await import('../dist/store.js');
const { adminSupportAction } = await import('../dist/admin-support.js');

test('group assignments stay internal while a tagged resolution still reaches support routing', () => {
  for (const body of ['@255700100009 shughulikia hili', 'Naomba Asha ashughulikie case hii', 'John please fix this',
    '@255700100009', 'Solved? @255700100009', 'Sawa', '👍']) {
    assert.deepEqual(adminSupportAction(body,true),{kind:'internal'}, body);
  }
  assert.deepEqual(adminSupportAction('@255700100009 Solved',true),{kind:'resolved',text:''});
  assert.deepEqual(adminSupportAction('Tume solve, portal inafunguka sasa @255700100009',true),
    {kind:'resolved',text:'portal inafunguka sasa'});
  assert.deepEqual(adminSupportAction('@255700100009 Mjibu hivi: Unaweza kujaribu tena?',true),
    {kind:'reply',text:'Unaweza kujaribu tena?'});
});

test('ordinary case wording distinguishes a completed fix, work in progress and a customer update', () => {
  for (const body of ['hii inshu solve','hii shidaimetatuliwa','Tatizo limetatuliwa','Hili tatizo limeshatatuliwa',
    'Hii issue imesolve','The issue has been resolved','Tumesha solve']) {
    assert.deepEqual(adminSupportAction(body,true),{kind:'resolved',text:''},body);
  }
  for (const body of ['inashughulikiwa','Hii inshu inashughulikiwa','Tatizo linafanyiwa kazi',
    'hii shidainashughulikiwa', 'This issue is in progress', 'We’re working on it']) {
    assert.deepEqual(adminSupportAction(body,true),{kind:'progress'},body);
  }
  for (const body of ['Bado haijasolve', 'Inashughulikiwa?', 'Asha, shughulikia hii case',
    'Issue not solved yet','Tume solve lakini bado haifanyi kazi','Hii issue solved?']) {
    assert.deepEqual(adminSupportAction(body,true),{kind:'internal'},body);
  }
  assert.deepEqual(adminSupportAction('Mwambie mteja kuwa kesi bado inashughulikiwa',true),
    {kind:'reply',text:'kesi bado inashughulikiwa'});
});

const sw = (text) => text;
const say = (swText, _en) => swText;

test('a short handoff response only applies immediately after the help check-in', () => {
  assert.equal(handoffPromptResponse('Hapana mkuu',handoffPrompt.sw),'waiting');
  assert.equal(handoffPromptResponse('Not yet, thanks',handoffPrompt.en),'waiting');
  assert.equal(handoffPromptResponse('Ndiyo asante',handoffPrompt.sw),'received');
  assert.equal(handoffPromptResponse('Hapana, bado sijapata msaada mkuu 🙏',handoffPrompt.sw),'waiting');
  assert.equal(handoffPromptResponse('Nasubiria bado',handoffPrompt.sw),'waiting');
  assert.equal(handoffPromptResponse("No, I haven't heard back yet",handoffPrompt.en),'waiting');
  assert.equal(handoffPromptResponse('Ndiyo, nimesaidika asante sana',handoffPrompt.sw),'received');
  assert.equal(handoffPromptResponse('Hapana, bei ya EAP 650 ni ngapi?',handoffPrompt.sw),undefined);
  assert.equal(handoffPromptResponse('Hapana','Umejaribu kuwasha kifaa?'),undefined);
});

test('a check-in reply routes to the existing case even when the bot resumes the chat', async () => {
  const statements = [];
  const client = { query: async (sql, values) => {
    statements.push({sql,values});
    return {rows:sql.startsWith('SELECT phone') ? [{phone:'255700000001'}] : []};
  } };
  const previous = {direction:'outbound',actor:'bot',body:handoffPrompt.sw};
  const conversation = {id:'1',account_id:'a',customer_jid:'customer@s.whatsapp.net',
    mode:'bot',memory:{lastSupport:{system:'wotefy',problem:'Portal haifunguki'}}};
  assert.equal(await handleHandoffFeedback(client,conversation,'Hapana, bado sijasaidiwa',previous,['4']),true);
  const replies = statements.filter(item=>item.sql.startsWith('INSERT INTO outbound')).map(item=>item.values);
  assert.deepEqual(replies.map(values=>values[4]),['alert','handoff']);
  assert.match(replies[0][3],/Portal haifunguki/);
  assert.match(replies[1][3],/Nimeikumbusha timu/);
  assert.deepEqual(statements.at(-1).values,[['4']]);
  const count = statements.length;
  assert.equal(await handleHandoffFeedback(client,conversation,'Hapana, bei ya EAP 650 ni ngapi?',previous,['5']),false);
  assert.equal(await handleHandoffFeedback(client,conversation,'Hapana',{...previous,actor:'admin'},['5']),false);
  assert.equal(await handleHandoffFeedback(client,{...conversation,memory:{supportUpdate:{status:'resolved'}}},
    'Bado',previous,['5']),false);
  assert.equal(statements.length,count);
});

test('a support progress question reports the current case without reopening intake', () => {
  const text = 'Mmefikia wapi na tatizo langu?';
  const memory = { lastSupport: { problem: 'Wateja hawapati Wi-Fi' }, handoffPending: true };
  assert.match(supportProgress(text, memory, say), /foleni ya timu/);
  assert.match(supportProgress(text, { ...memory, supportUpdate: { status: 'progress' } }, say), /inaendelea kushughulikia/);
  assert.match(supportProgress(text, { ...memory, supportUpdate: { status: 'awaiting_confirmation' } }, say),
    /Taarifa ya suluhisho imefika/);
  assert.equal(supportProgress('Jumla ya oda ni bei gani?', memory, say), undefined);
});

test('a broken portal is a support question, a device price is not', () => {
  assert.equal(supportQuestion('Portal haifunguki kwenye simu'), true);
  assert.equal(supportQuestion('Nimelipa lakini sina internet'), true);
  assert.equal(supportQuestion('Bei ya EAP 650 ni shingapi?'), false);
  assert.equal(supportQuestion('Nahitaji installation na waya wa mita 15'), false);
});

test('asks for the problem when the report has no details yet', () => {
  const first = supportIntake('WoteFy', {}, say);
  assert.equal(first.ready, false);
  // The system was already named, so the question refers to it instead of repeating the opener.
  assert.match(first.reply, /WoteFy/);
  assert.match(first.reply, /kinachotokea|shida/i);
  assert.equal(first.support.system, 'wotefy');
  assert.equal(first.support.problem, undefined);
  for (const text of ['Nina shida kwa WoteFy', 'Nina shida kwa WoteFy mkuu', 'Nina shida ya mfumo wa WoteFy']) {
    const intake = supportIntake(text, {}, say);
    assert.equal(intake.ready, false, text);
    assert.equal(intake.support.problem, undefined, text);
    assert.match(intake.reply, /WoteFy.*Ni nini hasa kinachotokea/i, text);
  }
});

test('a stated problem moves straight to the system question', () => {
  const first = supportIntake('Mfumo wangu umesimama ghafla', {}, say);
  assert.equal(first.ready, false);
  assert.match(first.reply, /WoteFy au LubFy/);
  assert.match(first.support.problem, /umesimama/);
});

test('the problem and system are enough to continue without an email', () => {
  const one = supportIntake('Portal haifunguki kwenye simu', {}, say);
  assert.equal(one.ready, false);
  assert.match(one.reply, /WoteFy au LubFy/);

  const two = supportIntake('WoteFy', one.support, say);
  assert.equal(two.ready, true);
  assert.equal(two.reply, undefined);
  assert.equal(two.support.system, 'wotefy');

  const three = supportIntake('asanileo@gmail.com', two.support, say);
  assert.equal(three.ready, true);
  assert.equal(three.support.email, 'asanileo@gmail.com');
  assert.equal(three.support.problem, 'Portal haifunguki kwenye simu');
  assert.match(supportSummary(three.support), /Tatizo:.*Mfumo: WoteFy.*Email:/);
});

test('one sentence can carry all three facts', () => {
  const intake = supportIntake('WoteFy portal haifunguki, email yangu asanileo@gmail.com', {}, say);
  assert.equal(intake.ready, true);
  assert.equal(intake.support.system, 'wotefy');
  assert.equal(intake.support.email, 'asanileo@gmail.com');
  assert.match(intake.support.problem, /portal haifunguki/i);
});

test('the email answer is not stored as the problem', () => {
  const intake = supportIntake('asanileo@gmail.com', { problem: 'Portal haifunguki', system: 'lubfy' }, say);
  assert.equal(intake.ready, true);
  assert.equal(intake.support.problem, 'Portal haifunguki');
});

test('email extraction keeps the domain and lowercases it', () => {
  assert.equal(emailOf('Nitumie kwa Asanileo@Gmail.COM tafadhali'), 'asanileo@gmail.com');
});

test('the support answer is the troubleshooting entry, not the overview', () => {
  const entries = [
    { id: 'wotefy-overview', system: 'wotefy', title: 'WoteFy — mfumo mzima',
      content: 'WoteFy ni mfumo wa wifi hotspot. Portal inafungua kwa mgeni.', source_url: null },
    { id: 'wotefy-portal-troubleshoot', system: 'wotefy', title: 'WoteFy — portal haifunguki / sign-in haitokei',
      content: 'Hakikisha SSID ni open, jaribu portal moja kwa moja, ondoa probe domains kwenye pre-auth.', source_url: null },
    { id: 'wotefy-device-offline', system: 'wotefy', title: 'WoteFy — kifaa kiko PENDING/OFFLINE',
      content: 'Weka Inform URL server.ssdomada.site kisha adopt.', source_url: null },
  ];
  const portal = relevantKnowledge('portal haifunguki kwenye simu', entries, true);
  assert.equal(portal.id, 'wotefy-portal-troubleshoot');
  const device = relevantKnowledge('kifaa kiko offline haionekani omada', entries, true);
  assert.equal(device.id, 'wotefy-device-offline');
});

test('a vague LubFy complaint never answers with Cambium setup', () => {
  const entries = [
    { id: 'lubfy-cambium', system: 'lubfy', title: 'LubFy — Cambium setup',
      content: 'Cambium ina mitindo mitatu ya usimamizi. Shida: login POST inashindwa.', source_url: null },
    { id: 'lubfy-cudy', system: 'lubfy', title: 'LubFy — Cudy setup',
      content: 'Cudy inatumia WiFiDog. Shida: portal haifunguki.', source_url: null },
  ];
  // The word "shida" in the report used to match "Shida:" inside the article,
  // so any complaint answered with the Cambium setup page.
  assert.equal(relevantKnowledge('mteja anapata shida hiyo mkuu', entries, true, 'lubfy'), undefined);
  assert.equal(relevantKnowledge('Mm nikiangalia naona haina shida', entries, true, 'lubfy'), undefined);
  // Naming the vendor is what makes the vendor-specific fix relevant.
  const named = relevantKnowledge('cambium login inashindwa kwa mteja', entries, true, 'lubfy');
  assert.equal(named.id, 'lubfy-cambium');
});

test('a portal symptom leads to a browser check without relying on generated guidance', async () => {
  const { respond } = await import('../dist/assistant.js');
  const entries = [
    { id: 'wotefy-portal-troubleshoot', system: 'wotefy', title: 'WoteFy — portal haifunguki / sign-in haitokei',
      content: 'Hakikisha SSID ni open, jaribu portal moja kwa moja, ondoa probe domains kwenye pre-auth.', source_url: null },
  ];
  const client = { query: async () => ({ rows: entries }) };
  const conversation = { id: 1, stage: 'inquiry', memory: {} };

  const first = await respond(client, conversation, 'Portal haifunguki kwenye simu', []);
  assert.match(first.body, /WoteFy au LubFy/);
  assert.equal(first.notify, undefined);

  const second = await respond(client, { ...conversation, memory: first.memory }, 'WoteFy', []);
  assert.match(second.body, /WoteFy.*portal.*browser.*kwa mkono/);
  assert.doesNotMatch(second.body, /ondoa probe domains/);
  assert.equal(second.notify, undefined);
  assert.equal(second.handoff, undefined);
  assert.equal(second.memory.support.waitingFor, 'check');
});

test('a direct request for more help after a check-in alerts both channels with the existing issue', async () => {
  for (const text of ['Still need assistance','I still need help please','Bado nahitaji msaada','Naomba msaada','Hapana, bado naitaji msaada mkuu']) {
    assert.equal(handoffPromptResponse(text,handoffPrompt.en),'waiting',text);
    assert.equal(handoffPromptResponse(text,'Which part needs help?'),undefined);
  }
  for (const text of ['I no longer need help','I still need help with a different account','Naomba msaada wa bei ya router']) {
    assert.equal(handoffPromptResponse(text,handoffPrompt.en),undefined);
  }
  const queued = [];
  const client = {query:async(sql,values)=>{
    if (sql.startsWith('INSERT INTO outbound')) queued.push(values);
    return {rows:sql.startsWith('SELECT phone') ? [{phone:'255700000001'}] :
      sql.startsWith('SELECT configured.jid') ? [{jid:'example@g.us'}] : []};
  }};
  const chat = {id:'7',account_id:'test',customer_jid:'example@s.whatsapp.net',mode:'human',
    memory:{handoffPending:true,lastSupport:{system:'lubfy',problem:'Customer session expiry notification'}}};
  assert.equal(await handleHandoffFeedback(client,chat,'Still need assistance',
    {direction:'outbound',actor:'bot',body:handoffPrompt.en},['5']),true);
  assert.deepEqual(queued.map(row=>row[4]),['alert','alert','handoff']);
  for (const row of queued.slice(0,2)) assert.match(row[3],/LubFy.*session expiry notification/s);
  assert.match(queued[2][3],/reminded the team/);
});

test('informal check-in feedback stays attached to the original support issue',()=>{
  for(const answer of ['Bado cjapata msaaada','Cjasaidiwa','Sjapata msaada'])
    assert.equal(handoffPromptResponse(answer,handoffPrompt.sw),'waiting');
  assert.equal(handoffPromptResponse('Bado cjapata msaaada na bei ni ngapi?',handoffPrompt.sw),undefined);
});
