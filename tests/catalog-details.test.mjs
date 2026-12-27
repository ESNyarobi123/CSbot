import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';

// Mirrors the real POS: a category word like "access point" matches the product
// category, which is how the 2026-11-17 chat got its model list.
const products = [
  { id: 'loose-cable', name: 'CAT 6 OUTDOOR', sku: 'LOOSECAT6', type: 'Product', unit: 'pcs',
    brand: null, category: 'ACCESS POINT', price: { amount: 1500, currency: 'TZS' }, images: [] },
  { id: 'ap1', name: 'COMFLAST CF-WA 933', sku: 'CFWA933', type: 'Product', unit: 'pcs',
    brand: 'COMFLAST', category: 'ACCESS POINT', description: '<p>900Mbps outdoor AP, 2.4/5GHz</p>',
    price: { amount: 120000, currency: 'TZS' }, images: [] },
  { id: 'ap2', name: 'RG RAP 52 OD', sku: 'RAP52OD', type: 'Stocked', unit: 'pcs',
    brand: 'RUIJIE', category: 'ACCESS POINT', available_to_sell: 5, description: '<p>Outdoor AP with detachable antenna, IP65</p>',
    price: { amount: 210000, currency: 'TZS' }, images: [] },
  { id: 'ruijie-ax', name: 'RUIJIE AX1800', sku: 'AX1800-RG', type: 'Stocked', unit: 'pcs',
    brand: 'RUIJIE', category: 'ACCESS POINT', description: '<p>Outdoor AP</p>',
    price: { amount: 600000, currency: 'TZS' }, images: [] },
  { id: 'ap3', name: 'TP LINK EAP 110', sku: 'EAP110', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING 70-100 METRES',
    price: { amount: 95000, currency: 'TZS' }, images: [] },
  { id: 'ap4', name: 'TP LINK EAP 225', sku: 'EAP225', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING UP TO 120METRES',
    price: { amount: 180000, currency: 'TZS' }, images: [] },
  { id: 'ap5', name: 'TP LINK EAP 610', sku: 'EAP610', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'ACCESS POINT', description: 'OUTDOOR ACCESS POINT COVERING UP TO 200 METRES',
    price: { amount: 250000, currency: 'TZS' }, images: [{ url: 'https://assets.example.test/eap610.jpg' }] },
  { id: 'ap6', name: 'TP LINK EAP 650', sku: 'EAP650', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'ACCESS POINT', description: '<p>Outdoor Wi-Fi 6 AP for large yards</p>',
    price: { amount: 450000, currency: 'TZS' }, images: [{ url: 'https://assets.example.test/eap650.jpg' }] },
  { id: 'ap7', name: 'CAMBIUM XV2-21X', sku: 'XV221X', type: 'Product', unit: 'pcs',
    brand: 'CAMBIUM', category: 'ACCESS POINT', description: '<p>Wi-Fi 6 outdoor AP</p>',
    price: { amount: 390000, currency: 'TZS' }, images: [] },
  { id: 'ap8', name: 'COMFAST CF-E5', sku: 'CFE5', type: 'Product', unit: 'pcs',
    brand: 'COMFAST', category: 'ACCESS POINT', description: '<p>Outdoor CPE, 300Mbps</p>',
    price: { amount: 85000, currency: 'TZS' }, images: [] },
  { id: 'ap9', name: 'TPLINK EAP 615 WALL', sku: 'EAP615', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'ACCESS POINT', description: '<p>Wall plate AP</p>',
    price: { amount: 175000, currency: 'TZS' }, images: [] },
  { id: 'cat6', name: 'CAT 6 CABLE', sku: 'CAT6', type: 'Product', unit: 'meter',
    brand: 'CSOLUTION', category: 'CABLE', description: '<p>Outdoor cable sold per metre</p>',
    price: { amount: 1500, currency: 'TZS' }, images: [] },
  { id: 'svc-a', name: 'AP INSTALLATION TYPE A', sku: 'AP-A', type: 'Service', unit: 'Job',
    brand: null, category: 'SERVICE', description: '', price: { amount: 120000, currency: 'TZS' }, images: [] },
  { id: 'router', name: 'Cudy WR 3000', sku: 'WR3000', type: 'Stocked', unit: 'pcs',
    brand: 'CUDY', category: 'ROUTER', price: { amount: 150000, currency: 'TZS' }, images: [] },
  { id: 'hap', name: 'MIKROTIK HAP AX2', sku: 'HAPAX2', type: 'Product', unit: 'pcs',
    brand: 'MIKROTIK', category: 'MIKROTIK', price: { amount: 410000, currency: 'TZS' }, images: [] },
  { id: 'gateway', name: 'GIGABIT VPN GATEWAY', sku: 'ER605', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'GATEWAY', price: { amount: 280000, currency: 'TZS' }, images: [] },
];

let includeRuijiePhoto = false;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://fixture');
  const tokens = (url.searchParams.get('search') ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const reply = (body) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (url.pathname === '/products') {
    return reply({ items: products.filter(item => tokens.every(token =>
      `${item.name} ${item.sku} ${item.brand ?? ''} ${item.category ?? ''}`.toLowerCase().includes(token))) });
  }
  const availability = /^\/products\/([\w-]+)\/availability$/.exec(url.pathname);
  if (availability) {
    const item = products.find(entry => entry.id === availability[1]);
    return reply({ available_to_sell: item?.type === 'Service' ? 0 : 5 });
  }
  const product = products.find(item => url.pathname === `/products/${item.id}`);
  if (product?.id === 'ruijie-ax' && includeRuijiePhoto) {
    return reply({ ...product, images: [{ url: 'https://assets.example.test/ruijie-ax1800.jpg' }] });
  }
  if (product) return reply(product);
  res.writeHead(404).end('{}');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
process.env.POS_BASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.CSOLUTION_POS_DB_URL;

const { coverageMeters, customerTurn, resolveDecision, respond, serviceQuestion } = await import('../dist/assistant.js');
const client = { query: async () => ({ rows: [] }) };

after(() => server.close());

const conversation = (memory) => ({
  id: '1', account_id: 'a', customer_jid: 'x@s.whatsapp.net', customer_phone: null, customer_name: null,
  mode: 'bot', stage: 'inquiry', unread_count: 0, last_body: null, last_at: null, memory,
});

test('a coverage distance next to a device is not a cable order', () => {
  assert.equal(serviceQuestion('Nahitaji access point ya mita 300'), false);
  assert.equal(coverageMeters('Nahitaji access point ya mita 300'), 300);
  // A real cable question keeps its current meaning.
  assert.equal(serviceQuestion('bei ya waya mita 300'), true);
  assert.equal(coverageMeters('bei ya waya mita 300'), undefined);
});

test('an outdoor reply answers the site question and a new AP list excludes cables', async () => {
  const list = await respond(client, conversation({}), 'Access point', []);
  assert.equal(list.memory.productOptions.some(item => item.id === 'loose-cable'), false);
  const outdoor = await respond(client, conversation({ ...list.memory, language: 'en' }), 'Outdoor',
    [{ direction: 'outbound', body: 'Is the site indoors or outdoors, and how many metres should Wi-Fi reach?' }]);
  assert.match(outdoor.body, /Got it, outdoors/);
  assert.equal(outdoor.memory.requirements.environment, 'outdoor');
  assert.doesNotMatch(outdoor.body, /CAT 6|TZS/);
});

test('a customer can choose two displayed options and receive both catalog photos if requested', async () => {
  const memory = { language: 'en', optionPhotosRequested: true,
    productOptions: [{ id: 'ap6', name: 'TP LINK EAP 650' }, { id: 'ap5', name: 'TP LINK EAP 610' }],
    lastOptionIds: ['ap5', 'ap6'], product: { id: 'loose-cable', name: 'CAT 6 OUTDOOR' } };
  const choice = await respond(client, conversation(memory), 'Both 1 and 2', []);
  assert.match(choice.body, /EAP 610 — TZS 250,000.*\n.*EAP 650 — TZS 450,000/);
  assert.deepEqual(choice.additionalImages.map(item => item.imageUrl), [
    'https://assets.example.test/eap610.jpg', 'https://assets.example.test/eap650.jpg',
  ]);
  const alternate = await respond(client, conversation({ ...memory, optionPhotosRequested: false }), 'Namba 2 na 1', []);
  assert.match(alternate.body, /EAP 650.*\n.*EAP 610/);
  assert.deepEqual(alternate.additionalImages, []);
  const invalid = await respond(client, conversation(memory), 'Options 1 and 9', []);
  assert.match(invalid.body, /1 to 2/);
  assert.equal(invalid.additionalImages, undefined);
});

test('a bare brand after asking for AP photos shows the models within that category', async () => {
  const first = await respond(client, conversation({ language: 'en' }), 'Send the picture of access point', []);
  const filtered = await respond(client, conversation(first.memory), 'TP Link', []);
  assert.match(filtered.body, /EAP 110/);
  assert.match(filtered.body, /EAP 650/);
  assert.doesNotMatch(filtered.body, /COMFLAST|CAT 6/);
  assert.equal(filtered.memory.optionPhotosRequested, true);
});

test('a brand-only price question offers that brand’s models and leaves the choice open', async () => {
  const earlier = { id: 'router', name: 'Cudy WR 3000', price: { amount: 150000, currency: 'TZS' } };
  const quote = await respond(client, conversation({ product: earlier, optionPhotosRequested: true }), 'Ruijie bei gani', []);
  assert.match(quote.body, /RG RAP 52 OD.*210,000.*\n.*RUIJIE AX1800.*600,000/);
  assert.match(quote.body, /Ni modeli ipi/);
  assert.doesNotMatch(quote.body, /Cudy|mita ngapi/);
  assert.deepEqual(quote.memory.lastOptionIds, ['ap2', 'ruijie-ax']);
  assert.equal(quote.memory.optionPhotosRequested, false);
  const selected = await respond(client, conversation(quote.memory), 'Namba 1', []);
  assert.match(selected.body, /RG RAP 52 OD — TZS 210,000/);
  assert.doesNotMatch(selected.body, /AX1800/);
});

test('a customer correction can recover the exact product and question from recent messages', async () => {
  const earlier = [{ direction: 'inbound', body: 'Access points EAP 650 bei gani' }];
  const hardware = await customerTurn(client, conversation({}), 'Hujanielewa', [
    ...earlier,
    { direction: 'inbound', body: 'Io ni bei pamoja na mfumo sasa mim tayari mliniunganisha kwenye mfumo je natakiwa kulipia bei gani kwa kifaa pekee' },
  ]);
  assert.match(hardware.body, /Kwa kifaa pekee.*EAP 650.*450,000/);
  const range = await customerTurn(client, conversation({ product: { id: 'ap3', name: 'TP LINK EAP 110' } }), 'Swahiba mbona huelewi 🤣', [
    ...earlier,
    { direction: 'inbound', body: 'Eap 650 inaenda umbali gani' },
    { direction: 'inbound', body: 'Duh' },
    { direction: 'inbound', body: 'Hunielewi🤣🤣' },
  ]);
  assert.match(range.body, /EAP 650.*(?:mita|umbali)/);
  assert.doesNotMatch(range.body, /EAP 110|Ni sehemu gani/);
});

test('a misspelled access point price request stays in its brand and device category', async () => {
  const history = [{ direction: 'inbound', body: 'Ruijie kuweka huu mfumo ni kiasi gani' }];
  const priced = await customerTurn(client, conversation({}), 'na iyo access pint bei gan', history);
  assert.match(priced.body, /RG RAP 52 OD.*210,000.*\n.*RUIJIE AX1800.*600,000/);
  assert.doesNotMatch(priced.body, /CAT 6|COMFAST|TP LINK/);
  assert.equal(priced.memory.optionQuery, 'access point');
  const scope = await customerTurn(client, conversation(priced.memory), 'Eneo la nje zaid ya mita 300', []);
  assert.match(scope.body, /zaidi ya mita 300.*point-to-point.*eneo lote/);
  assert.equal(scope.memory.requirements.environment, 'outdoor');
  assert.equal(scope.memory.requirements.coverageMeters, 300);
  const unbranded = await customerTurn(client, conversation({}), 'How much for an access pint?', []);
  assert.doesNotMatch(unbranded.body, /CAT 6|INSTALLATION/);
});

test('a request for the shop’s branded models, prices and photos returns the list and available images', async (t) => {
  includeRuijiePhoto = true;
  t.after(() => { includeRuijiePhoto = false; });
  const turn = await respond(client, conversation({}), 'Nipe aina za ruijie ulizo na zo na beo zake na picha zake', []);
  assert.match(turn.body, /RG RAP 52 OD.*210,000.*\n.*RUIJIE AX1800.*600,000/);
  assert.match(turn.body, /Picha za baadhi ya modeli hazipatikani/);
  assert.deepEqual(turn.additionalImages, [{ body: 'RUIJIE AX1800', imageUrl: 'https://assets.example.test/ruijie-ax1800.jpg' }]);
});

test('a counteroffer keeps the quoted model and only offers verified catalog alternatives', async () => {
  const product = { id: 'ruijie-ax', name: 'RUIJIE AX1800' };
  const first = await customerTurn(client, conversation({ product }), 'Naomba unipunguzie mm nina 300000', []);
  assert.match(first.body, /300,000 kwa \*RUIJIE AX1800\*.*600,000.*Punguzo linahitaji.*RG RAP 52 OD.*210,000/);
  assert.equal(first.notify, true);
  assert.match(first.memory.documentSummary, /RUIJIE AX1800.*\n.*600,000.*\n.*300,000/);
  assert.equal(first.memory.product.id, product.id);
  const repeat = await customerTurn(client, conversation(first.memory), 'Mm nauliza unipunguzie nina 300k', []);
  assert.equal(repeat.notify, undefined);
  assert.equal(repeat.memory.priceNegotiation.amount, 300000);
  const quoted = { direction: 'outbound', body: 'RUIJIE AX1800 — TZS 599,000\nIpo stock kwa sasa.' };
  const recovered = await customerTurn(client, conversation({}), 'Mm nauliza unipunguzie nina 300k', [
    { direction: 'inbound', body: 'Ok namaanisha AX 1800' }, quoted,
    { direction: 'inbound', body: 'Naomba unipunguzie mm nina 300000' },
    { direction: 'outbound', body: 'Ukiweza, tuma picha ya kifaa.' },
  ]);
  assert.match(recovered.body, /300,000 kwa \*RUIJIE AX1800\*.*600,000/);
  assert.doesNotMatch(recovered.body, /599,000|Ni modeli ipi/);
  const repeated = await customerTurn(client, conversation(recovered.memory), 'Naomba unipunguzie, nina 300k', [quoted]);
  assert.equal(repeated.notify, undefined);
  for (const history of [
    [{ direction: 'outbound', body: quoted.body + '\nTP LINK EAP 650 — TZS 450,000' }],
    [quoted, { direction: 'inbound', body: 'Nina tatizo la portal' }, { direction: 'outbound', body: 'Unaona ujumbe gani?' }],
  ]) {
    const ambiguous = await customerTurn(client, conversation({}), 'Naomba unipunguzie nina 300k', history);
    assert.match(ambiguous.body, /Ni modeli ipi/);
    assert.doesNotMatch(ambiguous.body, /RUIJIE/);
  }
  const updated = await customerTurn(client, conversation(repeat.memory), 'Naweza kutoa 350k', []);
  assert.equal(updated.notify, true);
  assert.equal(updated.memory.priceNegotiation.amount, 350000);
  const bye = await customerTurn(client, conversation(repeat.memory), 'Basi kama ampunguzi mm naondoka baki na bifhaa zenu', []);
  assert.match(bye.body, /Asante kwa muda wako/);
  assert.doesNotMatch(bye.body, /600,000|Sijaipata/);
  assert.equal(bye.memory.priceNegotiation, undefined);
});

test('plural photos after a numbered list use the listed models rather than the previous product', async () => {
  const memory = { product: { id: 'ap1', name: 'COMFLAST CF-WA 933' },
    lastOptionIds: ['ap5', 'ap6'],
    productOptions: [{ id: 'ap5', name: 'TP LINK EAP 610' }, { id: 'ap6', name: 'TP LINK EAP 650' }] };
  const history = [{ direction: 'outbound', body: '1. TP LINK EAP 610\n2. TP LINK EAP 650' }];
  const selected = await respond(client, conversation(memory), 'Naomba picha zake', history);
  assert.match(selected.body, /EAP 610.*\n.*EAP 650/);
  assert.doesNotMatch(selected.body, /COMFLAST/);
  assert.equal(selected.additionalImages.length, 2);
});

test('an alternate AP photo uses the existing choices and never changes the device on the quote', async () => {
  const current = await customerTurn(client, conversation({}), 'Bei ya EAP 650 ni ngapi?', []);
  const alternatives = await customerTurn(client, conversation(current.memory), 'Na aina nyingine je', []);
  assert.match(alternatives.body, /model zingine/);
  assert.equal(alternatives.imageUrl, undefined);
  const history = [{ direction: 'outbound', body: alternatives.body }];
  const picture = await customerTurn(client, conversation(alternatives.memory), 'Picha nyingine ya AP', history);
  assert.match(picture.body, /picha ya chaguo jingine.*EAP 610/);
  assert.equal(picture.imageUrl, 'https://assets.example.test/eap610.jpg');
  assert.equal(picture.memory.product.id, 'ap6');
  assert.deepEqual(picture.memory.lastOptionIds, alternatives.memory.lastOptionIds);
  assert.deepEqual(picture.memory.installationQuote, current.memory.installationQuote);
  const another = await customerTurn(client, conversation(picture.memory), 'Picha nyingine ya AP', []);
  assert.match(another.body, /Sijapata picha nyingine/);
  assert.equal(another.imageUrl, undefined);
  const english = await customerTurn(client, conversation({ ...current.memory, language: 'en' }), 'Photo of another access point', []);
  assert.match(english.body, /photo of another option.*EAP 610/);
  assert.equal(english.imageUrl, picture.imageUrl);
  const original = await customerTurn(client, conversation(picture.memory), 'Naomba picha ya EAP 650', []);
  assert.equal(original.imageUrl, 'https://assets.example.test/eap650.jpg');
});

test('a short brand reference keeps the access-point category and subsequent distance filter', async () => {
  const initial = await respond(client, conversation({}), 'Access point', []);
  const branded = await respond(client, conversation(initial.memory), 'Za to Link', []);
  assert.match(branded.body, /EAP 110.*\n.*EAP 225/);
  assert.doesNotMatch(branded.body, /COMFLAST|RUIJIE|CAT 6/);
  assert.equal(branded.memory.optionQuery, 'access point');
  const outdoor = await respond(client, conversation(branded.memory), 'Nje', [{ direction: 'outbound', body: '1. TP LINK EAP 610\n2. TP LINK EAP 650' }]);
  assert.equal(outdoor.memory.requirements.environment, 'outdoor');
  const distance = await respond(client, conversation(branded.memory), 'Tp link Mita 100', []);
  assert.match(distance.body, /Kwa mita 100.*\n.*EAP/s);
  assert.doesNotMatch(distance.body, /COMFLAST|COMFAST|RG RAP|CAT 6/);
  assert.ok(distance.memory.productOptions.every(item => /TP LINK|TPLINK/.test(item.name)));
});

test('an equipment-only price clarifies what the amount includes', async () => {
  const initial = await respond(client, conversation({}), 'Access points EAP 650 bei gani', []);
  const exact = 'Io ni bei pamoja na mfumo sasa mim tayari mliniunganisha kwenye mfumo je natakiwa kulipia bei gani kwa kifaa pekee';
  const corrected = await respond(client, conversation(initial.memory), exact, []);
  assert.match(corrected.body, /^TP LINK EAP 650 — TZS 450,000 kwa kifaa pekee\./);
  assert.doesNotMatch(corrected.body, /controller|subscription|installation/i);
  const correction = await customerTurn(client, conversation(initial.memory), 'Hujanielewa', [
    {direction:'inbound',body:exact},
    {direction:'outbound',body:'Mfumo uliopo na modeli vitasaidia kuchagua mpangilio unaofaa.'},
  ]);
  assert.match(correction.body,/Kwa kifaa pekee.*EAP 650.*450,000/);
  assert.doesNotMatch(correction.body,/umbali|controller|subscription/i);
  assert.equal(correction.stage,undefined);
  const distinct = await customerTurn(client, conversation(initial.memory), 'Hunielewi🤣🤣', [
    {direction:'inbound',body:'EAP 610 ni bei gani kwa kifaa pekee?'},
  ]);
  assert.doesNotMatch(distinct.body,/450,000/);
  const english = await respond(client, conversation({}), 'What is the price of EAP 610 on its own, device only?', []);
  assert.match(english.body, /^TP LINK EAP 610 — TZS 250,000 for the device alone/);
});

test('a setup inquiry searches hardware categories and explains roles', async () => {
  const first = await respond(client, conversation({}), 'Nitumie vifaa vya kutengeneza wifi system na bei zake na specifications zake zote', []);
  assert.match(first.body, /router.*access point/);
  assert.match(first.body, /COMFLAST CF-WA 933 — TZS 120,000\n\s+900Mbps/);
  assert.doesNotMatch(first.body, /Sijaipata bidhaa|CAT 6 CABLE|AP INSTALLATION/);
  const follow = await respond(client, conversation(first.memory), 'Vifaa vya wifi billing system', []);
  assert.match(follow.body, /Mifano ya vifaa na bei za sasa kutoka POS/);
  assert.equal(follow.memory.product,undefined);
});

test('access point plus a distance lists AP models with prices, never cable', async () => {
  const outcome = await respond(client, conversation({}), 'Nahitaji access point ya mita 300', []);
  assert.doesNotMatch(outcome.body, /Waya|CAT 6/);
  assert.doesNotMatch(outcome.body, /TZS 450,000\b.*mita 300/);
  // The list carries a price per model so the customer can choose immediately.
  assert.match(outcome.body, /COMFLAST CF-WA 933 — TZS 120,000/);
  assert.match(outcome.body, /TP LINK EAP 110 — TZS 95,000 · hadi mita 100/);
  assert.match(outcome.body, /TP LINK EAP 610 — TZS 250,000 · hadi mita 200/);
  // 300 m is answered honestly: nothing here records that range, and the models
  // that stop short are grouped as needing a second AP rather than sold as enough.
  assert.match(outcome.body, /Kwa mita 300, hakuna modeli iliyorekodiwa kufikia umbali huo/);
  assert.match(outcome.body, /chini ya mita 300 peke yake/);
  assert.match(outcome.body, /umbali gani kutoka kwenye router/);
  // "300Mbps" must never be read as a coverage distance.
  assert.doesNotMatch(outcome.body, /CF-E5 — TZS 85,000 · hadi mita 300/);
  assert.ok(outcome.memory.productOptions?.length >= 5);
  assert.equal(outcome.memory.optionQuery, 'access point');
});

test('asking for other models widens the list instead of asking for a name', async () => {
  const first = await respond(client, conversation({}), 'Nahitaji access point', []);
  const second = await respond(client, conversation({
    productOptions: first.memory.productOptions, optionQuery: first.memory.optionQuery,
  }), 'Hauna model zingine?', []);
  assert.doesNotMatch(second.body, /Unaulizia bidhaa gani/);
  assert.match(second.body, /model zingine/);
  // Models that were not in the first list appear now.
  assert.match(second.body, /TP LINK EAP 650 — TZS 450,000|CAMBIUM XV2-21X — TZS 390,000|COMFAST CF-E5 — TZS 85,000/);
});

test('an already quoted EAP 650 is excluded throughout the WhatsApp alternative-device sequence', async () => {
  const quoted = await respond(client, conversation({}), 'Bei ya EAP 650 ni ngapi?', []);
  assert.equal(quoted.memory.product.id, 'ap6');
  const shown = new Set(['ap6']);
  let memory = quoted.memory;
  for (const text of ['Na aina nyingine je', 'Hanna device nyingine?', 'Hamna device nyingine?', 'Model nyingine?']) {
    const next = await respond(client, conversation(memory), text, []);
    assert.doesNotMatch(next.body, /EAP 650|AP INSTALLATION|CAT 6/);
    for (const id of next.memory.lastOptionIds ?? []) {
      if (next.body.includes('Hizi ndizo')) {
        assert.ok(!shown.has(id), id);
        shown.add(id);
      }
    }
    memory = next.memory;
  }
  assert.ok(shown.size > 1);
});

test('catalog alternatives use the quoted device type and re-rank earlier results when the customer adds a filter', async () => {
  const turn = (text, memory = { language: 'sw' }) => customerTurn(client, conversation(memory), text, []);
  const router = await turn('Bei ya mikrotik');
  assert.equal(router.memory.product.id, 'hap');
  const routerOptions = await turn('Hamna device nyingine?', router.memory);
  assert.match(routerOptions.body, /Cudy WR 3000/);
  assert.match(routerOptions.body, /GIGABIT VPN GATEWAY.*\n\nKama unahitaji Wi-Fi/);
  assert.doesNotMatch(routerOptions.body, /HAP AX2|EAP|CAT 6/);
  const brandedRouter = await turn('Model nyingine za TP-Link?', routerOptions.memory);
  assert.match(brandedRouter.body, /GIGABIT VPN GATEWAY/);
  assert.doesNotMatch(brandedRouter.body, /Cudy|EAP/);
  const cheaperRouter = await turn('Nataka ya bei nafuu kuliko hiyo', routerOptions.memory);
  assert.match(cheaperRouter.body, /bei chini ya TZS 410,000.*\n1\. Cudy WR 3000/);
  assert.equal(cheaperRouter.memory.product.id, 'hap');
  const unavailable = await turn('Nataka router ya bei nafuu ya MikroTik', cheaperRouter.memory);
  assert.match(unavailable.body, /sijapata modeli yenye bei chini ya TZS 410,000/);
  assert.doesNotMatch(unavailable.body, /Cudy/);

  const ap = await turn('Bei ya EAP 650');
  const broad = await turn('Hamna device nyingine?', ap.memory);
  const brand = await turn('Model nyingine za TP-Link?', broad.memory);
  assert.match(brand.body, /TPLINK EAP 615 WALL|TP LINK EAP 110/);
  assert.doesNotMatch(brand.body, /Cudy|COMFLAST|CAT 6|EAP 650/);
  const cheap = await turn('Nataka ya bei nafuu kuliko hiyo', brand.memory);
  assert.match(cheap.body, /bei chini ya TZS 450,000.*\n1\. COMFAST CF-E5 — TZS 85,000\n2\. TP LINK EAP 110 — TZS 95,000/);
  assert.doesNotMatch(cheap.body, /EAP 650|CAT 6/);
  assert.equal(cheap.memory.product.id, 'ap6');
  assert.equal(new Set(cheap.memory.productOptions.map(item => item.id)).size, cheap.memory.productOptions.length);
  const selected = await turn('Bei ya ile ya pili', cheap.memory);
  assert.match(selected.body, /EAP 110 — TZS 95,000/);
});

test('a capability question resolves the referenced list item without changing the quoted device', async () => {
  const specs = [
    { model_key: 'ER605', model: 'ER605', verified: true, wifi: 'Wired only' },
    { model_key: 'EAP110', model: 'EAP110-Outdoor', verified: true, wifi: '802.11n', deployment: 'outdoor', coverage_m: 100 },
  ];
  const specClient = { query: async (sql, args) => ({
    rows: sql.includes('FROM device_specs') ? specs.filter(spec => args[0].includes(spec.model_key)) : [],
  }) };
  const memory = { language: 'sw', product: { id: 'ap6', name: 'TP LINK EAP 650' },
    productOptions: [{ id: 'gateway', name: 'GIGABIT VPN GATEWAY' }, { id: 'ap3', name: 'TP LINK EAP 110' }],
    lastOptionIds: ['gateway', 'ap3'] };
  const history = [{ direction: 'outbound', body: '1. GIGABIT VPN GATEWAY\n2. TP LINK EAP 110' }];
  const ask = (text, state = memory) => customerTurn(specClient, conversation(state), text, history);
  for (const text of ['Ile ya kwanza ina Wi-Fi ndani?', 'Hiyo gateway ina Wi-Fi?', 'ER605 ina Wi-Fi?']) {
    const reply = await ask(text);
    assert.match(reply.body, /ER605.*Haina Wi-Fi.*access point/);
    assert.doesNotMatch(reply.body, /TZS|EAP 650/);
    assert.equal(reply.memory.product.id, 'ap6');
  }
  const reach = await ask('Ile ya pili inafika mita ngapi?');
  assert.match(reach.body, /EAP 110.*mita 100/);
  assert.equal(reach.memory.discussedProduct.id, 'ap3');
  const outdoor = await ask('Na inafaa nje?', reach.memory);
  assert.match(outdoor.body, /EAP 110.*kutumika nje/);
  assert.equal(outdoor.memory.product.id, 'ap6');
  const contextualPrice = await ask('Na bei yake?', outdoor.memory);
  assert.match(contextualPrice.body, /EAP 110 — TZS 95,000/);
  assert.equal(contextualPrice.memory.product.id, 'ap6');
  const englishPrice = await ask("And what's its price?", { ...contextualPrice.memory, language: 'en' });
  assert.match(englishPrice.body, /EAP 110 — TZS 95,000.*stock/s);
  assert.match((await ask('Ni bei gani?', outdoor.memory)).body, /EAP 110 — TZS 95,000/);
  const freshPrice = await ask('Bei ya EAP 650', contextualPrice.memory);
  assert.match(freshPrice.body, /EAP 650 — TZS 450,000/);
  assert.equal(freshPrice.memory.discussedProduct, undefined);
  const english = await ask('How far does option 2 reach?', { ...memory, language: 'en' });
  assert.match(english.body, /EAP 110.*100 metres/);
  const ambiguous = await ask('Hiyo ina Wi-Fi?');
  assert.match(ambiguous.body, /Unamaanisha modeli gani/);
  const ambiguousPrice = await ask('Na bei yake?');
  assert.match(ambiguousPrice.body, /bei ya chaguo lipi/);
  const missing = await ask('Ile ya nne ina Wi-Fi?');
  assert.match(missing.body, /namba sahihi kutoka kwenye orodha/);
  const price = await ask('Bei ya ile ya pili');
  assert.match(price.body, /EAP 110 — TZS 95,000/);
});

test('a beginner asking how much equipment costs gets examples from POS and can request more', async () => {
  const starting = await respond(client, conversation({}), 'Nataka nianze Biashara ya kuuza WiFi', []);
  const price = await respond(client, conversation(starting.memory), 'Device bei gani', []);
  assert.match(price.body, /mifano ya bei za access point dukani/);
  assert.match(price.body, /COMFLAST CF-WA 933 — TZS 120,000/);
  assert.equal(price.memory.product, undefined);
  const more = await respond(client, conversation(price.memory), 'Hanna device nyingine?', []);
  assert.match(more.body, /model zingine/);
  assert.doesNotMatch(more.body, /COMFLAST CF-WA 933/);
});

test('generic inventory questions return live examples without requiring the business intake', async () => {
  const starting = await customerTurn(client, conversation({}), 'Nahitaji kuanza biashara ya Mfumo wa vocha', []);
  assert.equal(starting.memory.survey.waitingFor, 'site');
  for (const [text, memory] of [
    ['Mna device zipi?', starting.memory],
    ['Vifaa gani mnauza?', { language: 'sw' }],
    ['Naomba orodha ya vifaa vya mtandao', { language: 'sw' }],
    ['What networking equipment do you stock?', { language: 'en' }],
  ]) {
    const browse = await customerTurn(client, conversation(memory), text, []);
    assert.match(browse.body, /Cudy WR 3000.*150,000/);
    assert.match(browse.body, /COMFLAST CF-WA 933.*120,000/);
    assert.doesNotMatch(browse.body, /lebo|SKU|CAT 6|INSTALLATION/);
    assert.equal(browse.imageUrl, undefined);
    assert.equal(browse.memory.product, undefined);
    assert.equal(browse.memory.lastOptionIds[0], 'router');
  }
  const old = { id: 'ap6', name: 'TP LINK EAP 650' };
  const browse = await customerTurn(client, conversation({ product: old, lastQuote: 'Old EAP quote' }), 'Mna device zipi?', []);
  assert.deepEqual(browse.memory.product, old);
  assert.equal(browse.memory.lastQuote, 'Old EAP quote');
  const selected = await customerTurn(client, conversation(browse.memory), '1', [{ direction: 'outbound', body: browse.body }]);
  assert.equal(selected.memory.product.id, 'router');
  assert.match(selected.body, /Cudy WR 3000.*150,000/);
});

test('the number on the latest equipment list selects a product, then reads its current price', async () => {
  const initial = await respond(client, conversation({}), 'Bei ya EAP 650 ni ngapi?', []);
  const firstPage = await respond(client, conversation(initial.memory), 'Hamna device nyingine?', []);
  const secondPage = await respond(client, conversation(firstPage.memory), 'Model nyingine?', []);
  const latest = secondPage.memory.lastOptionIds[0];
  assert.notEqual(latest, firstPage.memory.lastOptionIds[0]);
  const item = products.find(product => product.id === latest);
  assert.ok(item);
  assert.ok(secondPage.body.includes('1. ' + item.name + ' — '));
  const before = item.price.amount;
  try {
    item.price.amount = 234567;
    const choice = await respond(client, conversation(secondPage.memory), 'Bei ya cha kwanza?', []);
    assert.equal(choice.memory.product.id, latest);
    assert.match(choice.body, /TZS 234,567/);
    assert.match(choice.body, /Ipo stock/);
    assert.equal(choice.memory.installationQuote.quantity, undefined);
  } finally {
    item.price.amount = before;
  }
  const wrong = await respond(client, conversation(secondPage.memory), 'namba 49', []);
  assert.match(wrong.body, /Orodha ya mwisho/);
  assert.equal(wrong.memory.product.id, 'ap6');
  const quantity = await respond(client, conversation(firstPage.memory), 'Nataka tatu', []);
  assert.equal(quantity.memory.product.id, 'ap6');
  assert.match(quantity.body, /Vitengo 3/);
});

test('a shopper can compare consecutive numbered options without asking for the list again', async () => {
  const list = await respond(client, conversation({}), 'Nahitaji access point', []);
  const first = await respond(client, conversation(list.memory), 'Bei ya cha kwanza?', []);
  const second = await respond(client, conversation(first.memory), 'Bei ya cha pili?', []);
  assert.equal(first.memory.product.id, list.memory.lastOptionIds[0]);
  assert.equal(second.memory.product.id, list.memory.lastOptionIds[1]);
});

test('a numbered choice completes the device field in a pending invoice request', async () => {
  const list = await respond(client, conversation({}), 'Nahitaji access point', []);
  const draft = await respond(client, conversation(list.memory), 'Naomba invoice', []);
  assert.equal(draft.memory.documentRequest.kind, 'invoice');
  const browse = await respond(client, conversation(draft.memory), 'Bei ya cha pili?', []);
  assert.match(browse.body, /RG RAP 52 OD — TZS 210,000/);
  assert.equal(browse.memory.documentRequest.product, undefined);
  const chosen = await respond(client, conversation(browse.memory), 'Nataka cha pili', []);
  assert.equal(chosen.memory.documentRequest.product.id, 'ap2');
  assert.match(chosen.body, /vitengo vingapi/);
  const request = await respond(client, conversation(chosen.memory), 'Nataka tatu mkuu', []);
  assert.equal(request.handoff, true);
  assert.equal(request.alertTitle, 'Ombi la invoice ya mauzo');
  assert.equal(request.memory.documentSummary, 'RG RAP 52 OD × 3');
});

test('switching a device on a proforma refreshes its preview while retaining the quantity and cable', async () => {
  const list = await respond(client, conversation({}), 'Nahitaji access point', []);
  const order = { currency: 'TZS', lines: [
    { productId: 'ap1', name: 'COMFLAST CF-WA 933', quantity: 2, unitPrice: 120000, role: 'device' },
    { productId: 'cat6', name: 'CAT 6 CABLE', quantity: 30, unitPrice: 1500, role: 'cable' },
  ] };
  const previous = {
    ...list.memory, product: { id: 'ap1', name: 'COMFLAST CF-WA 933' }, quoteFor: 'product',
    installationQuote: { productId: 'ap1', quantity: 2, cableMeters: 30, wantsCable: true, order },
    documentRequest: { kind: 'quote', order },
  };
  const browse = await respond(client, conversation(previous), 'Bei ya cha pili?', []);
  assert.equal(browse.memory.product.id, 'ap1');
  assert.deepEqual(browse.memory.documentRequest.order, order);
  const changed = await respond(client, conversation(browse.memory), 'Nataka cha pili', []);
  assert.equal(changed.memory.documentRequest.kind, 'quote');
  assert.equal(changed.memory.documentRequest.order.lines[0].productId, 'ap2');
  assert.equal(changed.memory.documentRequest.order.lines[0].quantity, 2);
  assert.equal(changed.memory.documentRequest.order.lines[1].quantity, 30);
  assert.match(changed.body, /TZS 465,000/);
  assert.equal(changed.document, undefined);
  const lowStock = await respond(client, conversation({
    ...previous, installationQuote: { ...previous.installationQuote, quantity: 7 },
  }), 'Nataka cha pili', []);
  assert.equal(lowStock.handoff, true);
  assert.equal(lowStock.memory.documentSummary, 'RG RAP 52 OD × 7');
  assert.equal(lowStock.memory.documentRequest, undefined);
});

test('picking a model from the list answers with its specs, not the whole category', async () => {
  const first = await respond(client, conversation({}), 'Nahitaji access point', []);
  const picked = first.memory.productOptions.find(item => item.name === 'RG RAP 52 OD');
  assert.ok(picked, 'RG RAP 52 OD must be one of the listed models');
  const outcome = await respond(client, conversation({
    productOptions: first.memory.productOptions, optionQuery: first.memory.optionQuery,
  }), 'RG RAP 52 OD', []);
  assert.match(outcome.body, /RG RAP 52 OD — TZS 210,000/);
  // The catalog description reaches the customer without HTML tags.
  assert.match(outcome.body, /Outdoor AP with detachable antenna, IP65/);
  assert.doesNotMatch(outcome.body, /<p>/);
  assert.equal(outcome.memory.product?.name, 'RG RAP 52 OD');
  assert.equal(resolveDecision('RG RAP 52 OD', {}).intent, 'product');
});

test('a bare model name does not flip a Kiswahili chat to English', async () => {
  const first = await respond(client, conversation({}), 'Nahitaji access point', []);
  assert.equal(first.memory.language, 'sw');
  const outcome = await respond(client, conversation({
    productOptions: first.memory.productOptions, optionQuery: first.memory.optionQuery, language: 'sw',
  }), 'TP LINK EAP 650', []);
  assert.match(outcome.body, /Ipo stock kwa sasa/);
  assert.doesNotMatch(outcome.body, /Currently in stock/);
});

test('a category request wins over a single model the model picked', async () => {
  // Gemini has been seen answering "access point" with one guessed model. The
  // customer asked for the category, so the list is what they must get.
  const outcome = await respond(client, conversation({}), 'Nahitaji access point kwa mita 300', []);
  assert.ok(outcome.memory.productOptions?.length > 1, 'the reply must be a list, not one product');
  assert.equal(outcome.memory.optionQuery, 'access point');
  assert.match(outcome.body, /TZS \d/);
});

test('a question about how far a device reaches is not an installation quote', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 610', []);
  assert.equal(first.memory.awaitingService, undefined);
  const outcome = await respond(client, conversation(first.memory), 'Nahitaji kujua ina uwezo wa Kwenda umbali gani', []);
  assert.doesNotMatch(outcome.body, /Installation/);
  assert.doesNotMatch(outcome.body, /TZS 35,000/);
  // Coverage comes from the catalog description, not from a guess.
  assert.match(outcome.body, /hadi mita 200/);
  assert.match(outcome.body, /enen?o la wazi/);
  assert.equal(outcome.memory.awaitingService, undefined);
});

test('an existing explicit installation offer can still be accepted', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 610', []);
  const outcome = await respond(client, conversation({ ...first.memory, awaitingService: true }), 'Ndio', []);
  assert.match(outcome.body, /utavinunua kwetu au tayari unavyo/);
  assert.doesNotMatch(outcome.body, /Type A|Type B/);
});

test('a device with no stated range gets an honest answer, never a guessed number', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 650', []);
  const outcome = await respond(client, conversation(first.memory), 'Ina uwezo wa kwenda umbali gani?', []);
  assert.doesNotMatch(outcome.body, /Installation|TZS 35,000|TZS 50,000/);
  assert.match(outcome.body, /hayataji umbali|sitatoa namba/);
});

test('a plain details request lists what the catalog holds, not a range lecture', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 650', []);
  const outcome = await respond(client, conversation(first.memory),
    'Niambie details zote za kifaa hiki', []);
  // Brand and category are recorded, so they must appear.
  assert.match(outcome.body, /Brand: TP LINK/);
  assert.match(outcome.body, /ACCESS POINT/);
  assert.match(outcome.body, /TZS 450,000/);
  // "details" is English but the sentence around it is not.
  assert.doesNotMatch(outcome.body, /Currently in stock|Bands:|Power:/);
  // Nothing was asked about distance, so no wall-and-trees explanation.
  assert.doesNotMatch(outcome.body, /ukuta|miti|sitatoa namba/);
});

test('a product with no description says so instead of inventing specs', async () => {
  products.push({ id: 'ap-empty', name: 'TP LINK EAP 770', sku: 'EAP770', type: 'Product', unit: 'pcs',
    brand: 'TP LINK', category: 'OUTDOOR ACCESS POINT', description: '',
    price: { amount: 500000, currency: 'TZS' }, images: [] });
  const outcome = await respond(client, conversation({}), 'TP LINK EAP 770 ina band gani na ports ngapi?', []);
  assert.doesNotMatch(outcome.body, /\b(2\.4|5\s?GHz|Wi-Fi 6|802\.11)\b/i);
  assert.match(outcome.body, /hayajaingizwa|kuthibitishie/i);
});

test('a coverage question still shows the price and stock of the device', async () => {
  const first = await respond(client, conversation({}), 'TP LINK EAP 610', []);
  const outcome = await respond(client, conversation(first.memory), 'Ina uwezo wa kwenda umbali gani?', []);
  assert.match(outcome.body, /TP LINK EAP 610 — TZS 250,000/);
  assert.match(outcome.body, /Ipo stock/);
  assert.match(outcome.body, /hadi mita 200/);
});

test('an Instagram price enquiry gets current price and stock, with a photo only when requested', async () => {
  const first = await respond(client, conversation({}),
    'Nimeona tangazo lenu instagram mnatakangaza eap 650 ndio bei gani manauza', []);
  assert.match(first.body, /EAP 650 — TZS 450,000/);
  assert.match(first.body, /Ipo stock/);
  assert.doesNotMatch(first.body, /installation|waya|Controller|LubFy|Category/i);
  assert.equal(first.imageUrl, undefined);
  const seen = await respond(client, conversation(first.memory), 'Nimeona picha ya EAP 650 kwenye tangazo, bei gani?', []);
  assert.equal(seen.imageUrl, undefined);
  for (const message of ['Picha ile kwenye Instagram niliona', 'Naomba bei ya kifaa nilichoona kwenye picha']) {
    const reply = await respond(client, conversation(first.memory), message, []);
    assert.equal(reply.imageUrl, undefined, message);
  }
  const requested = await respond(client, conversation(first.memory), 'Naomba picha yake', []);
  assert.match(requested.body, /EAP 650/);
  assert.equal(requested.imageUrl, 'https://assets.example.test/eap650.jpg');
  assert.doesNotMatch(requested.body, /TZS|installation/);
});

test('ambiguous AP upgrade keeps the category and quotes alternatives without claiming superiority', async () => {
  const quoted = await respond(client, conversation({}), 'Bei ya EAP 650 ni ngapi?', []);
  let memory = quoted.memory;
  for (const text of ['Kubwa zaidi ya hio hamna', 'Tplink kubwa shingapi']) {
    const next = await respond(client, conversation(memory), text, []);
    assert.match(next.body, /mbali zaidi.*watu wengi/);
    if (text.startsWith('Tplink')) {
      assert.match(next.body, /EAP.*TZS/);
      assert.doesNotMatch(next.body, /EAP 650|GATEWAY|CAT 6|Cudy/i);
    } else {
      assert.match(next.body, /EAP 650/);
      assert.doesNotMatch(next.body, /TZS/);
    }
    memory = next.memory;
  }
});

test('compatibility choice keeps the Cudy model or switches to Omada alternatives', async () => {
  const make = () => conversation({language:'sw',product:{id:'cudy-ap',name:'Cudy AP 3000'},
    installationQuote:{productId:'cudy-ap',system:'wotefy',compatibilityChoice:true}});
  const lub = await customerTurn(client,make(),'LubFy',[]);
  assert.match(lub.body,/AP3000.*firmware/i);
  const omada = await customerTurn(client,make(),'Omada',[]);
  assert.match(omada.body,/EAP.*TZS/);
  assert.doesNotMatch(omada.body,/Cudy/);
});

test('after a catalog photo a bare number still indexes the displayed AP list', async () => {
  let memory = {};
  const history = [];
  const turn = async text => {
    const r = await customerTurn(client, conversation(memory), text, history);
    history.push({direction:'inbound',body:text},{direction:'outbound',body:r.body});
    memory = r.memory;
    return r;
  };
  const list = await turn('Naomba orodha yote ya access point');
  const ids = [...list.memory.lastOptionIds];
  const index = ids.findIndex(id => products.find(p => p.id===id)?.images.length);
  assert.ok(index>=0);
  await turn(String(index+1));
  const photo = await turn('Naomba picha yake');
  assert.ok(photo.imageUrl);
  const quantity = await customerTurn(client,conversation(structuredClone(memory)),'Nataka nne',history);
  assert.equal(quantity.memory.product.id,ids[index]);
  assert.match(quantity.body,/Vitengo 4/);
  const target = index===3 ? 1 : 3;
  assert.ok(ids[target]);
  const other = await turn(String(target+1));
  assert.equal(other.memory.product.id,ids[target]);
  assert.equal(other.imageUrl,undefined);
  assert.deepEqual(other.memory.lastOptionIds,ids);
  const outside = await turn('Eneo la nje');
  assert.match(outside.body,/mita ngapi/);
  assert.equal(outside.memory.requirements.environment,'outdoor');
});

test('supply replies preserve pending platform compatibility without quoting unsupported fitting', async () => {
  let memory = {language:'sw', product:{id:'cudy-ap',name:'Cudy AP 3000'},
    installationQuote:{productId:'cudy-ap',system:'wotefy',compatibilityChoice:true}};
  for (const text of ['Na vinunua kwenu','Vifaa na nunua kwenu','Tayari ninavyo']) {
    const r = await customerTurn(client,conversation(memory),text,[]);
    assert.equal(r.memory.installationQuote?.supply,text.startsWith('Tayari')?'customer':'shop');
    assert.equal(r.memory.installationQuote?.compatibilityChoice,true);
    assert.match(r.body,/Omada.*LubFy/);
    assert.doesNotMatch(r.body,/TZS|POS/);
    memory = r.memory;
  }
  const lub = await customerTurn(client,conversation(memory),'LubFy',[]);
  assert.match(lub.body,/AP3000.*firmware/i);
});

test('a range-only follow-up after a photo avoids sending a full product card', async () => {
  const photo = await customerTurn(client,conversation({}),'Naomba picha ya EAP 610',[]);
  assert.ok(photo.imageUrl);
  const r = await customerTurn(client,conversation(photo.memory),'Inachukua umbali gani',[
    {direction:'inbound',body:'Naomba picha ya EAP 610'},{direction:'outbound',body:photo.body}]);
  assert.match(r.body,/mita/);
  assert.doesNotMatch(r.body,/Brand:|TZS|Category:/);
});

test('show Omada again means a fresh brand list, and a legacy role choice keeps that brand',async()=>{
  const body='Unitumie Vifaa vyenu vya OMADA nione kwa mara nyingine';
  const first=await respond(client,conversation({language:'sw'}),body,[]);
  const follow=await respond(client,conversation({language:'sw'}),'Kusambaza wifi.',[
    {direction:'inbound',body},{direction:'outbound',body:'Tunaweza kuangalia chaguo nyingine. Unatafuta kifaa cha kusambaza Wi-Fi au router ya kuunganisha intaneti?'},
  ]);
  for(const r of [first,follow]){
    assert.match(r.body,/EAP 110/);
    assert.match(r.body,/EAP 650/);
    assert.doesNotMatch(r.body,/COMFLAST|RUIJIE|CAT 6/);
    assert.ok(!r.imageUrl);
  }
});
