import assert from 'node:assert/strict';
import { test } from 'node:test';
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
process.env.DEEPSEEK_API_KEY = 'learning-fixture';
const { correctionQuestion, learningSignal, learningExcerpt, reusableKnowledgeQuestion, writeKnowledgeReply, queueTurnFeedback, restatedCustomerRequest } = await import('../dist/learning.js');
const { changesCustomerSite, withoutSiteFacts } = await import('../dist/brain.js');
const { relevantKnowledge } = await import('../dist/assistant.js');

test('reusable technical explanations leave rates, balances and personal setups out', () => {
  assert.equal(reusableKnowledgeQuestion('Mesh ni nini?'), true);
  assert.equal(reusableKnowledgeQuestion('What is the price of Omada Mesh?'), false);
  assert.equal(reusableKnowledgeQuestion('Mesh inafanyaje kazi kwenye site yangu?'), false);
});

test('a direct answer naming the platform continues support without asking the model to reroute it', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const api = t.mock.method(globalThis,'fetch',async ()=>Response.json({choices:[{finish_reason:'stop',message:{
    content:JSON.stringify({intent:'dashboard_help',dashboardTopic:'site_performance',language:'sw',query:''}),
  }}]}));
  const client = {query:async()=>({rows:[]})};
  const initial = {id:'playground',stage:'inquiry',memory:{}};
  const first = await customerTurn(client,initial,'Portal haifunguki',[]);
  assert.equal(first.memory.support.waitingFor,'system');
  const second = await customerTurn(client,{...initial,memory:first.memory},'Ni LubFy mkuu',[]);
  assert.match(second.body,/LubFy.*portal.*browser/);
  assert.equal(second.memory.support.waitingFor,'check');
  assert.equal(api.mock.callCount(),0);
});

test('a short definition question finds a published article with the exact topic as its title', () => {
  const mesh = { id: 'mesh', title: 'Mesh', system: 'general', content: 'Mesh huunganisha access points.' };
  const unrelated = { id: 'mesh-install', title: 'Omada setup', system: 'wotefy', content: 'Mesh troubleshooting.' };
  assert.equal(relevantKnowledge('Mesh ni nini?', [unrelated, mesh]), mesh);
  assert.equal(relevantKnowledge('Bei ya Mesh ni nini?', [unrelated, mesh]), undefined);
});

test('a failed knowledge draft falls through without sending the internal article', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const article = { id: 'mesh', title: 'Mesh', system: 'general',
    content: 'Mesh huunganisha access points.\n\nInternal guide: advanced controller provisioning checklist.',
    source_url: 'https://example.test/internal-guide' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{
    finish_reason: 'stop', message: { content: '{}' },
  }] }));
  for (const question of ['Mesh ni nini?', 'Naomba ufafanuzi kuhusu controller provisioning checklist']) {
    const outcome = await customerTurn({ query: async () => ({ rows: [article] }) },
      { id: 'playground', stage: 'inquiry', memory: { language: 'sw' } }, question, []);
    assert.doesNotMatch(outcome.body, /Internal guide|example\.test|checklist/);
    assert.ok(outcome.body.trim());
  }
});

test('an approved answer is cached only for the same chat and current article contents', async (t) => {
  const entries = new Map();
  const client = { query: async (sql, [chat, hash, content]) => {
    const key = chat + ':' + hash;
    if (/SELECT answer/.test(sql)) return { rows: entries.has(key) ? [{ answer: entries.get(key) }] : [] };
    entries.set(key, content);
    return { rows: [] };
  } };
  const api = t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{
    finish_reason: 'stop', message: { content: JSON.stringify({
      answer: 'Mesh inaunganisha AP zinazotumika pamoja.', confidence: 0.9,
    }) },
  }] }));
  const input = { question: 'Mesh ni nini?', facts: 'Mesh huunganisha AP zinazotumika pamoja.', language: 'sw' };
  await writeKnowledgeReply(client, '1', 'mesh', input);
  assert.ok((await writeKnowledgeReply(client, '1', 'mesh', { ...input, question: 'mesh ni nini' })).cached);
  await writeKnowledgeReply(client, '2', 'mesh', input);
  await writeKnowledgeReply(client, '1', 'mesh', { ...input, facts: 'Article was updated.' });
  assert.equal(api.mock.callCount(), 3);
});

test('feedback is recognized with contact details removed and a new site starts with fresh requirements', () => {
  assert.equal(learningSignal('Naomba muongeze chaguo la kuweka maelezo ya vifaa'), 'suggestion');
  assert.equal(learningSignal('Hunielewi, nilichouliza ni kuhusu waya'), 'correction');
  assert.equal(learningSignal('Mbona huelewi nataka unielekeze namna ya kubadili kifurushi'), 'correction');
  assert.equal(learningSignal('Wewe unielewi kabisa'), 'correction');
  assert.equal(learningSignal('You don’t understand what I meant'), 'correction');
  assert.equal(learningSignal('Nimekuambia nataka waya, unanijibu kuhusu access point'), 'correction');
  assert.equal(learningSignal('If you don’t understand a payment report, can we ask for support?'), undefined);
  assert.equal(learningSignal('Je unaelewa Omada Controller?'), undefined);
  assert.equal(learningSignal('Angeweza kupata sms ya kumjulisha kuna huduma ingekuwa nzuri sana kupata watu wengi zaidi'), 'suggestion');
  assert.equal(learningSignal('It would be useful if visitors could receive a text message when they arrive'), 'suggestion');
  assert.equal(learningSignal('Ingekuwa vizuri kama ungeeleza bei ya kifaa'), undefined);
  assert.equal(learningSignal('Je nikipata SMS ya malipo nitume?'), undefined);
  assert.equal(learningSignal('Bei ya AP ni ngapi?'), undefined);
  assert.equal(restatedCustomerRequest('Mbona huelewi nataka unielekeze namna ya kubadili kifurushi'), 'nataka unielekeze namna ya kubadili kifurushi');
  assert.equal(restatedCustomerRequest('wewe unielewi kabisa basinip einvoice ya hii device'), 'basinip einvoice ya hii device');
  assert.equal(restatedCustomerRequest('You don’t understand what I meant'), undefined);
  assert.equal(correctionQuestion('Wewe unielewi kabisa', [
    {direction:'inbound',body:'Bei ya waya mita 30 ni ngapi?'},
    {direction:'outbound',body:'Unaulizia router gani?'},
    {direction:'inbound',body:'Sawa'},
  ]),'Bei ya waya mita 30 ni ngapi?');
  assert.equal(restatedCustomerRequest('You misunderstood; don’t submit the invoice or ask for the price'), undefined);
  assert.equal(restatedCustomerRequest('Wewe unielewi kabisa, basi usinitumie invoice'), undefined);
  assert.equal(restatedCustomerRequest('Sijakuuliza bei ya waya'), undefined);
  assert.equal(learningExcerpt('email mtu@example.test namba +255 626 632 015 OTP: 123456'), 'email [email] namba [number] [credential]');
  assert.equal(changesCustomerSite('Kwenye site yangu mpya'), true);
  assert.deepEqual(withoutSiteFacts({ coverage_m: '1000', town: 'Kigoma', place: 'outdoor', last_model: 'EAP225' }),
    { last_model: 'EAP225' });
});

test('a bundled chat stores each piece of feedback against its own message and system', async () => {
  const writes = [];
  const client = { query: async (sql, values) => { assert.match(sql,/ON CONFLICT DO NOTHING/); writes.push(values); } };
  await queueTurnFeedback(client, {id:'74',memory:{systemInUse:'wotefy'}}, [
    {id:'1',kind:'text',body:'Habari'},
    {id:'2',kind:'text',body:'Mbona huelewi, nilikuwa naulizia kifurushi'},
    {id:'3',kind:'audio',body:'Kwa LubFy naomba muongeze arifa kwa wateja. Email mtu@example.test'},
    {id:'4',kind:'image',body:'Feature request'},
  ]);
  assert.deepEqual(writes, [
    ['74','2','correction','wotefy','Mbona huelewi, nilikuwa naulizia kifurushi'],
    ['74','3','suggestion','lubfy','Kwa LubFy naomba muongeze arifa kwa wateja. Email [email]'],
  ]);
});

test('usage-report feedback records the requested period and files it under the confirmed platform', async () => {
  const { customerTurn } = await import('../dist/assistant.js');
  const body = 'Fanyeni marekebisho kweny mfumo wenu wateja wa mobile pay wanapolipia Data usage isome ya siku Hio aliyojiunga';
  const writes = [];
  const client = { query: async (sql, values) => {
    if (/^(?:INSERT INTO|UPDATE) knowledge_review_items/.test(sql)) writes.push(values);
    return { rows: [] };
  } };
  const chat = { id: '74', stage: 'inquiry', memory: { language: 'sw' } };
  const proposal = { id: '51', kind: 'text', body };
  const response = await customerTurn(client, chat, body, []);
  assert.match(response.body, /siku ambayo mteja alijiunga.*WoteFy au LubFy/);
  assert.equal(response.memory.paidUsageFeedbackPending, true);
  await queueTurnFeedback(client, chat, [proposal]);
  assert.deepEqual(writes[0], ['74', '51', 'suggestion', 'general', body]);
  const confirmed = { id: '52', kind: 'text', body: 'Ni Wote fy mkuu' };
  const next = { ...chat, memory: response.memory };
  await queueTurnFeedback(client, next, [confirmed], [proposal]);
  assert.deepEqual(writes[1], ['74', '51', 'wotefy']);
  const filed = await customerTurn(client, next, confirmed.body, [{ direction: 'inbound', body }]);
  assert.match(filed.body, /chini ya WoteFy/);
  assert.equal(filed.memory.paidUsageFeedbackPending, undefined);
  const fault = 'After mobile money payment, the data usage report shows yesterday even though the customer joined today.';
  assert.equal(learningSignal(fault), undefined);
  const support = await customerTurn(client, { ...chat, memory: { language: 'en', systemInUse: 'wotefy' } }, fault, []);
  assert.match(support.body, /What date did the customer join.*what date does the report show/);
});

test('a request to follow up on a feature idea keeps the original suggestion and skips unrelated threads', async () => {
  const { customerTurn } = await import('../dist/assistant.js');
  const idea = { id:'41',body:'Angeweza kupata sms ya kumjulisha kuna huduma ingekuwa nzuri sana kupata watu wengi zaidi' };
  const followUp = { id:'43',kind:'text',body:'Basi niwaombe mulifanyie kazi hilo wazo litatusaidia sanaaa' };
  const conversation = {id:'playground',stage:'inquiry',memory:{dashboardQuestion:'site_discovery'}};
  const writes=[];
  const client={query:async(_sql, values)=>{writes.push(values);}};
  await queueTurnFeedback(client,conversation,[followUp],[idea]);
  assert.equal(writes[0][1],idea.id);
  assert.equal(writes[0][2],'suggestion');
  assert.equal(writes[0][4],idea.body);
  const reply = await customerTurn(client,conversation,followUp.body,[{direction:'inbound',body:idea.body}]);
  assert.match(reply.body,/foleni ya ukaguzi wa timu/);
  assert.equal(reply.memory.dashboardQuestion,'site_discovery');
  await queueTurnFeedback(client,conversation,[followUp],[idea,{id:'42',body:'Bei ya router ni ngapi?'}]);
  assert.equal(writes.length,1);
  const english = await customerTurn(client,{...conversation,memory:{language:'en'}},'Please forward that idea to your team',[
    {direction:'inbound',body:'Feature request: add a way to show nearby Wi-Fi'},
  ]);
  assert.match(english.body,/team’s review queue/);
});

test('semantic answers handle unseen wording and unrelated topics using the supplied evidence', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const wifi = { id: 'wifi-billing-overview', system: 'general', title: 'Biashara ya Wi-Fi',
    content: 'Wi-Fi billing ni mfumo wa kuuza na kudhibiti ufikiaji. Mteja anatumia vocha au ananunua kifurushi.' };
  const poe = { id: 'poe', system: 'general', title: 'Power over Ethernet',
    content: 'PoE hupitisha umeme na data kwenye waya mmoja wa Ethernet.' };
  const client = { query: async () => ({ rows: [wifi, poe] }) };
  const examples = [
    ['hivi wifi billing system nini', wifi, 'Ni mfumo wa kuuza Wi-Fi. Mteja anaweza kutumia vocha.'],
    ['hivi kwani biashara ya wifi inamaana gani', wifi, 'Unauza ufikiaji wa Wi-Fi kwa wateja kwa kutumia vocha au vifurushi.'],
    ['yule mwenye duka intaneti anaigawaje kwa vocha', wifi, 'Anaweka mfumo wa kuingiza vocha ili kudhibiti wanaotumia Wi-Fi.'],
    ['hiyo waya kama inapitisha data umeme unapita kivipi', poe, 'Kwa PoE, waya mmoja wa Ethernet unaweza kubeba umeme na data.'],
  ];
  let active;
  let lastTurn;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const payload = JSON.parse(options.body);
    if (payload.messages[0].content.startsWith('Check a draft answer')) {
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({supported:true})}}]});
    }
    lastTurn = JSON.parse(payload.messages[1].content);
    return Response.json({ choices: [{finish_reason:'stop', message:{content:JSON.stringify({
      intent: 'general', language: 'sw', query: '', reply: active[2],
      evidence: [{ id: active[1].id, quote: active[1].content }],
    })}}] });
  });
  for (const example of examples) {
    active = example;
    const product = { id: 'old', name: 'Existing quote' };
    const outcome = await customerTurn(client, { id:'playground', stage:'inquiry', memory:{ product } }, example[0], []);
    assert.equal(lastTurn.newest,example[0]);
    assert.ok(lastTurn.approvedKnowledge.some(item=>item.id===example[1].id));
    assert.equal(outcome.body, example[2]);
    assert.equal(outcome.memory.product.id, product.id);
    assert.equal(outcome.stage, undefined);
  }
});

test('general replies cannot reuse fabricated evidence or introduce an unverified number', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const knowledge = { id:'mesh', system:'general', title:'Mesh', content:'Mesh huunganisha vifaa vinavyoshirikiana.' };
  const client = { query: async () => ({ rows: [knowledge] }) };
  let evidence = [{ id:'mesh', quote:'Hadi vifaa vingi mno kwa umbali mkubwa.' }];
  let reply = 'Mashine hiyo inaweza kutumia vifaa 99.';
  t.mock.method(globalThis,'fetch',async ()=>Response.json({choices:[{finish_reason:'stop',
    message:{content:JSON.stringify({intent:'general',language:'sw',query:'',reply,evidence})}}]}));
  const respond = () => customerTurn(client,{id:'playground',stage:'inquiry',memory:{}},'Zile zinafanya kazi kwa namna gani',[]);
  assert.doesNotMatch((await respond()).body,/99/);
  evidence=[{id:'mesh',quote:knowledge.content}];
  assert.doesNotMatch((await respond()).body,/99/);
  reply='Mteja anataka vifaa vingapi?';
  evidence=[];
  assert.equal((await respond()).body,reply);
});

test('the second pass removes a plausible technical claim absent from the cited facts', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const article = { id:'ap-basics', system:'general', title:'Access points',
    content:'Access point hutoa Wi-Fi kwa simu na kuunganisha mtandao kwa waya kwenda kwenye router au switch.' };
  let reviewed = false;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const input = JSON.parse(options.body);
    const verification = input.messages[0].content.startsWith('Check a draft answer');
    reviewed ||= verification;
    const model = verification
      ? { supported:false,revised:'Access point husambaza Wi-Fi na huunganishwa kwa waya kwenye router au switch.' }
      : { intent:'general',language:'sw',query:'',
        reply:'Access point husambaza Wi-Fi, hivyo hupunguza idadi ya waya unaohitaji.',
        evidence:[{id:article.id,quote:article.content}] };
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(model)}}]});
  });
  const outcome = await customerTurn({query:async()=>({rows:[article]})},
    {id:'playground',stage:'inquiry',memory:{}},'Kwa nini niweke access point?',[]);
  assert.ok(reviewed);
  assert.match(outcome.body,/huunganishwa kwa waya/);
  assert.doesNotMatch(outcome.body,/hupunguza/);
});

test('an explanation question never opens the catalog just because the model chose product', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const api = t.mock.method(globalThis, 'fetch', async () => Response.json({choices:[{finish_reason:'stop',
    message:{content:JSON.stringify({intent:'product',language:'sw',query:'access point'})}}]}));
  const result = await customerTurn({query:async()=>({rows:[]})},
    {id:'playground',stage:'inquiry',memory:{}},'Kwanini watu wanaweka access point wakati router tayari ina Wi-Fi?',[]);
  assert.equal(api.mock.callCount(), 1);
  assert.match(result.body,/Unaweza kufafanua/);
  assert.equal(result.stage,undefined);
});

test('verification resolves references from chat and can use a different approved article', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const portal = {id:'guest-portal',system:'general',title:'Guest portal',content:'Visitors see the guest portal after joining the Wi-Fi.'};
  const vouchers = {id:'voucher-basics',system:'general',title:'Hotspot vouchers',content:'The voucher expires when its configured duration ends.'};
  let quote = vouchers.content;
  t.mock.method(globalThis,'fetch',async (_url, options)=>{
    const {messages} = JSON.parse(options.body);
    const prompt = JSON.parse(messages[1].content);
    const verification = messages[0].content.startsWith('Check a draft answer');
    if (verification) {
      assert.match(prompt.context,/voucher/);
      assert.ok(prompt.approvedKnowledge.some(entry=>entry.id===vouchers.id));
      assert.equal(prompt.question,'When does that one stop working?');
    }
    const data = verification
      ? {supported:false,revised:vouchers.content,evidence:[{id:vouchers.id,quote}]}
      : {intent:'general',language:'en',query:'',reply:portal.content,evidence:[{id:portal.id,quote:portal.content}]};
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(data)}}]});
  });
  const say = () => customerTurn({query:async(_sql, values)=>{
    assert.match(values[0],/voucher/);
    return {rows:[portal,vouchers]};
  }},
    {id:'playground',stage:'inquiry',memory:{language:'en'}},'When does that one stop working?',
    [{direction:'inbound',body:'I want to know what happens to a guest voucher.'}]);
  const answer = await say();
  assert.equal(answer.body,vouchers.content);
  assert.deepEqual(answer.trace,['Answered using approved knowledge: voucher-basics']);
  quote = 'A voucher is always valid for one week.';
  assert.doesNotMatch((await say()).body,/configured duration/);
});

test('semantic routing distinguishes viability, unrelated requests and a pending location', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const client = { query: async () => ({ rows: [] }) };
  let decision = { intent: 'business_viability', statedLocation: 'Arusha' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ finish_reason: 'stop',
    message: { content: JSON.stringify({ language: 'sw', query: '', ...decision }) } }] }));
  const say = (body, memory = {}) => customerTurn(client, { id: 'playground', stage: 'inquiry', memory }, body, []);
  const open = await say('Nikiweka hotspot Mlandizi nitarudisha mtaji kweli?');
  assert.doesNotMatch(open.body, /Arusha/);
  assert.equal(open.memory.survey.waitingFor, 'location');
  decision = { intent: 'off_topic' };
  const unrelated = await say('Nitumie mapishi ya keki', open.memory);
  assert.match(unrelated.body, /vifaa vya mtandao/);
  assert.equal(unrelated.memory.survey.waitingFor, 'location');
  decision = { intent: 'general', reply: 'Unataka kufahamu nini?' };
  const location = await say('Mlandizi Sokoni', unrelated.memory);
  assert.match(location.body, /Mlandizi Sokoni/);
  assert.equal(location.memory.survey.waitingFor, 'site');
  decision = { intent: 'business_viability' };
  const venue = await say('Hostel', location.memory);
  assert.match(venue.body, /watanunua vocha kwa siku/);
  const demand = await say('Watu 30 kwa siku', venue.memory);
  assert.equal(demand.memory.survey.payingDaily, 30);
  assert.match((await say('500 kwa vocha', demand.memory)).body, /TZS 15,000 kwa siku/);
});

test('an informal question about who is responding gets a transparent answer', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ finish_reason:'stop',
    message:{ content:JSON.stringify({intent:'assistant_identity', language:'sw', query:''}) } }] }));
  const reply = await customerTurn({ query:async()=>({ rows:[] }) }, { id:'playground',stage:'inquiry',memory:{} },
    'Mimi naongelea na mashine hapa au?', []);
  assert.match(reply.body, /^Mimi ni CSbot, msaidizi wa kidijitali wa Connect Solution/);
});

test('an unseen wording for business reports keeps its semantic intent', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ finish_reason:'stop',
    message:{ content:JSON.stringify({intent:'dashboard_help', dashboardTopic:'site_performance', language:'en', query:''}) } }] }));
  const reply = await customerTurn({ query:async()=>({ rows:[] }) }, {id:'playground',stage:'inquiry',
    memory:{language:'en',systemInUse:'lubfy',support:{waitingFor:'system'}}}, 'Which of our locations are bringing in the most this month?', []);
  assert.match(reply.body,/Analytics in LubFy.*revenue/);
  assert.equal(reply.memory.support.waitingFor,'system');
});

test('an operator can describe the sales step in their own words', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  let expectedQuestion = 'sales_step';
  t.mock.method(globalThis,'fetch',async (_url, options)=>{
    const payload = JSON.parse(options.body);
    assert.equal(JSON.parse(payload.messages[1].content).memory.dashboardQuestion,expectedQuestion);
    return Response.json({choices:[{finish_reason:'stop',message:{
      content:JSON.stringify({intent:'dashboard_help',dashboardTopic:'sales_demand',language:'en',query:''}),
    }}]});
  });
  const turn = await customerTurn({query:async()=>({rows:[]})},
    {id:'playground',stage:'inquiry',memory:{language:'en',dashboardQuestion:'sales_step'}},
    'They get through to choosing their day pass',[]);
  assert.match(turn.body,/does payment complete or do they see an error/);
  assert.equal(turn.memory.dashboardQuestion,'sales_checkout');
  expectedQuestion = 'sales_checkout';
  const completed = await customerTurn({query:async()=>({rows:[]})},
    {id:'playground',stage:'inquiry',memory:turn.memory},
    'I bought the day pass on my own phone and got connected straight away',[]);
  assert.match(completed.body,/Compare connections with completed payments/);
  assert.equal(completed.memory.dashboardQuestion,undefined);
});

test('package type can be described without naming the feature or platform again', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  t.mock.method(globalThis,'fetch',async (_url, options)=>{
    const { memory } = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.equal(memory.dashboardQuestion,'package_kind');
    return Response.json({choices:[{finish_reason:'stop',message:{
      content:JSON.stringify({intent:'dashboard_help',dashboardTopic:'portal_packages',language:'en',query:''}),
    }}]});
  });
  const turn = await customerTurn({query:async()=>({rows:[]})},
    {id:'playground',stage:'inquiry',memory:{language:'en',dashboardQuestion:'package_kind',dashboardPackageSystem:'lubfy'}},
    'I want the folks downstairs to be able to browse until closing',[]);
  assert.match(turn.body,/\*Adjust\*.*duration/);
});

test('a conversational platform comparison uses the same recommendation as a direct question', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  t.mock.method(globalThis,'fetch',async ()=>Response.json({choices:[{finish_reason:'stop',message:{
    content:JSON.stringify({intent:'billing_recommendation',language:'en',query:''}),
  }}]}));
  const turn = await customerTurn({query:async()=>({rows:[]})},
    {id:'playground',stage:'inquiry',memory:{language:'en',facts:{equipment:'UNIFI CONTROLLER'}}},
    'Where would you put me between those two?',[]);
  assert.match(turn.body,/recommend \*LubFy\*/);
});

test('a model supplied for personal-device help is read literally in text and photos', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  let model = 'R7000';
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const payload = JSON.parse(options.body);
    const vision = payload.messages[0].content.includes('Decide "kind"');
    const value = vision
      ? { kind:'device', model:'AC1200',brand:'TP-Link', confidence:0.95 }
      : { intent:'device_identity',language:'en',query:model };
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
  });
  const client = { query:async()=>({rows:[]}) };
  const chat = { id:'playground',stage:'inquiry',memory:{ language:'en',
    deviceIdentification:{purpose:'help'},product:{id:'old',name:'Old sales quote'} } };
  const exact = await customerTurn(client,chat,'The label reads Netgear R7000',[]);
  assert.match(exact.body,/model shown is R7000/i);
  assert.equal(exact.memory.product.id,'old');
  model = 'R7000X';
  const inferred = await customerTurn(client,chat,'The label reads Netgear R7000',[]);
  assert.doesNotMatch(inferred.body,/R7000X/);
  assert.match(inferred.body,/sticker underneath/);
  const image = await customerTurn(client,chat,'[WhatsApp image]',[],false,
    {base64:Buffer.from('no readable OCR').toString('base64'),mimetype:'image/png'});
  assert.match(image.body,/AC1200 usually indicates a Wi-Fi class/);
  assert.doesNotMatch(image.body,/price|stock/i);
  assert.equal(image.memory.deviceIdentification.purpose,'help');
  assert.equal(image.memory.product.id,'old');
  assert.equal(image.memory.deviceIdentification.model,undefined);
  const captioned = await customerTurn(client,chat,'Hii picha ya lebo',[],false,
    {base64:Buffer.from('no readable OCR').toString('base64'),mimetype:'image/png'});
  assert.equal(captioned.memory.deviceIdentification.purpose,'help');
  assert.match(captioned.body,/AC1200 kwa kawaida ni daraja la Wi-Fi/);
});

test('a photographed device with no legible model opens catalog identification', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const payload = JSON.parse(options.body);
    const vision = payload.messages[0].content.includes('Decide "kind"');
    const answer = vision ? { kind:'device', summary:'Omada device box', model:'', brand:'TP-Link', confidence:0.92 }
      : { intent:'general', language:'sw', query:'' };
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]});
  });
  const client = { query: async () => ({ rows: [] }) };
  const chat = { id:'playground',stage:'inquiry',memory:{language:'sw',product:{id:'old',name:'Earlier product'}} };
  const photo = {base64:Buffer.from('unreadable OCR').toString('base64'),mimetype:'image/png'};
  const first = await customerTurn(client,chat,'[WhatsApp image]',[],false,photo);
  assert.match(first.body,/modeli iliyo kwenye lebo/);
  assert.equal(first.memory.deviceIdentification.purpose,'catalog');
  assert.equal(first.memory.product,undefined);
  const next = await customerTurn(client,{...chat,memory:first.memory},'Wap ten',[]);
  assert.match(next.body,/stika iliyo chini au nyuma/);
  assert.equal(next.memory.deviceIdentification.purpose,'catalog');
});

test('support guidance selects a short verified step in the customer language', async (t) => {
  const { customerTurn } = await import('../dist/assistant.js');
  const article = { id:'portal-check',system:'wotefy',title:'Portal troubleshooting',
    content:'Jaribu kufungua portal ya wageni kwenye browser na uone kama ukurasa wa kuingia unatokea. Sehemu ya msimamizi ina usanidi wa ziada.',
    source_url:null };
  const instruction = 'Open the guest portal in your browser. Does the sign-in page appear?';
  let accepted = true;
  let checks = 0;
  t.mock.method(globalThis,'fetch',async (_url, options) => {
    const request = JSON.parse(options.body);
    const verify = request.messages[0].content.startsWith('Check a draft answer');
    if (verify) {
      checks++;
      assert.match(request.messages[0].content,/require English.*read-only/);
    }
    const value = verify
      ? { supported:accepted, revised:'Jaribu kubadili usanidi wa portal.' }
      : { reply:instruction, evidence:[{id:article.id,quote:article.content.split('. ')[0]+'.'}] };
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
  });
  const client = { query:async()=>({rows:[article]}) };
  const say = () => customerTurn(client,{ id:'playground',stage:'inquiry',memory:{} },'The portal is not working on WoteFy',[]);
  const checked = await say();
  assert.equal(checked.body,instruction);
  assert.equal(checked.memory.support.checkInstruction,instruction);
  assert.equal(checked.supportAlert,'guidance');
  accepted = false;
  const fallback = await say();
  assert.match(fallback.body,/What message appears on the screen/);
  assert.doesNotMatch(fallback.body,/Jaribu|msimamizi/);
  assert.equal(checks,2);
});

test('unanswered requests go to review without treating a clarification as knowledge', async () => {
  const {queueUnansweredQuestion} = await import('../dist/learning.js');
  const writes = [];
  const client = {query:async(sql,values)=>{assert.match(sql,/INSERT INTO knowledge_review_items/);writes.push(values)}};
  const conversation = {id:'1',memory:{system:'lubfy'}};
  for (const body of ['🙏🙏','Jj','Namba yangu 0755123456','PIN yangu 1234','Email me@example.com','Hujaerewa swali','Nataka huduma ya ziada']) {
    await queueUnansweredQuestion(client,conversation,[{kind:'text',id:'8',body}]);
  }
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].slice(0,4),['1','8','correction','lubfy']);
  assert.match(writes[0][4],/huduma ya ziada/);
  assert.equal(learningSignal('Hujaerewa swali'),'correction');
});
