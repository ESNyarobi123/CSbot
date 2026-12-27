import assert from 'node:assert/strict';
import { test } from 'node:test';
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
const { errorFromScreenText, fleetSnapshotFromText, identifiedDeviceReply, isWifiSpeedClass, labelModel, photoReply, photoInquiry, portalPreviewControl, referencedPhotoIds, referencesImageContext, supportPhotoInquiry, supportScreenFromText, understoodReply, wifiSpeedClassOnLabel, withdrawalPendingScreen, withdrawalScreenDetails } = await import('../dist/product-photo.js');

test('image follow-ups select the latest group without crossing another topic or a receipt', () => {
  const image = (id, body = '[WhatsApp image]', seconds = 75) => ({ id, kind: 'image', body, occurred_at: new Date(seconds * 1000) });
  const album = { id: '3', kind: 'album', body: '[WhatsApp album]' };
  const topic = { id: '2', kind: 'text', body: 'Bei ya waya ni kiasi gani?' };
  assert.equal(referencesImageContext('Nabonyeza wapi hapo?'), true);
  assert.equal(referencesImageContext('Bei ya waya ni kiasi gani?'), false);
  assert.deepEqual(referencedPhotoIds([image('5'), image('4'), album, topic, image('1')]), ['5', '4']);
  assert.deepEqual(referencedPhotoIds([topic, image('1')]), []);
  assert.deepEqual(referencedPhotoIds([image('2', 'Risiti yangu'), image('1')]), []);
  assert.equal(referencesImageContext('Ninatumia iyo mkuu'), true);
  assert.equal(referencesImageContext('Huo ujumbe uko kwenye picha io'), true);
  assert.equal(referencesImageContext('Ujumbe wa picha ile'), true);
  assert.deepEqual(referencedPhotoIds([image('5'), image('4'), image('2', '[WhatsApp image]', 15)]), ['5', '4']);
});

test('OCR matches gateway settings from visible controls and a provider', () => {
  assert.equal(supportScreenFromText('Payments\nAdd Gateway\nSnippe').kind,'payment_settings');
  assert.equal(supportScreenFromText('Payment complete\nProvider M-Pesa\nTransaction reference'),undefined);
  assert.equal(supportScreenFromText('Network gateway\nConfigure router'),undefined);
  assert.equal(supportScreenFromText('WoteFy\nAccess point Offline\nPayment gateways\nSnippe').screenProblem,'device_offline');
});

test('a Pending screen requires withdrawal evidence before it is treated as a payout', () => {
  assert.equal(withdrawalPendingScreen('You receive\nPlatform fee\nTotal from wallet\nHISTORY\nPENDING'),true);
  assert.equal(withdrawalPendingScreen('Withdrawal history\nPending'),true);
  assert.equal(withdrawalPendingScreen('Historia ya kutoa fedha\nInasubiri'),true);
  assert.equal(withdrawalPendingScreen('You receive\nTotal from wallet\nHISTORY\nCompleted'),false);
  assert.equal(withdrawalPendingScreen('Device details\nPending\nRetry\nPortal\nForget'),false);
  assert.equal(withdrawalPendingScreen('Payment history\nGateway\nFee\nWallet\nPending'),false);
});

test('fleet OCR distinguishes a verified device count, a percentage and an unreadable count', () => {
  assert.deepEqual(fleetSnapshotFromText('Omada\n0/1 online\nAP 1 offline'), { online: 0, total: 1 });
  assert.deepEqual(fleetSnapshotFromText('Fleet snapshot\n3 / 4\n75% online · uptime'), { online: 3, total: 4 });
  assert.deepEqual(fleetSnapshotFromText('access point\n0% online - uptime'), { percent: 0 });
  assert.deepEqual(fleetSnapshotFromText('Devices & APs\n0% online - uptime\nNo devices\nAdd an AP by MAC and assign a site.'), { emptyList: true });
  assert.deepEqual(fleetSnapshotFromText('Devices & APs\n3/4 online\nNo devices match this filter'), { emptyList: true });
  assert.equal(fleetSnapshotFromText('Shop inventory\nNo devices'), undefined);
  assert.equal(fleetSnapshotFromText('Omada\n4/1 online'), undefined);
  assert.equal(fleetSnapshotFromText('Sales dashboard\n0% online - uptime'), undefined);
  assert.equal(referencesImageContext('Fleet shapshort'), true);
});

test('withdrawal OCR accepts an unambiguous history card and ignores fee and recipient fields', () => {
  const history = 'HISTORY\nTZS 150,000\nPlatform fee: TZS 2,000\nMobile transfer\n0000000000\n2026-12-01 19:30';
  assert.equal(withdrawalScreenDetails(history), 'Tarehe 2026-12-01 · Kiasi TZS 150,000');
  assert.equal(withdrawalScreenDetails(history + '\nTZS 30,000\n2026-11-30 10:00'), undefined);
  assert.equal(withdrawalScreenDetails(history.replace('2026-12-01', '2026-02-30')), undefined);
  assert.equal(withdrawalScreenDetails(history.replace('\nTZS 150,000', '')), undefined);
  assert.equal(withdrawalScreenDetails(history.replace('HISTORY', 'PAYMENT HISTORY')), undefined);
  const multiple = history.replace('2026-12-01', 'PENDING\n2026-12-01') +
    '\nTZS 30,000\nPlatform fee: TZS 1,000\nCOMPLETED\n2026-11-30 10:00';
  assert.equal(withdrawalScreenDetails(multiple, 'Pending'), 'Tarehe 2026-12-01 · Kiasi TZS 150,000');
  assert.equal(withdrawalScreenDetails(multiple, 'Completed'), 'Tarehe 2026-11-30 · Kiasi TZS 30,000');
  assert.equal(withdrawalScreenDetails(multiple), undefined);
  assert.equal(withdrawalScreenDetails(multiple.replace('COMPLETED', 'PENDING'), 'Pending'), undefined);
  assert.equal(withdrawalScreenDetails(multiple.replace('COMPLETED', ''), 'Pending'), undefined);
});

test('portal preview navigation requires a visible control on a portal management screen', () => {
  assert.equal(portalPreviewControl('Portal ya wageni\nKiungo\nVifurushi kwenye portal\nHakiki'), 'Hakiki');
  assert.equal(portalPreviewControl('Captive portal\nCopy link\nPreview'), 'Preview');
  assert.equal(portalPreviewControl('Enter voucher\nConnect\nGuest portal'), undefined);
  assert.equal(portalPreviewControl('Portal ya wageni\nKiungo\nHakiki hai'), undefined);
  assert.equal(portalPreviewControl('Payment gateways\nLink\nPreview'), undefined);
});

test('a photo can identify one printed model; two different models require clarification', () => {
  assert.equal(labelModel('Ruijie Reyee\nRG-RAP62-OD\nWi-Fi 6 AX3000'), 'RG-RAP62-OD');
  assert.equal(labelModel('SKU EAP650  EAP 650'), 'EAP 650');
  assert.equal(labelModel('AX3000 Wi-Fi 6   IP55'), undefined);
  assert.equal(labelModel('Model: Archer C6   AC1200'), 'ARCHER C6');
  assert.equal(labelModel('Model: hAP ax2'), 'HAP AX2');
  assert.equal(labelModel('Compare EAP 650 and EAP 610'), undefined);
});

test('a Wi-Fi speed class does not identify a model or trigger a POS quote', async () => {
  assert.equal(wifiSpeedClassOnLabel('TP-LINK WIRELESS DEVICE AC1200 NETWORK DEVICE LABEL'), 'AC1200');
  assert.equal(isWifiSpeedClass('Archer AX10'), false);
  assert.equal(isWifiSpeedClass('Wi-Fi 6E'), true);
  const out = await photoReply({ model: 'AC1200' }, { language: 'sw' }, sw => sw);
  assert.match(out.body, /AC1200.*daraja la Wi-Fi.*Model No\./);
  assert.equal(out.memory.deviceIdentification.purpose, 'catalog');
  assert.equal(out.memory.deviceIdentification.model, undefined);
  assert.equal(out.stage, undefined);
  const help = identifiedDeviceReply({ model: 'EAP 650' }, {}, sw => sw);
  assert.match(help.body, /EAP 650.*msaada wa kuunganisha/);
  assert.equal(help.memory.deviceIdentification.model, 'EAP 650');
  assert.equal(help.memory.product, undefined);
});

test('receipt captions and explicit model names skip image recognition', () => {
  for (const caption of ['Nimelipa hii', 'Bei ya EAP 650?']) {
    assert.equal(photoInquiry(caption, 'inquiry'), false);
  }
  assert.equal(photoInquiry('[WhatsApp image]', 'ready_to_pay'), false);
  assert.equal(photoInquiry('Na weza pata hii kwenu?', 'inquiry'), true);
});

test('an unreadable new photo asks for the label and drops an older product reference', async () => {
  const out = await photoReply({}, { product: { id: 'old', name: 'Old' }, lastQuote: 'old price', language: 'sw' }, sw => sw);
  assert.match(out.body, /modeli.*lebo/);
  assert.equal(out.memory.product, undefined);
  assert.equal(out.memory.lastQuote, undefined);
  assert.equal(out.memory.language, 'sw');
});

test('a Wi-Fi package screenshot is met with a package question, never a label request', () => {
  const out = understoodReply(
    { kind: 'pricing', summary: 'a Wi-Fi package page listing 1GB for TSh 500', brand: '', model: '', confidence: 0.9 },
    { product: { id: 'old', name: 'Old' }, lastQuote: 'old price', language: 'sw' }, sw => sw);
  assert.match(out.body, /package|bei/i);
  assert.doesNotMatch(out.body, /modeli.*lebo/i);
  assert.equal(out.memory.product, undefined);
  assert.equal(out.memory.lastQuote, undefined);
});

test('gateway minimums on a payment settings screen do not reset the quote or become package prices', () => {
  const product = {id:'old',name:'EAP 650'};
  const read = {kind:'pricing',summary:'a mobile app screen listing mobile-money payment gateways with minimum amounts and Add buttons',
    brand:'',model:'',confidence:0.95};
  const reply = understoodReply(read,{product,lastQuote:'earlier quote'},sw=>sw);
  assert.match(reply.body,/sehemu ya \*Payment gateways\*/);
  assert.doesNotMatch(reply.body,/ukurasa wa packages|a mobile app screen/);
  assert.equal(reply.memory.paymentSettingsPending,true);
  assert.equal(reply.memory.product,product);
  assert.equal(reply.memory.lastQuote,'earlier quote');
  const caption = understoodReply({...read,kind:'payment_settings'},{},sw=>sw,'Sehemu hii inahusika vipi?');
  assert.match(caption.body,/inayochakata malipo.*hali ya muamala/);
  assert.equal(caption.stage,undefined);
  const guidance = understoodReply({...read,kind:'payment_settings'},{},sw=>sw,
    'Shida ipo apo nataka kuelewa section iyo ap mim natakiwa kufanyje');
  assert.match(guidance.body,/inayochakata malipo.*Add Gateway/);
  assert.equal(photoInquiry('What is a payment gateway? [WhatsApp image]','inquiry'),true);
});

test('a login portal is recognised as a portal, not hardware', () => {
  const out = understoodReply(
    { kind: 'portal', summary: 'a Wi-Fi login page', brand: '', model: '', confidence: 0.9 },
    { language: 'en' }, sw => sw);
  assert.match(out.body, /login page/i);
  assert.doesNotMatch(out.body, /model/i);
});

test('a payment receipt is read as a payment, not asked for a device model', () => {
  const out = understoodReply(
    { kind: 'receipt', summary: 'a mobile money payment confirmation', brand: '', model: '', confidence: 0.9 },
    { language: 'sw' }, sw => sw);
  assert.match(out.body, /risiti|malipo/i);
  assert.equal(out.stage, 'payment_reported');
  assert.equal(out.handoff, true);
});

test('an error screen starts a support intake, not a device lookup', () => {
  const out = understoodReply(
    { kind: 'error', summary: 'a red error dialog', brand: '', model: '', confidence: 0.9 },
    { language: 'sw' }, sw => sw);
  assert.match(out.body, /ulikuwa unajaribu kufanya nini/i);
  assert.doesNotMatch(out.body, /modeli|lebo/i);
  assert.equal(out.memory.support?.waitingFor, 'problem');
});

test('OCR recognises a login error without copying the screenshot account details', () => {
  const read = errorFromScreenText('LubFy\nSign in\nasha@example.test\nInvalid credentials');
  assert.equal(read.screenSystem, 'lubfy');
  assert.equal(read.screenProblem, 'login_error');
  assert.equal(read.summary, '');
  const memory = { documentRequest: { kind: 'quote' }, product: { id: 'eap', name: 'EAP650' } };
  const out = understoodReply(read, memory, sw => sw, 'Hapa inagoma', '41');
  assert.match(out.body, /LubFy.*[\s\S]*kuingia kumekataliwa/);
  assert.doesNotMatch(out.body, /asha@example|modeli|lebo|tuma email/i);
  assert.equal(out.memory.support.waitingFor, 'check');
  assert.equal(out.memory.support.evidenceMediaId, '41');
  assert.equal(out.memory.documentRequest.kind, 'quote');
  assert.equal(out.memory.product.id, 'eap');
});

test('unlabelled screen issues ask for the platform while preserving the observation', () => {
  const read = errorFromScreenText('Portal error: failed to open');
  const out = understoodReply(read, {}, sw => sw);
  assert.match(out.body, /WoteFy au LubFy/);
  assert.match(out.memory.support.problem, /Portal ya Wi-Fi/);
  assert.equal(out.memory.support.waitingFor, 'system');
  assert.equal(errorFromScreenText('TP-LINK EAP650 Wi-Fi 6'), undefined);
  assert.equal(supportPhotoInquiry('Nimelipa, hii risiti', { support: { waitingFor: 'problem' } }), false);
  assert.equal(supportPhotoInquiry('Hapa inagoma', {}), true);
});

test('causal captions and device tabs use visible status without guessing the fault', async () => {
  const {asksImageMeaning,connectionStatusScreen} = await import('../dist/product-photo.js');
  for (const text of ['Hii inasababishwa nanin','Hili linasababishwa na nini?', 'What caused this?', 'Why is this happening?'])
    assert.ok(asksImageMeaning(text),text);
  assert.equal(asksImageMeaning('Bei hii inasababishwa na nini?'),false);
  const screen='All\nConnected (2)\nPending (1)\nBind STATUS SIGNAL RISK';
  const reply=connectionStatusScreen(screen,sw=>sw);
  assert.match(reply,/Connected \(2\).*Pending \(1\).*haionyeshi sababu/);
  assert.doesNotMatch(reply,/stika|Controller|malipo/);
  assert.match(connectionStatusScreen('Devices signal Pending ( 3 ) Connected (0)',(_,en)=>en),/Pending \(3\)/);
  for(const text of [screen+' payment',screen.replace('Pending (1)','Pending (0)'), 'Pending (1) Connected (2)'])
    assert.equal(connectionStatusScreen(text,sw=>sw),undefined);
});
