import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';

// A customer's distance is a requirement, not a model number. The device that
// actually reaches it may sit below the first five catalog rows, so the answer
// has to come from the recorded datasheet, not from catalog order.
const products = [
  { id: 'cf', name: 'COMFAST CF-WA 933', sku: 'CFWA933', type: 'Product', unit: 'pcs',
    brand: 'COMFAST', category: 'ACCESS POINT', description: '<p>Outdoor Wi-Fi 6 AP</p>',
    price: { amount: 550000, currency: 'TZS' }, images: [] },
  { id: 'rap', name: 'RG RAP 52 OD', sku: 'RAP52OD', type: 'Product', unit: 'pcs',
    brand: 'RUIJIE', category: 'ACCESS POINT', description: '<p>Outdoor AP, IP65</p>',
    price: { amount: 270000, currency: 'TZS' }, images: [] },
  { id: 'eap110', name: 'TP LINK EAP 110', sku: 'EAP110', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'OUTDOOR ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING 70-100 METRES',
    price: { amount: 200000, currency: 'TZS' }, images: [] },
  { id: 'eap225', name: 'TP LINK EAP 225', sku: 'EAP225', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'OUTDOOR ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING UP TO 120 METRES',
    price: { amount: 300000, currency: 'TZS' }, images: [] },
  { id: 'eap610', name: 'TP LINK EAP 610', sku: 'EAP610', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'OUTDOOR ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING UP TO 200 METRES',
    price: { amount: 430000, currency: 'TZS' }, images: [] },
  { id: 'eap650', name: 'TP LINK EAP 650', sku: 'EAP650', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'OUTDOOR ACCESS POINT', description: '',
    price: { amount: 450000, currency: 'TZS' }, images: [] },
  { id: 'cudy', name: 'Cudy AP 3000', sku: 'AP3000', type: 'Product', unit: 'pcs',
    brand: 'CUDY', category: 'ACCESS POINT', description: '<p>Outdoor AX3000 AP</p>',
    price: { amount: 300000, currency: 'TZS' }, images: [] },
  { id: 'cat6', name: 'CAT 6 OUTDOOR', sku: 'CAT6', type: 'Product', unit: 'meter',
    brand: 'CSOLUTION', category: 'CABLE', description: '<p>Cable sold per metre</p>',
    price: { amount: 1500, currency: 'TZS' }, images: [] },
];

const outOfStock = new Set();
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://fixture');
  const tokens = (url.searchParams.get('search') ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const reply = body => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (url.pathname === '/products') {
    return reply({ items: products.filter(item => tokens.every(token =>
      `${item.name} ${item.sku} ${item.brand ?? ''} ${item.category ?? ''}`.toLowerCase().includes(token)))
      .map(item => ({ ...item, available_to_sell: outOfStock.has(item.id) ? 0 : 5 })) });
  }
  const availability = /^\/products\/([\w-]+)\/availability$/.exec(url.pathname);
  if (availability) return reply({ available_to_sell: outOfStock.has(availability[1]) ? 0 : 5 });
  const product = products.find(item => url.pathname === `/products/${item.id}`);
  if (product) return reply(product);
  res.writeHead(404).end('{}');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
process.env.POS_BASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.CSOLUTION_POS_DB_URL;

const { respond } = await import('../dist/assistant.js');
const sheet = { model_key: 'CUDYAP3000', brand: 'CUDY', model: 'Cudy AP 3000', deployment: 'outdoor',
  wifi: '802.11ax (Wi-Fi 6, AX3000)', bands: '2.4 GHz + 5 GHz', ports: '1× 10/100/1000 Mbps',
  poe: '802.3af/at PoE', coverage_m: 320, users: 200, notes: null, source_url: null, verified: true };
// Only the datasheet lookup answers; the code under test must not depend on the DB.
const client = { query: async (sql, params) => ({
  rows: /device_specs/.test(sql) && params?.[0]?.includes(sheet.model_key) ? [sheet] : [],
}) };

after(() => server.close());

const conversation = memory => ({
  id: '1', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
  mode: 'bot', stage: 'inquiry', unread_count: 0, last_body: null, last_at: null, memory,
});

test('a stated distance leads with the model whose datasheet reaches it', async () => {
  const outcome = await respond(client, conversation({}), 'Nahitaji access point ya mita 300', []);
  assert.match(outcome.body, /^Kwa mita 300/);
  const lines = outcome.body.split('\n');
  assert.match(lines[1], /Cudy AP 3000 — TZS 300,000 · hadi mita 320/);
  // The cable is not a device and never belongs in this list.
  assert.doesNotMatch(outcome.body, /CAT 6|Waya/);
  // The distance is not read as a model number and the list is not empty.
  assert.ok(outcome.memory.productOptions?.length >= 5);
  assert.equal(outcome.memory.productOptions[0].name, 'Cudy AP 3000');
});

test('a distance nothing reaches is stated honestly, with the highest recorded figure', async () => {
  const outcome = await respond(client, conversation({}), 'Nahitaji access point ya mita 500', []);
  assert.doesNotMatch(outcome.body, /zinafikia kulingana na vipimo/);
  assert.match(outcome.body, /Kwa mita 500, hakuna modeli iliyorekodiwa kufikia umbali huo/);
  assert.match(outcome.body, /hadi mita 320/);
  // The short models are grouped as needing more than one unit, not sold as enough.
  assert.match(outcome.body, /AP ya pili/);
});

test('an Omada replacement quotes relevant catalog options and keeps the upper end of the required range', async () => {
  const history = [
    { direction: 'inbound', body: 'Acces point AX3000 Omada inaenda mita ngapi?' },
    { direction: 'outbound', body: 'Umbali hutegemea modeli na eneo.' },
  ];
  const request = 'Nataka acces point Omada ya umbali kati ya 300-350. Ni EAP ngapi na inashilingi ngapi? Nataka nibadilishe hii iliyopo ni EAP225.';
  const outcome = await respond(client, conversation({}), request, history);
  assert.equal(outcome.memory.requirements.coverageMeters, 350);
  assert.match(outcome.body, /Kwa mita 350, hakuna modeli iliyorekodiwa kufikia umbali huo/);
  assert.match(outcome.body, /TP LINK EAP 610 — TZS 430,000/);
  assert.match(outcome.body, /eneo lote.*sehemu moja hadi nyingine/);
  assert.doesNotMatch(outcome.body, /EAP 225|Cudy|CAT 6|Sijaipata bidhaa hiyo/);
  const reply = await respond(client, conversation(outcome.memory), 'Eneo lote', [
    ...history, { direction: 'inbound', body: request }, { direction: 'outbound', body: outcome.body },
  ]);
  assert.match(reply.body, /panga access point karibu/);
  assert.equal(reply.memory.requirements.coverageMeters, 350);
});

test('a customer already on Omada is not led to a model their controller cannot manage', async () => {
  const outcome = await respond(client, conversation({ facts: { fleet: 'omada', coverage_m: '150' } }),
    'Nahitaji access point ya mita 150', []);
  // The EAP family that joins their controller comes first, even though the
  // Cudy reaches further and the catalog listed it earlier.
  assert.equal(outcome.memory.productOptions[0].name.startsWith('TP LINK EAP'), true);
  // And the mismatched model is named as needing its own cloud, not silently dropped.
  assert.match(outcome.body, /Kwa kuwa unatumia Omada/);
  assert.match(outcome.body, /Cudy AP 3000.*zinahitaji mfumo wao|zinahitaji mfumo wao.*Cudy AP 3000/);
});

test('the controller warning names only models the customer can see', async () => {
  // With a distance, a device whose range was never recorded is left out of the
  // printed list, so naming it in the warning discusses something never shown.
  const outcome = await respond(client, conversation({ facts: { fleet: 'omada' } }),
    'Nahitaji access point ya mita 150', []);
  const warning = outcome.body.split('\n\n').find(part => /Kwa kuwa unatumia Omada/.test(part)) ?? '';
  assert.ok(warning, 'the reply must explain the controller fit');
  assert.match(warning, /Cudy/);
  assert.doesNotMatch(warning, /COMFAST/);
});

test('a cable order keeps its metre price', async () => {
  const outcome = await respond(client, conversation({}), 'Nahitaji waya mita 300', []);
  assert.match(outcome.body, /1,500/);
  assert.doesNotMatch(outcome.body, /hadi mita 320/);
});

test('the answer about obstacles moves a remembered coverage enquiry forward', async () => {
  const product = { id: 'cf', name: 'COMFAST CF-WA 933' };
  const previous = { product, language: 'sw', installationQuote: { productId: 'cf', wantsCable: true, cableMeters: 30 } };
  const reach = await respond(client, conversation(previous), 'Inaenda umbali gani', []);
  assert.match(reach.body, /COMFAST CF-WA 933.*sina idadi ya mita iliyothibitishwa.*umbali gani/);
  const distance = await respond(client, conversation(reach.memory), 'Mita 300', [
    { direction: 'outbound', body: reach.body },
  ]);
  assert.equal(distance.memory.requirements.coverageMeters, 300);
  const open = await respond(client, conversation(distance.memory), 'Ni eneo la wazi', []);
  assert.match(open.body, /Kwa mita 300.*\n.*Cudy AP 3000.*hadi mita 320/);
  assert.doesNotMatch(open.body, /niambie eneo ni la wazi|CAT 6/);
  assert.equal(open.memory.requirements.obstacles, 'open');
  assert.equal(open.memory.product.id, product.id);
  assert.equal(open.memory.installationQuote.cableMeters, 30);
  const blocked = await respond(client, conversation(distance.memory), 'Kuna miti na kuta', []);
  assert.match(blocked.body, /mita 300.*miti au kuta.*pitisha waya/);
  assert.equal(blocked.memory.requirements.obstacles, 'obstructed');
  const next = await respond(client, conversation(blocked.memory), 'Hapa nje mna kifaa kingine kinachofika 300?', []);
  assert.match(next.body, /angala[u]? mita 300.*vizuizi.*\n.*Cudy AP 3000/s);
  assert.doesNotMatch(next.body, /COMFAST CF-WA 933|CAT 6/);
  assert.equal(next.memory.requirements.environment, 'outdoor');
  assert.equal(next.memory.product.id, product.id);
  const changed = await respond(client, conversation(open.memory), 'Mna kifaa kingine kinachofika 500?', []);
  assert.match(changed.body, /Kwa mita 500, sijathibitisha AP iliyo stock/);
  assert.equal(changed.memory.requirements.coverageMeters, 500);
  outOfStock.add('cudy');
  try {
    const unavailable = await respond(client, conversation(distance.memory), 'Ni eneo la wazi', []);
    assert.match(unavailable.body, /Kwa mita 300, sijathibitisha AP iliyo stock/);
    assert.doesNotMatch(unavailable.body, /Cudy AP 3000/);
  } finally {
    outOfStock.clear();
  }
});

test('a coverage shortlist supports bare positions and compares the same options at live prices', async () => {
  const list = await respond(client, conversation({ language: 'sw', optionQuery: 'access point',
    requirements: { environment: 'outdoor' } }), 'Tp link Mita 100', []);
  const ids = list.memory.lastOptionIds;
  assert.equal(ids.length, 3);
  const history = [{ direction: 'outbound', body: list.body }];
  const outside = await respond(client, conversation(list.memory), '5', history);
  assert.match(outside.body, /Orodha ya mwisho ina machaguo 3/);
  assert.deepEqual(outside.memory.lastOptionIds, ids);
  const selected = await respond(client, conversation(list.memory), '2', history);
  assert.equal(selected.memory.product.id, ids[1]);
  assert.equal(selected.memory.installationQuote.quantity, undefined);
  const corrected = await respond(client, conversation(outside.memory), '2', [{ direction: 'outbound', body: outside.body }]);
  assert.equal(corrected.memory.product.id, ids[1]);
  const fit = await respond(client, conversation(list.memory), 'Kipi kati ya hizo kinanifaa zaidi?', history);
  assert.match(fit.body, /mita 100.*bei ya chini.*\n.*EAP 110.*200,000.*hadi mita 100/);
  assert.doesNotMatch(fit.body, /Cudy|EAP 610/);
  assert.deepEqual(fit.memory.lastOptionIds, ids);
  assert.equal(fit.memory.product, undefined);
  const budget = await respond(client, conversation(fit.memory), 'Kwa bajeti ya 150,000 ipi nzuri?', []);
  assert.match(budget.body, /Hakuna chaguo lililothibitishwa ndani ya bajeti.*\n.*EAP 110.*200,000/);
  const english = await respond(client, conversation({ ...list.memory, language: 'en' }), 'Which one would you recommend for my site?', history);
  assert.match(english.body, /For 100 m.*recommend.*\n.*EAP 110/);
  outOfStock.add('eap110');
  try {
    const updated = await respond(client, conversation(list.memory), 'Chaguo la bei nafuu ni lipi kwa mita zangu?', history);
    assert.match(updated.body, /EAP 225.*300,000/);
    assert.doesNotMatch(updated.body, /EAP 110/);
  } finally {
    outOfStock.clear();
  }
});

test('a spec question about a new model is not answered with the last device', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 610', []);
  assert.equal(first.memory.product?.name, 'TP LINK EAP 610');
  const outcome = await respond(client, conversation(first.memory), 'Cudy AP 3000 ina ports ngapi?', []);
  assert.match(outcome.body, /^Cudy AP 3000 — TZS 300,000/);
  assert.match(outcome.body, /Outdoor AX3000 AP/);
  assert.doesNotMatch(outcome.body, /EAP 610|hadi mita 200/);
  assert.equal(outcome.memory.product?.name, 'Cudy AP 3000');
  // The follow-up still belongs to the device just discussed.
  const follow = await respond(client, conversation(outcome.memory), 'Ina uwezo wa kwenda umbali gani?', []);
  assert.match(follow.body, /^Cudy AP 3000/);
  assert.doesNotMatch(follow.body, /EAP 610/);
});

test('an unfinished WoteFy setup thought and a bare 225 Mesh question keep their own context', async () => {
  const { customerTurn } = await import('../dist/assistant.js');
  const client = { query: async () => ({ rows: [] }) };
  const conversation = { id: 'playground', memory: { language: 'sw', facts: { coverage_m: '1000', place: 'outdoor', use: 'home' } } };
  const text = 'kwenye site yangu natumia 225 nimeiwekea mfumo wa wotefy ila sasa nawaza';
  const intro = await customerTurn(client, conversation, text, []);
  assert.match(intro.body, /Unawaza kubadilisha nini/);
  assert.doesNotMatch(intro.body, /1000|Kigoma|nyumbani/);
  conversation.memory = intro.memory;
  const advice = await customerTurn(client, conversation,
    'nawaza ninunue vifaa kama vi wili nifanye mesh na hii 225 unanishauri je', [
      { direction: 'inbound', body: text }, { direction: 'outbound', body: intro.body },
    ]);
  assert.match(advice.body, /EAP225 V3.*EAP225.*Outdoor/);
  assert.match(advice.body, /hardware version/);
  assert.doesNotMatch(advice.body, /1000|POS|EAP110|EAP 650|Kigoma/);
  const version = await customerTurn(client, {...conversation,memory:advice.memory}, 'V3 mkuu', []);
  assert.match(version.body, /V3.*EAP225.*EAP225-Outdoor/);
  assert.deepEqual(version.memory.eap225MeshLabel, { model: undefined, version:'3' });
  const outdoor = await customerTurn(client, {...conversation,memory:version.memory}, 'Outdoor', []);
  assert.match(outdoor.body, /EAP225-Outdoor V3.*firmware.*umbali gani/);
  assert.equal(outdoor.memory.eap225MeshLabel.awaitingSpacing, true);
  const spacing = await customerTurn(client, {...conversation,memory:outdoor.memory}, 'Mita 80', []);
  assert.match(spacing.body, /mita 80.*mawimbi.*Kuta/);
  assert.doesNotMatch(spacing.body, /1000|katalogi/);
  const older = await customerTurn(client, {...conversation,memory:advice.memory}, 'EAP225 v2', []);
  assert.match(older.body, /EAP225 V2.*kuthibitisha Mesh.*waya/);
  const greeting = await customerTurn(client, conversation, 'habari za mda huu', []);
  assert.doesNotMatch(greeting.body, /mfumo, kifaa/);
});
