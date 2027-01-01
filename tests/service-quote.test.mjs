import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';

// The catalog is a real HTTP call in production, so the test uses one too.
const products = [
  { id: 'eap650', name: 'TP LINK EAP 650', sku: 'EAP650', type: 'Stocked', unit: 'pcs',
    brand: 'TP LINK OMADA', category: 'OUTDOOR ACCESS POINT', description: '<p>Wi-Fi 6 AX3000</p>',
    price: { amount: 450000, currency: 'TZS' }, images: [] },
  { id: 'ap-a', name: 'AP INSTALLATION TYPE A', sku: 'AP-A', type: 'Service', unit: 'Job',
    price: { amount: 120000, currency: 'TZS' }, images: [] },
  { id: 'ap-b', name: 'AP INSTALLATION TYPE B', sku: 'AP-B', type: 'Service', unit: 'Job',
    price: { amount: 80000, currency: 'TZS' }, images: [] },
  { id: 'gm-a', name: 'GM INSTALLATION A', sku: 'GM-A', type: 'Service', unit: 'Job',
    price: { amount: 150000, currency: 'TZS' }, images: [] },
  { id: 'gm-b', name: 'GM INSTALLATION B', sku: 'GM-B', type: 'Service', unit: 'Job',
    price: { amount: 100000, currency: 'TZS' }, images: [] },
  { id: 'cat6', name: 'CAT 6 CABLE', sku: 'CAT6', type: 'Product', unit: 'meter',
    price: { amount: 2500, currency: 'TZS' }, images: [] },
];

const proformas = [];
const unavailableSearches = new Set();
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://fixture');
  const tokens = (url.searchParams.get('search') ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const reply = (body) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (url.pathname === '/quotations') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    proformas.push(JSON.parse(Buffer.concat(chunks)));
    return reply({ number: 'PF-12345678901234567890', pdf: Buffer.from('%PDF-1.7\nfixture').toString('base64') });
  }
  if (url.pathname === '/service-plans' && url.searchParams.get('system') === 'lubfy') return reply({ items: [
    { name: 'LubFy Growth', price: { amount: 15000, currency: 'TZS' }, billing_period: 'MONTHLY', omada_limit: 1 },
    { name: 'LubFy Power', price: { amount: 25000, currency: 'TZS' }, billing_period: 'MONTHLY', omada_limit: 3, site_limit: 3 },
    { name: 'LubFy Ultra', price: { amount: 50000, currency: 'TZS' }, billing_period: 'MONTHLY', omada_limit: 5 },
  ] });
  if (url.pathname === '/service-plans') return reply({ items: [
    { name: 'Starter', price: { amount: 10000, currency: 'TZS' }, billing_period: 'MONTHLY', device_limit: 1, features: [] },
    { name: 'Growth', price: { amount: 25000, currency: 'TZS' }, billing_period: 'MONTHLY', device_limit: 6,
      setup_fee: { amount: 5000, currency: 'TZS' }, features: [] },
  ] });
  if (url.pathname === '/products') {
    const search = url.searchParams.get('search');
    if (unavailableSearches.has(search)) return res.writeHead(503).end('{}');
    if (search === 'access point') return reply({ items: [products[5], products[1], products[0]] });
    if (search === 'router') return reply({ items: [] });
    if (search === 'gateway' || search === 'mikrotik') return reply({ items: [
      { id:'shop-gateway', name:'GIGABIT VPN GATEWAY', sku:'GVPN', type:'Stocked', category:'GATEWAY',
        price:{amount:210000,currency:'TZS'}, images:[] },
    ] });
    return reply({ items: products.filter(item => tokens.every(token =>
      `${item.name} ${item.sku} ${item.brand ?? ''}`.toLowerCase().includes(token))) });
  }
  const availability = /^\/products\/([\w-]+)\/availability$/.exec(url.pathname);
  if (availability) {
    const item = products.find(entry => entry.id === availability[1]);
    return reply({ available_to_sell: item?.type === 'Service' ? 0 : 5 });
  }
  const product = products.find(item => url.pathname === `/products/${item.id}`);
  if (product) return reply(product);
  res.writeHead(404).end('{}');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
process.env.POS_BASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.CSOLUTION_QUOTATION_URL = process.env.POS_BASE_URL + '/quotations';
process.env.CSOLUTION_QUOTATION_TOKEN = 'fixture-quotation-token';
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.CSOLUTION_POS_DB_URL;
delete process.env.WOTEFY_PLANS_URL;
delete process.env.LUBFY_PLANS_URL;

const { installationAside, installationOnlyAside, isAffirmation, nearbyModels, resolveDecision, respond, customerTurn, serviceQuestion }
  = await import('../dist/assistant.js');
const { confirmsProforma } = await import('../dist/quotation.js');
const { config } = await import('../dist/config.js');
const client = { query: async () => ({ rows: [] }) };

after(() => server.close());

const say = (sw) => sw;

test('a setup request shows verified live prices and keeps findings when a catalog category fails', async () => {
  const chat = {id:'playground', stage:'inquiry', memory:{language:'sw'}};
  const request = 'Nitumie vifaa vya kutengeneza wifi system na bei zake na specifications zake zote';
  const full = await customerTurn(client, chat, request, []);
  assert.match(full.body, /1\. GIGABIT VPN GATEWAY — TZS 210,000\n   Vipimo havijaorodheshwa/);
  assert.match(full.body, /2\. TP LINK EAP 650 — TZS 450,000\n   Wi-Fi 6 AX3000/);
  assert.deepEqual(full.memory.lastOptionIds, ['shop-gateway','eap650']);
  assert.doesNotMatch(full.body, /CAT 6|INSTALLATION/);
  unavailableSearches.add('access point');
  try {
    const partial = await customerTurn(client, chat, request, []);
    assert.match(partial.body, /GIGABIT VPN GATEWAY — TZS 210,000/);
    assert.match(partial.body, /Sijathibitisha bei ya access point/);
    assert.deepEqual(partial.memory.lastOptionIds, ['shop-gateway']);
    assert.doesNotMatch(partial.body, /TP LINK EAP 650/);
    for (const term of ['router', 'gateway', 'mikrotik']) unavailableSearches.add(term);
    const unavailable = await customerTurn(client, chat, request, []);
    assert.match(unavailable.body, /router ya kuunganisha.*access point/);
    assert.match(unavailable.body, /Sijaweza kuhakiki bei/);
    assert.equal(unavailable.retryCommercial, true);
  } finally {
    unavailableSearches.clear();
  }
});

test('an equipment request without a model starts with the setup and supports a later model choice', async () => {
  const chat = {id:'playground', stage:'inquiry', memory:{language:'sw'}};
  const request = 'Nina hitaji vifaa vya mfumo hapa';
  const first = await customerTurn(client, chat, request, []);
  assert.match(first.body, /router.*access point.*vocha.*ndani au la nje/s);
  assert.doesNotMatch(first.body, /SKU|Sijaipata|TZS/);
  const history = [{direction:'inbound',body:request},{direction:'outbound',body:first.body}];
  const site = await customerTurn(client, {...chat,memory:first.memory}, 'Nje', history);
  assert.equal(site.memory.requirements.environment, 'outdoor');
  assert.match(site.body, /mita ngapi/);
  const item = await customerTurn(client, {...chat,memory:first.memory}, 'Eap 650 unayo?', history);
  assert.match(item.body, /EAP 650.*450,000/);
  const english = await customerTurn(client, {...chat,memory:{language:'en'}}, 'I need the equipment for this system', []);
  assert.match(english.body, /router.*access point.*indoor or an outdoor area/s);
});

test('a mixed invoice list shows only verified unit prices and sends the full request for review', async () => {
  const chat = {id:'playground', stage:'quoted', memory:{language:'sw',product:{id:'eap650',name:'TP LINK EAP 650'}}};
  const body = 'No naomba invoice ya eap 110,225,605,610,650 na cuddy 13000 na 3000 na ruijie na comfast';
  const outcome = await customerTurn(client,chat,body,[]);
  assert.equal(outcome.handoff,true);
  assert.equal(outcome.document,undefined);
  assert.match(outcome.body,/Bei za kifaa kimoja.*\n• TP LINK EAP 650 — TZS 450,000/);
  assert.match(outcome.body,/uthibitisho EAP 110, EAP 225, EAP 605, EAP 610/);
  assert.doesNotMatch(outcome.body,/Jumla|EAP 605 —/);
  assert.ok(outcome.memory.documentSummary.includes(body));
  assert.match(outcome.memory.documentSummary,/450,000/);
  assert.equal(outcome.memory.documentRequest,undefined);
});

test('asking only for installation and cable is not a product search', () => {
  const question = 'Je bei ya installation ni shingapi na waya meter 15 jumla shingapi';
  const decision = resolveDecision(question, { product: { id: 'eap650', name: 'TP LINK EAP 650' } });
  assert.equal(decision.intent, 'product');
  // An empty query is what stops the catalog from searching the whole sentence.
  assert.equal(decision.query, '');
  assert.equal(serviceQuestion(question), true);
  assert.equal(serviceQuestion('bei ya EAP 650'), false);
  assert.equal(isAffirmation('Ndio'), true);
  assert.equal(isAffirmation('bei ya EAP 650'), false);
});

test('a fitting quote selects the shop or customer rate from the stated ownership', async () => {
  const product = { name: 'TP LINK EAP 650', category: 'OUTDOOR ACCESS POINT', type: 'Product',
    price: { amount: 450000, currency: 'TZS' } };
  const supplied = await installationAside(product, 'Nikinunua kwenu installation na waya meter 15', say);
  assert.match(supplied, /Ufungaji TZS 120,000 kwa kazi/);
  assert.match(supplied, /Jumla.*TZS 607,500/);
  assert.doesNotMatch(supplied, /Type A|Type B|TZS 80,000/);
  const existing = await installationAside(product, 'Tayari nina kifaa, bei ya installation na waya mita 15', say);
  assert.match(existing, /Ufungaji TZS 80,000 kwa kazi/);
  assert.match(existing, /Jumla.*TZS 117,500/);
  assert.doesNotMatch(existing, /Type A|Type B|TZS 450,000/);
});

test('a fitting question with no model asks one useful question and keeps the stated cable quote', async () => {
  const fees = await installationOnlyAside('bei ya installation na waya meter 15', say);
  assert.doesNotMatch(fees, /TYPE [AB]/);
  assert.match(fees, /Ni modeli gani/);
  assert.match(fees, /TZS 37,500/);
});

test('a cable-only question quotes cable instead of installation', async () => {
  const cable = await installationOnlyAside('bei ya waya mita 20', say);
  assert.match(cable, /Waya: CAT 6 CABLE — TZS 2,500 kwa mita/);
  assert.match(cable, /Mita 20 = TZS 50,000/);
  assert.doesNotMatch(cable, /AP INSTALLATION/);
});

test('a customer who corrects the assistant can restate the cable question directly', async () => {
  const conversation = {id:'playground',stage:'inquiry',memory:{}};
  const reply = await customerTurn(client,conversation,
    'Hunielewi, nilichouliza ni bei ya waya mita 20',[]);
  assert.match(reply.body,/CAT 6 CABLE.*2,500 kwa mita/);
  assert.match(reply.body,/Mita 20 = TZS 50,000/);
  assert.doesNotMatch(reply.body,/Nimechanganya|AP INSTALLATION/);
  const english = await customerTurn(client,{...conversation,memory:{language:'en'}},
    'That’s not what I asked. What is the price for 20 meters of cable?',[]);
  assert.match(english.body,/20 m.*TZS 50,000/);
  const correctionOnly = await customerTurn(client,{...conversation,memory:{product:{id:'eap650',name:'EAP 650'}}},
    'Swahiba mbona huelewi 🤣',[
      {direction:'inbound',body:'EAP 650 inaenda umbali gani'},
      {direction:'outbound',body:'Unahitaji waya wa mita ngapi?'},
      {direction:'inbound',body:'Duh'},
      {direction:'outbound',body:'Karibu. Niambie unahitaji nini.'},
      {direction:'inbound',body:'Hunielewi🤣🤣'},
    ]);
  assert.match(correctionOnly.body,/umbali wa Wi‑Fi wa EAP 650/);
  assert.match(correctionOnly.body,/Maelezo niliyonayo hayataji umbali maalum/);
  assert.doesNotMatch(correctionOnly.body,/jumla ya oda/);
});

test('the bot answers the follow-up instead of dumping service names as models', async () => {
  const outcome = await respond(client, {
    id: '1', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
    mode: 'bot', stage: 'quoted', unread_count: 0, last_body: null, last_at: null,
    memory: { product: { id: 'eap650', name: 'TP LINK EAP 650' }, quoteFor: 'product' },
  }, 'Je nikichukua vifaa kwenu bei ya installation ni shingapi na waya meter 15 jumla shingapi', []);
  assert.doesNotMatch(outcome.body, /Sijapata bidhaa/);
  assert.doesNotMatch(outcome.body, /Zilizopo karibu/);
  assert.match(outcome.body, /Jumla/);
  assert.match(outcome.body, /TZS 607,500/);
});

test('a plain yes answers the installation offer the bot just made', async () => {
  const outcome = await respond(client, {
    id: '2', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
    mode: 'bot', stage: 'quoted', unread_count: 0, last_body: null, last_at: null,
    memory: { product: { id: 'eap650', name: 'TP LINK EAP 650' }, quoteFor: 'product', awaitingService: true },
  }, 'Ndio', []);
  assert.match(outcome.body, /utavinunua kwetu au tayari unavyo/);
  assert.equal(outcome.memory.awaitingService, undefined);
});

test('answers to a fitting question complete the quote before the model or a stale support intake can reinterpret them', async (t) => {
  const originalFetch = globalThis.fetch;
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'https://api.deepseek.com/chat/completions') throw new Error('A pending quote answer needs no classification');
    return originalFetch(url, options);
  });
  config.DEEPSEEK_API_KEY = 'test-only';
  t.after(() => { config.DEEPSEEK_API_KEY = undefined; });
  const product = { id: 'eap650', name: 'TP LINK EAP 650' };
  const pending = { language: 'sw', product, quoteFor: 'product', lastQuote: 'TP LINK EAP 650 — TZS 450,000',
    support: { waitingFor: 'system', problem: 'Portal was unavailable' },
    installationQuote: { productId: product.id, fitting: true, awaiting: 'supply' } };
  for (const answer of ['Kwenu', 'Kwenu mkuu', 'From you please']) {
    const turn = await customerTurn(client, { id: 'playground', stage: 'quoted', memory: pending }, answer, []);
    assert.match(turn.body, /TZS 570,000/);
    assert.equal(turn.memory.installationQuote.supply, 'shop');
    assert.equal(turn.memory.installationQuote.awaiting, undefined);
    assert.equal(turn.stage, 'quoted');
  }
  const own = await customerTurn(client, { id: 'playground', stage: 'quoted', memory: pending }, 'Tayari ninavyo', []);
  assert.match(own.body, /Jumla.*TZS 80,000/);
  assert.doesNotMatch(own.body, /TZS 450,000/);
  const addedCable = await customerTurn(client, { id: 'playground', stage: 'quoted', memory: {
    ...pending, installationQuote: { productId: product.id, supply: 'shop', fitting: true, wantsCable: true, awaiting: 'cable' },
  } }, 'Mita 30', []);
  assert.match(addedCable.body, /mita 30 × TZS 2,500 = TZS 75,000/);
  assert.match(addedCable.body, /Jumla.*TZS 645,000/);
  assert.equal(fetchMock.mock.calls.some(call => call.arguments[0] === 'https://api.deepseek.com/chat/completions'), false);
});

test('an acknowledgement after the completed quote keeps that order in scope', async () => {
  const order = { currency: 'TZS', lines: [{ name: 'TP LINK EAP 650', quantity: 1, unitPrice: 450000 }] };
  const memory = { language: 'sw', quoteFor: 'product', lastQuote: 'TP LINK EAP 650 — TZS 450,000',
    installationQuote: { productId: 'eap650', supply: 'shop', total: 570000, order } };
  const reply = await customerTurn(client, { id: 'playground', stage: 'quoted', memory }, 'Ok', []);
  assert.match(reply.body, /kuendelea na oda/);
  assert.equal(reply.stage, undefined);
  assert.equal(reply.document, undefined);
  assert.deepEqual(reply.memory.installationQuote.order, order);
});

test('installation rows are never suggested as alternative models', async () => {
  const nearby = await nearbyModels('installation waya meter jumla');
  assert.deepEqual(nearby, []);
});

test('a device named inside the question still gets its own price plus the fitting', async () => {
  const outcome = await respond(client, {
    id: '3', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
    mode: 'bot', stage: 'inquiry', unread_count: 0, last_body: null, last_at: null, memory: {},
  }, 'bei ya installation ya EAP 650 na waya meter 10 nikinunua kwenu', []);
  assert.match(outcome.body, /TP LINK EAP 650 — TZS 450,000/);
  assert.match(outcome.body, /Jumla/);
  // 15 metres must not be assumed when the customer named 10.
  assert.match(outcome.body, /mita 10 × TZS 2,500 = TZS 25,000/);
});

test('a generic word does not send a fitting question to the product catalog', async () => {
  const outcome = await respond(client, {
    id: '4', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
    mode: 'bot', stage: 'inquiry', unread_count: 0, last_body: null, last_at: null, memory: {},
  }, 'bei ya installation ya router ni ngapi', []);
  assert.doesNotMatch(outcome.body, /Sijapata bidhaa/);
  assert.match(outcome.body, /Ni modeli gani/);
});

test('the screenshot journey remembers two devices and 30 metres and adds the chosen system payment', async () => {
  const chat = { id: 'playground', stage: 'inquiry', memory: {} };
  for (const line of ['Bei ya EAP 650', 'nikihitaji mbili inakuwa je', 'na waya meter 30 inakuwa je bei']) {
    const turn = await respond(client, chat, line, []);
    chat.memory = turn.memory;
  }
  assert.equal(chat.memory.installationQuote.quantity, 2);
  assert.equal(chat.memory.installationQuote.cableMeters, 30);
  const bundle = await respond(client, chat, 'sawa sawa kwaiyo nikinunua kwenu vifaa na waya pamoja na installation plus kulipia mfumo kwa mara ya kwanza itakuwa ni bei gani', []);
  assert.match(bundle.body, /2 × TZS 450,000 = TZS 900,000/);
  assert.match(bundle.body, /Ufungaji TZS 120,000 kwa kazi/);
  assert.match(bundle.body, /mita 30 × TZS 2,500 = TZS 75,000/);
  assert.match(bundle.body, /Jumla kabla ya ada ya mfumo.*TZS 1,095,000/);
  assert.match(bundle.body, /WoteFy au LubFy/);
  assert.doesNotMatch(bundle.body, /Type [AB]|mita 15/);

  const plans = await respond(client, { ...chat, memory: bundle.memory }, 'WoteFy', []);
  assert.match(plans.body, /Starter TZS 10,000.*TZS 1,105,000/);
  assert.match(plans.body, /Growth TZS 25,000.*TZS 1,125,000/);
  const selected = await respond(client, { ...chat, memory: plans.memory }, 'Growth', []);
  assert.match(selected.body, /TZS 1,125,000/);
  assert.doesNotMatch(selected.body, /Starter/);
});

test('a two-device LubFy request keeps the order through confirmation and PDF delivery', async () => {
  const chat = { id: 'chat-proforma', stage: 'quoted', memory: {
    language: 'sw', product: { id: 'eap650', name: 'TP LINK EAP 650' }, quoteFor: 'product',
    installationQuote: { productId: 'eap650', quantity: 2, supply: 'shop', wantsCable: true,
      cableMeters: 30, wantsPlan: true, system: 'lubfy', awaiting: 'plan',
      planNames: ['LubFy Growth', 'LubFy Power', 'LubFy Ultra'] },
  } };
  const recovered = await customerTurn(client, structuredClone(chat), 'nitengenezee invoice nitumie nione', [
    { direction: 'inbound', body: 'nataka lubfy ya plan ya vifaa 2' },
    { direction: 'outbound', body: 'TP LINK EAP 650 — TZS 450,000' },
    { direction: 'inbound', body: 'nitengenezee invoice nitumie nione' },
  ]);
  assert.match(recovered.body, /LubFy Power — TZS 25,000/);
  assert.match(recovered.body, /niambie nikutumie PDF/);
  const turn = async (message) => {
    const result = await customerTurn(client, chat, message, [], false, undefined, false, 'account:' + message);
    chat.memory = JSON.parse(JSON.stringify(result.memory, (_key, value) => (
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value
    )));
    return result;
  };
  const plan = await turn('nataka lubfy ya plan ya vifaa 2');
  assert.match(plan.body, /LubFy Power TZS 25,000/);
  assert.doesNotMatch(plan.body, /LubFy (Growth|Ultra)/);
  const preview = await turn('nitengenezee invoice nitumie nione');
  assert.match(preview.body, /TP LINK EAP 650 × 2/);
  assert.match(preview.body, /CAT 6 CABLE, mita 30/);
  assert.match(preview.body, /Ufungaji/);
  assert.match(preview.body, /TZS 1,120,000/);
  assert.match(preview.body, /niambie nikutumie PDF/);
  const pending = structuredClone(chat);
  const changed = await customerTurn(client, structuredClone(pending), 'Ndio ila ongeza waya mita 40', [],
    false, undefined, false, 'account:change');
  assert.equal(changed.document, undefined);
  assert.match(changed.body, /CAT 6 CABLE, mita 40/);
  assert.match(changed.body, /Ufungaji/);
  assert.match(changed.body, /LubFy Power/);
  assert.equal(proformas.length, 0);
  const sent = await turn('Ndio mkuu');
  assert.match(sent.body, /PF-12345678901234567890/);
  assert.match(sent.document.bytes.toString(), /^%PDF-/);
  assert.equal(chat.memory.documentRequest, undefined);
  assert.deepEqual(proformas[0].items.map(({ productId, quantity, role }) => [productId, quantity, role]),
    [['eap650', 2, 'device'], ['cat6', 30, 'cable'], ['ap-a', 1, 'installation']]);
  assert.equal(proformas[0].plan.name, 'LubFy Power');
  assert.equal(chat.memory.issuedProforma.number, 'PF-12345678901234567890');
  const pay = await turn('Nataka kulipia hiyo');
  assert.equal(pay.stage, 'ready_to_pay');
  assert.match(pay.body, /PF-12345678901234567890/);
  assert.match(pay.memory.documentSummary, /CAT 6 CABLE, mita 30/);
  const afterIssueEdit = await customerTurn(client, structuredClone(chat), 'Ongeza waya mita 45', [],
    false, undefined, false, 'account:after-issue-edit');
  assert.equal(afterIssueEdit.document, undefined);
  assert.equal(afterIssueEdit.memory.issuedProforma, undefined);
  assert.equal(afterIssueEdit.memory.supersededProforma, true);
  assert.match(afterIssueEdit.body, /CAT 6 CABLE, mita 45/);
  const prematurePayment = await customerTurn(client, { ...chat, memory: afterIssueEdit.memory }, 'Nataka kulipia hiyo', [],
    false, undefined, false, 'account:revised-payment');
  assert.equal(prematurePayment.stage, undefined);
  assert.match(prematurePayment.body, /Tuthibitishe kwanza proforma hii/);
  assert.ok(prematurePayment.memory.documentRequest?.order);

  const history = [
    { direction: 'outbound', body: preview.body },
    { direction: 'inbound', body: 'Ndio mkuu' },
    { direction: 'outbound', body: 'Karibu. Niambie unahitaji nini — mfumo, kifaa, au msaada wa tatizo lolote?' },
  ];
  delete pending.memory.documentRequest;
  const oldChat = await customerTurn(client, pending, 'Ndio ila ufanye alaka', history,
    false, undefined, false, 'account:previous-chat');
  assert.ok(oldChat.document);
  const afterDelivery = await customerTurn(client, { ...pending, memory: oldChat.memory }, 'Ndio mkuu', [
    ...history, { direction: 'outbound', body: oldChat.body },
  ], false, undefined, false, 'account:after-delivery');
  assert.equal(afterDelivery.document, undefined);
  assert.equal(proformas.length, 2);
});

test('proforma confirmation accepts natural assent and leaves changes and questions unconfirmed', () => {
  for (const phrase of ['Ndiyo', 'Ndio mkuu', 'Mkuu, ndio', 'Ndio ila ufanye alaka', 'Sawa boss, nitumie PDF',
    'Nimekubali, tafadhali tuma', 'Yes, please send it', 'Tuma PDF sasa hivi']) {
    assert.ok(confirmsProforma(phrase), phrase);
  }
  for (const phrase of ['Mkuu', 'Asante', 'Hapana', 'Ndio?', 'Ndio ila usitume', 'Sawa ila subiri',
    'Ndio ila ongeza waya mita 40', 'Ndiyo, lakini nipe WoteFy', 'Sawa unamaanisha nini']) {
    assert.equal(confirmsProforma(phrase), false, phrase);
  }
});

test('a paraphrased document request and contextual reply go through the same verified PDF flow', async (t) => {
  const chat = { id: 'contextual-proforma', stage: 'quoted', memory: {
    language: 'sw', product: { id: 'eap650', name: 'TP LINK EAP 650' }, quoteFor: 'product',
    installationQuote: { productId: 'eap650', quantity: 2, supply: 'shop', wantsCable: true,
      cableMeters: 30, wantsPlan: true, system: 'lubfy', awaiting: 'plan' },
  } };
  chat.memory = (await customerTurn(client, chat, 'nataka lubfy ya plan ya vifaa 2', [])).memory;
  const originalFetch = globalThis.fetch;
  const replies = [
    { intent: 'document_preview', language: 'sw', query: '' },
    { intent: 'order_question' },
    { intent: 'waiting' },
    { intent: 'unclear' },
    { intent: 'approve' },
    { intent: 'hold' },
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url !== 'https://api.deepseek.com/chat/completions') return originalFetch(url, options);
    const answer = replies.shift();
    assert.ok(answer, 'unexpected model request');
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }] });
  });
  config.DEEPSEEK_API_KEY = 'test-only';
  t.after(() => { config.DEEPSEEK_API_KEY = undefined; });
  const send = async (text) => {
    const outcome = await customerTurn(client, chat, text, [], false, undefined, false, 'contextual:' + text);
    chat.memory = outcome.memory;
    return outcome;
  };
  const preview = await send('Nipatie ile karatasi yenye mchanganuo wa gharama zote');
  assert.match(preview.body, /niambie nikutumie PDF/);
  assert.equal(preview.document, undefined);
  const question = await send('Hizo gharama za mwanzo zinajumuisha nini?');
  assert.match(question.body, /CAT 6 CABLE, mita 30/);
  assert.ok(chat.memory.documentRequest?.order);
  const waiting = await send('Bado sijaona ile karatasi mnayotaka kunitumia');
  assert.match(waiting.body, /Oda hii ikiwa sawa/);
  assert.equal(waiting.document, undefined);
  assert.ok(chat.memory.documentRequest?.order);
  const beforeApproval = structuredClone(chat.memory);
  assert.equal((await send('Ngoja nione kwanza inakuwaje')).document, undefined);
  const confirmation = 'Hiyo hesabu imenikaa vizuri, iweke hapa niwe nayo';
  assert.equal(confirmsProforma(confirmation), false);
  assert.ok((await send(confirmation)).document);
  assert.equal(chat.memory.documentRequest, undefined);
  chat.memory = beforeApproval;
  const hold = await send('Subiri kwanza, usitume hiyo PDF');
  assert.match(hold.body, /nimeweka proforma pembeni/);
  assert.equal(hold.document, undefined);
  assert.equal(chat.memory.documentRequest, undefined);
  assert.deepEqual(replies, []);
});

test('a direct PDF request opens a verified preview and respects a newer list under review', async () => {
  const chat = { id: 'playground', stage: 'quoted', memory: { language: 'sw', product: { id: 'eap650', name: 'EAP 650' } } };
  const cable = await customerTurn(client, chat, 'Na wire mita 15?', []);
  const current = { ...chat, memory: cable.memory };
  for (const text of ['naomba nitengenezee pdf', 'Nitumie PDF ya hiyo oda mkuu']) {
    const preview = await customerTurn(client, structuredClone(current), text, []);
    assert.match(preview.body, /EAP 650.*mita 15.*Jumla.*487,500/s);
    assert.ok(preview.memory.documentRequest?.order);
    assert.equal(preview.document, undefined);
  }
  const review = await customerTurn(client, { ...chat, memory: { ...cable.memory, documentReviewPending: true } },
    'Nitumie PDF ya hiyo oda', []);
  assert.match(review.body, /orodha mpya.*timu ya mauzo/);
  assert.equal(review.memory.documentRequest, undefined);
  const docs = await customerTurn(client, structuredClone(current), 'Nitumie PDF ya specifications', []);
  assert.equal(docs.memory.documentRequest, undefined);
});

test('the confirmed photo model is matched with the brand before using live catalog pricing', async () => {
  const memory = {language:'sw',deviceIdentification:{purpose:'catalog',brand:'Tp link'}};
  const chat = {id:'playground',stage:'inquiry',memory};
  const matched = await customerTurn(client,chat,'Model EAP 650',[]);
  assert.match(matched.body,/TP LINK EAP 650.*450,000.*stock/);
  assert.doesNotMatch(matched.body,/nimesoma|Hizi ni modeli/);
  assert.equal(matched.memory.deviceIdentification,undefined);
  const mismatch = await customerTurn(client,{...chat,memory:{...memory,deviceIdentification:{purpose:'catalog',brand:'Cudy'}}},'Model EAP 650',[]);
  assert.match(mismatch.body,/Bado sijathibitisha bei na stock/);
  assert.doesNotMatch(mismatch.body,/450,000/);
  const browse = await customerTurn(client,chat,'Ninaweza kuona TP Link devices mnazouza?',[]);
  assert.match(browse.body,/TP LINK EAP 650.*450,000/);
  assert.doesNotMatch(browse.body,/kwenye lebo|Cudy/);
});

test('a requested AP count prices the platform subscription without rewriting an open quote', async () => {
  const memory = {product:{id:'eap650',name:'TP LINK EAP 650'},installationQuote:{productId:'eap650',quantity:2,awaiting:'system'}};
  const chat = {id:'playground',stage:'quoted',memory};
  const question = 'mm nauliza nikiwa na vifa vi 4 vya eap nalipia shingap wkneye wotefy au lubfy';
  const result = await customerTurn(client,chat,question,[]);
  assert.match(result.body,/AP 4 za Omada/);
  assert.match(result.body,/WoteFy.*Growth.*25,000 kwa mwezi.*hadi vifaa 6.*ada ya kuanza TZS 5,000/);
  assert.match(result.body,/LubFy Ultra.*50,000 kwa mwezi.*hadi vifaa 5/);
  assert.doesNotMatch(result.body,/450,000|LubFy Power/);
  assert.deepEqual(result.memory.installationQuote,memory.installationQuote);
  assert.equal(result.stage,undefined);
  const follow = await customerTurn(client,chat,'niambie bei yake yake inakuwa je',[{direction:'inbound',body:question}]);
  assert.match(follow.body,/AP 4.*LubFy Ultra/s);
  const smaller = await customerTurn(client,{...chat,memory:result.memory},'Na nikiwa na AP 2?',[]);
  assert.match(smaller.body,/AP 2.*WoteFy.*LubFy Power/s);
  assert.deepEqual(smaller.memory.installationQuote,memory.installationQuote);
  const selected = await customerTurn(client,{...chat,memory:smaller.memory},'LubFy je mkuu?',[]);
  assert.match(selected.body,/AP 2.*LubFy Power/s);
  assert.doesNotMatch(selected.body,/WoteFy/);
  const larger = await customerTurn(client,{...chat,memory:selected.memory},'And if I have 7 APs?',[]);
  assert.match(larger.body,/LubFy.*(?:no plan for 7 devices|unaotosha vifaa 7)/);
  assert.doesNotMatch(larger.body,/WoteFy/);
  const shopping = await customerTurn(client,{...chat,memory:selected.memory},'Bei ya EAP 650?',[]);
  assert.match(shopping.body,/EAP 650.*450,000/);
  assert.equal(shopping.memory.omadaSubscription,undefined);
  const english = await customerTurn(client,{...chat,memory:{language:'en'}},'How much is LubFy monthly for 7 EAPs?',[]);
  assert.match(english.body,/no plan for 7 devices/);
});

test('an expansion checks the named plan against existing devices plus additions and new site limits', async () => {
  const chat = { id: 'playground', stage: 'inquiry', memory: {
    language: 'sw', systemInUse: 'wotefy', omadaExpansion: { site: 'same', system: 'wotefy' },
    installationQuote: { productId: 'eap650', quantity: 2 },
  } };
  const ask = (text, memory = chat.memory) => customerTurn(client, { ...chat, memory }, text, []);
  const start = await ask('Nitaongeza AP mbili, plan yangu itatosha?');
  assert.match(start.body, /Jina la mpango wako.*vifaa vingapi tayari/);
  assert.equal(start.memory.omadaCapacityCheck.added,2);
  assert.doesNotMatch(start.body,/Packages|TZS/);
  const plan = await ask('Starter',start.memory);
  assert.match(plan.body,/vifaa vingapi tayari/);
  const result = await ask('Nina AP moja',plan.memory);
  assert.match(result.body,/Vifaa 1.*\+ 2 vipya = 3.*Starter ni vifaa 1.*haut[o]shi/);
  assert.equal(result.memory.omadaCapacityCheck,undefined);
  assert.deepEqual(result.memory.installationQuote,chat.memory.installationQuote);
  const enough = await ask('Growth, AP moja',start.memory);
  assert.match(enough.body,/Growth ni vifaa 6.*unatosha/);
  const newSite = await ask('I already have one AP and three sites. Can my current LubFy Power plan handle two more APs at another site?',{language:'en'});
  assert.match(newSite.body,/1 registered devices \+ 2 new = 3.*allows 3 devices.*4 sites.*limit is 3.*isn’t enough/);
  const unrelated = await ask('Bei ya EAP 650?',start.memory);
  assert.match(unrelated.body,/EAP 650.*450,000/);
  assert.equal(unrelated.memory.omadaCapacityCheck,undefined);
});

test('an Omada buyer asking for advice gets a recommendation before LubFy prices', async () => {
  const chat = { id: 'playground', stage: 'quoted', memory: {
    product: { id: 'eap650', name: 'TP LINK EAP 650' }, quoteFor: 'product',
    installationQuote: { productId: 'eap650', quantity: 2, supply: 'shop', wantsCable: true,
      cableMeters: 30, wantsPlan: true, awaiting: 'system' },
  } };
  const advice = await respond(client, chat,
    'mimi nahitaji lubfy ila unanishauli je kwa wewe unavyo kati ya vifaa hivi je mfumo upi ni best', []);
  assert.match(advice.body, /EAP 650.*ningependekeza \*WoteFy\*/);
  assert.match(advice.body, /LubFy.*Omada Controller/);
  assert.doesNotMatch(advice.body, /MikroTik|firmware|TZS/);
  assert.ok(advice.body.length <= 330);
  assert.equal(advice.stage, undefined);
  assert.equal(advice.memory.installationQuote.awaiting, 'system');
  assert.equal(advice.memory.installationQuote.system, 'lubfy');
  assert.equal(advice.memory.installationQuote.quantity, 2);
  assert.equal(advice.memory.installationQuote.cableMeters, 30);

  const reply = await customerTurn(client, { ...chat, memory: advice.memory }, 'Sawa', []);
  assert.match(reply.body, /\*LubFy\*/);
  assert.match(reply.body, /Jumla kabla ya ada ya mfumo.*TZS 1,095,000/);
});

test('mixed-language wire enquiry keeps device, total, invoice and Wi-Fi range separate', async () => {
  const chat = { id: 'wire-context', stage: 'inquiry', memory: { language: 'sw' } };
  const history = [];
  const turn = async (text) => {
    const result = await customerTurn(client, chat, text, history);
    chat.memory = result.memory;
    history.push({ direction: 'inbound', body: text }, { direction: 'outbound', body: result.body });
    return result;
  };
  assert.match((await turn('Eap 650 unayo?')).body, /450,000/);
  const included = await turn('Napata na wire na mfumo?');
  assert.match(included.body, /kwa kifaa/);
  assert.match(included.body, /Ada ya mfumo/);
  assert.match((await turn('Nauliza Kama kwa 450,000 napata na wire')).body, /2,500 kwa mita/);
  const combo = await turn('Lakini Naomba uniambie Nikitaka kuchukua eap 650 na wire mita 15 gharama ni sh ngapi');
  assert.match(combo.body, /487,500/);
  assert.match((await turn('Na wire mita 15?')).body, /487,500/);
  assert.match((await turn('Kwaio Jumla ni bei gani')).body, /487,500/);
  const invoice = await turn('Naomba invoice ya malipo');
  assert.match(invoice.body, /487,500/);
  assert.equal(invoice.memory.documentRequest.order.lines.length, 2);
  for (const text of ['Nasubiria', 'Bado nangoja ile PDF mkuu', 'I’m still waiting for the PDF']) {
    const waiting = await turn(text);
    assert.match(waiting.body, /Oda hii ikiwa sawa|If the order above looks right/);
    assert.equal(waiting.document, undefined);
    assert.deepEqual(waiting.memory.documentRequest.order, invoice.memory.documentRequest.order);
  }
  const confirmed = await turn('Ndiyo mkuu');
  assert.match(confirmed.body, /Oda imethibitishwa|Order confirmed/);
  assert.equal(confirmed.memory.documentRequest, undefined);
  const revised = await turn('Nahitaji invoice ya 650 na waya meter 15');
  assert.equal(revised.memory.documentRequest.order.lines.length, 2);
  assert.equal(chat.memory.facts.coverage_m, undefined);
  const range = await turn('Inaenda mita ngapi');
  assert.match(range.body, /Wi-Fi.*umbali|umbali.*Wi-Fi/);
  assert.doesNotMatch(range.body, /[Ww]aya wa mita ngapi/);
  assert.match((await turn('Swahiba mbona huelewi 🤣')).body, /Nimechanganya.*EAP 650/);
});

test('a customer can revise a single proforma to all equipment and then select the current device', async () => {
  const product = {id:'eap650',name:'TP LINK EAP 650'};
  const order = {currency:'TZS',lines:[{productId:product.id,name:product.name,quantity:1,unitPrice:450000,role:'device'}]};
  const start = {id:'playground',stage:'quoted',memory:{language:'sw',quoteFor:'product',product,
    facts:{equipment:product.name},installationQuote:{productId:product.id,order},documentRequest:{kind:'invoice',order}}};
  const turn = (chat, text, memory = chat.memory, requestKey) => customerTurn(client, {...chat,memory}, text, [], false, undefined, false, requestKey);
  const expanded = await turn(start,'hapana naomba weke device zote mlizo nazo');
  assert.equal(expanded.handoff,true);
  assert.match(expanded.body,/proforma ya vifaa vyote/);
  assert.equal(expanded.memory.documentRequest,undefined);
  assert.equal(expanded.memory.installationQuote,undefined);
  const repeated = await turn(start,'duu mm naomba invopice ya access point au vifaa ulivyo navyo vtyote',expanded.memory);
  assert.equal(repeated.memory.documentReviewPending,true);
  assert.doesNotMatch(repeated.body,/EAP 650 × 1|hotspot ya ndani/);
  const selected = await turn(start,'ok nipe hii maana nakuambia ya vifaa vyote wew eunasema hii',
    {...repeated.memory,handoffPending:true});
  assert.match(selected.body,/proforma.*EAP 650 × 1/s);
  assert.equal(selected.memory.documentReviewPending,undefined);
  assert.deepEqual(selected.memory.documentRequest.order.lines,order.lines);
  const retry = await turn(start,'wewe unielewi kabisa basinip einvoice ya hii device',
    {...repeated.memory,documentReviewPending:undefined});
  assert.deepEqual(retry.memory.documentRequest.order.lines,order.lines);
  const approved = await turn(start,'Ndiyo, nitumie PDF',selected.memory,'revised-single-device');
  assert.ok(approved.document);
  assert.equal(approved.memory.issuedProforma.order.lines.length,1);
});

test('adding a subscription to a cable order keeps the equipment and does not add fitting', async () => {
  const chat = { id: 'playground', stage: 'quoted', memory: { language: 'sw', product: { id: 'eap650', name: 'TP LINK EAP 650' } } };
  const cable = await customerTurn(client, chat, 'Na wire mita 15?', []);
  assert.equal(cable.memory.installationQuote.fitting, false);
  const plans = await customerTurn(client, {...chat,memory:cable.memory}, 'Nahitaji pia gharama ya LubFy kwa hiyo oda', []);
  assert.match(plans.body, /Jumla kabla ya ada ya mfumo.*487,500/);
  assert.match(plans.body, /LubFy Growth.*502,500/);
  assert.doesNotMatch(plans.body, /Ufungaji|Fitting/);
  assert.equal(plans.memory.installationQuote.awaiting, 'plan');
  const chosen = await customerTurn(client, {...chat,memory:plans.memory}, 'Growth', []);
  assert.deepEqual(chosen.memory.installationQuote.order.lines.map(line => line.role), ['device', 'cable']);
  assert.equal(chosen.memory.installationQuote.order.plan.name, 'LubFy Growth');
  const preview = await customerTurn(client, {...chat,memory:chosen.memory}, 'Nitengenezee invoice', []);
  assert.match(preview.body, /Jumla ya kuanza.*502,500/);
  assert.doesNotMatch(preview.body, /Ufungaji|Fitting/);
});

test('a recommendation stays grounded when the customer names mixed or unconfirmed hardware', async () => {
  const existing = { id: 'playground', stage: 'quoted', memory: { product: { id: 'eap650', name: 'TP LINK EAP 650' } } };
  const mixed = await respond(client, existing, 'Mfumo upi ni best kwa Omada EAP650 na MikroTik?', []);
  assert.match(mixed.body, /ningependekeza \*LubFy\*/);
  const other = await respond(client, existing, 'Kwa COMFAST CF-E5 mfumo upi ni best?', []);
  assert.match(other.body, /Uoanifu wa kifaa ulichotaja unahitaji kuthibitishwa/);
  assert.doesNotMatch(other.body, /ningependekeza/);
});

test('purchase inflections resume an installation estimate and preserve the quoted device', async () => {
  const chat = {id:'playground',stage:'quoted',memory:{language:'sw',product:{id:'eap650',name:'TP LINK EAP 650'}}};
  const first = await customerTurn(client,chat,'Bei ya installation',[]);
  assert.match(first.body,/utavinunua kwetu/);
  for (const text of ['Na vinunua kwenu', 'Nitavinunua kwenu', 'Nina ki nunua kwako mkuu']) {
    const result = await customerTurn(client,{...chat,memory:structuredClone(first.memory)},text,[]);
    assert.match(result.body,/EAP 650.*Ufungaji TZS 120,000/s);
  }
});

test('a WoteFy quote for a non-Omada AP cannot silently include installation or a stale invoice', async () => {
  const {installationQuote,quoteSupply} = await import('../dist/installation-quote.js');
  for (const text of ['Sivinunui kwenu','Sitanunua kwenu','Nilivinunua kwenu']) assert.notEqual(quoteSupply(text),'shop');
  const details = {system:'wotefy',supply:'shop',order:{lines:[]},awaiting:'supply'};
  const body = await installationQuote({name:'Cudy AP 3000',price:{amount:350000,currency:'TZS'}},'Na vinunua kwenu',say,details);
  assert.match(body,/WoteFy.*Omada.*Cudy.*LubFy/);
  assert.doesNotMatch(body,/TZS/);
  assert.equal(details.order,undefined);
  assert.equal(details.awaiting,undefined);
});

test('a quoted monthly subscription can be identified by verified price without opening the POS',async()=>{
  const memory={system:'lubfy',plan:{kind:'subscription'}};
  const chat={id:'playground',stage:'quoted',memory};
  const history=[{direction:'outbound',body:'Packages zinazopatikana kwa sasa\n• LubFy Growth: TZS 15,000 · MONTHLY'}];
  for(const text of ['Hiyo ya 15000','ile ya 15,000']){
    const r=await customerTurn(client,chat,text,history);
    assert.match(r.body,/LubFy Growth.*Billing/s);
  }
  const other=await customerTurn(client,chat,'Hiyo ya 25000',history);
  assert.doesNotMatch(other.body,/LubFy Power/);
  const wait=await customerTurn(client,chat,'Ok acha nisubiri muda Uishe plan itakuja nitalipa',history);
  assert.doesNotMatch(wait.body,/MONTHLY/);
});
