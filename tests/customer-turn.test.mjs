import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
process.env.DATABASE_URL ??= 'postgres://localhost/csbot';
delete process.env.DEEPSEEK_API_KEY;
delete process.env.POS_BASE_URL;
delete process.env.CSOLUTION_POS_DB_URL;
delete process.env.LUBFY_PLANS_URL;
const { customerTurn } = await import('../dist/assistant.js');
const { supportScreenFromText, understoodReply } = await import('../dist/product-photo.js');
const client = { query: async () => ({ rows: [] }) };
const chat = (memory = {}) => ({ id: 'playground', account_id: 'a', customer_jid: 'a', stage: 'inquiry', memory });
const say = (text, memory, history = []) => customerTurn(client, chat(memory), text, history);

test('referral guidance uses the agent platform named by the customer', async () => {
  const question = 'Naikuta wapi link ya referral';
  const initial = await say(question);
  assert.match(initial.body, /WoteFy au LubFy/);
  assert.equal(initial.memory.dashboardQuestion, 'referral_platform');
  const wotefy = await say('WoteFy mkuu', initial.memory);
  assert.match(wotefy.body, /dashboard ya agent ya WoteFy.*Referral.*Invite link/);
  const lubfy = await say(question, {}, [
    { direction: 'inbound', body: 'mtu@example.test, Lubfy' },
    { direction: 'outbound', body: 'So unahitaji approve' },
    { direction: 'inbound', body: 'aprove' }, { direction: 'outbound', body: 'Done' },
  ]);
  assert.match(lubfy.body, /dashboard ya agent ya LubFy.*Referral.*Signup link/);
  assert.doesNotMatch(lubfy.body, /mtu@example|https:\/\//);
  assert.equal(lubfy.handoff, undefined);
  assert.match((await say('Where do I find my LubFy referral code?', { language: 'en' })).body,
    /LubFy agent dashboard.*Referral.*Signup link/);
  assert.doesNotMatch((await say('Kiasi gani cha commission ya referral kwa agent wa LubFy?')).body, /nakili/);
});

test('the portal TV setup request is answered from the shared device flow even with a screenshot', async () => {
  const caption = 'Hii part ya "Weka TV au Kifaa cha Kutiririsha" inafanya vipi kazi? Manaa hii portal haitokei kwenye TV au computer.';
  const memory = { system:'lubfy', support:{ problem:'Ujumbe wa awali wa portal', system:'lubfy', waitingFor:'check' } };
  const initial = await customerTurn(client, chat(memory), caption, [], false, {count:1});
  assert.match(initial.body, /simu yako.*Weka TV au kifaa cha kutiririsha.*anwani ya MAC.*vocha/s);
  assert.deepEqual(initial.memory.support,memory.support);
  assert.equal(initial.memory.guestDeviceSetup,true);
  assert.equal(initial.handoff,undefined);
  const phone = await say('Portal haifunguki kwenye simu pia', initial.memory);
  assert.match(phone.body, /Sign in to network.*browser.*Weka TV/s);
  const hidden = await say('Haionekani', initial.memory);
  assert.match(hidden.body, /Sasisha.*anwani ya MAC/);
  const mac = await say('MAC naipata wapi?', hidden.memory);
  assert.match(mac.body, /Settings.*Network.*MAC address/);
  const paid = await say('Nimelipa ila TV bado offline', mac.memory);
  assert.match(paid.body, /portal imethibitisha malipo.*Wi-Fi kwenye TV/);
  assert.equal(paid.stage,undefined);
  const english = await say('How do I set up a TV or streaming device on WoteFy?', {preferredLanguage:'en'});
  assert.match(english.body, /phone.*Set up a TV or streaming device.*voucher/s);
  assert.equal(english.memory.system,'wotefy');
  const resumed = await say('LubFy', {}, [
    {direction:'inbound',body:'Nipe maelekesho jinsy ya kuunga TV'},
    {direction:'outbound',body:'Ni mfumo upi unaotumia?'},
  ]);
  assert.match(resumed.body, /Weka TV au kifaa cha kutiririsha/);
  assert.equal(resumed.memory.system,'lubfy');
  const unrelated = await say('EAP 650 bei gani?', initial.memory);
  assert.doesNotMatch(unrelated.body,/Weka TV au kifaa cha kutiririsha/);
  assert.equal(unrelated.memory.guestDeviceSetup,undefined);
});

test('a short request for the process resumes the TV setup across mixed-language turns', async () => {
  const oldSupport = {system:'lubfy',waitingFor:'check',problem:'tell me how much bandwidth is beeing used on my site 1'};
  const opening = await say('Hi Boke, I need help with LubFy.',{language:'en',support:oldSupport});
  assert.equal(opening.handoff,undefined);
  assert.deepEqual(opening.memory.support,oldSupport);
  const ask = 'Hey naomba process ya kuconnect TV';
  const initial = await say(ask,opening.memory);
  assert.match(initial.body,/Weka TV au kifaa cha kutiririsha|Set up a TV or streaming device/);
  assert.equal(initial.handoff,undefined);
  const continuation = await say('Give me the Process',initial.memory);
  assert.match(continuation.body,/Set up a TV or streaming device.*voucher/s);
  assert.equal(continuation.handoff,undefined);
  assert.deepEqual(continuation.memory.support,oldSupport);
  const recovered = await say('Give me the Process',{language:'en',support:oldSupport},[
    {direction:'inbound',body:ask},{direction:'outbound',body:'What happens when you try to use LubFy?'},
  ]);
  assert.match(recovered.body,/Set up a TV or streaming device/);
  assert.equal(recovered.handoff,undefined);
  const unrelated = await say('Give me the Process for creating vouchers',initial.memory);
  assert.doesNotMatch(unrelated.body,/Set up a TV or streaming device|Weka TV au kifaa cha kutiririsha/);
  const otherCheck = { ...oldSupport, checkInstruction:'Open the site analytics and choose the usage period.' };
  const next = await say('Give me the Process',{language:'en',support:otherCheck});
  assert.equal(next.body,otherCheck.checkInstruction);
  assert.equal(next.handoff,undefined);
});

test('an owner locating the model on the device goes straight to the label', async () => {
  const position = await say('Model inapatikana sehemu ipi kwenye kifaa changu? Nielekeze ili nikutumie kiongozi wangu');
  assert.match(position.body, /stika iliyo chini au nyuma.*Model No/);
  assert.doesNotMatch(position.body, /POS|stock|TZS/);
  assert.equal(position.memory.deviceIdentification.purpose, 'help');
  assert.match((await say('Where is the model label on my router?', { language: 'en' })).body,
    /sticker underneath or on the back/);
  assert.doesNotMatch((await say('Model ya router inapatikana wapi dukani?')).body, /stika iliyo chini/);
});

test('short definitions answer in the customer’s language without relying on the model', async () => {
  for (const question of ['WiFi billing system nini?', 'Mfumo wa vocha una maana gani?']) {
    assert.match((await say(question)).body, /Wi-Fi billing ni mfumo.*vocha/);
  }
  assert.match((await say('Biashara ya WiFi inamaana gani?')).body, /Biashara ya Wi-Fi ni kuwapa watu intaneti/);
  assert.match((await say('What is hotspot billing?', { language: 'en' })).body, /manages and sells access.*voucher/);
  assert.doesNotMatch((await say('Nataka kuanza biashara ya Wi-Fi', {})).body, /Biashara ya Wi-Fi ni kuwapa/);
});

test('a location answer is understood in the context of the preceding question', async () => {
  const history = [{ direction: 'outbound', body: 'Uko wapi boss' }];
  const memory = { language: 'sw', support: { system: 'lubfy', problem: 'Portal haifunguki' } };
  const answer = await say('Nipo Tabora', memory, history);
  assert.match(answer.body, /uko Tabora/);
  assert.deepEqual(answer.memory.support, memory.support);
  assert.match((await say('Niko Dar es Salaam mkuu', {}, history)).body, /uko Dar es Salaam\./);
  assert.match((await say('I’m based in Arusha', { language: 'en' }, [
    { direction: 'outbound', body: 'Where are you based?' },
  ])).body, /you’re in Arusha/);
  for (const text of ['Nipo kwenye dashboard', 'Nipo Tabora lakini nataka router', 'Nipo Tabora. Bei gani?']) {
    assert.doesNotMatch((await say(text, {}, history)).body, /Nimeelewa kuwa uko/);
  }
  assert.doesNotMatch((await say('Nipo Tabora', {}, [...history, { direction: 'inbound', body: 'router' }])).body,
    /Nimeelewa kuwa uko/);
});

test('live chat follow-ups answer the assistant name and bot meaning as distinct questions', async () => {
  const name = await say('Vp  kilefu chake CSbot  ni nini');
  assert.match(name.body, /CSolution Bot/);
  const meaning = await say('Na bot no nn', name.memory, [{ direction: 'outbound', body: name.body }]);
  assert.match(meaning.body, /Bot ni programu/);
});

test('a typed device Pending status goes directly to the controller support flow', async () => {
  const report = await say('Nashida na kifaa changu kinaandikia pending je nifanyahe');
  assert.match(report.body, /WoteFy.*LubFy/);
  const system = await say('Wote fy', report.memory);
  assert.match(system.body, /Pending.*Devices.*Omada Controller/);
});

test('a follow-up about a previous support screenshot keeps WoteFy and asks what the screen shows', async () => {
  const history = [
    { direction: 'inbound', body: 'Hi SSDomada support, I need help with:' },
    { direction: 'inbound', body: '[WhatsApp image]' },
  ];
  const reply = await say('Nifanye nn kumdhibiti huyu', {}, history);
  assert.match(reply.body, /picha ya awali.*jina la ukurasa na ulichoona/);
  assert.equal(reply.memory.support.system, 'wotefy');
  const observed = await say('Kifaa kinaandikia Pending', reply.memory, history);
  assert.match(observed.body, /Pending.*Devices.*Omada Controller/);
  const separate = await say('Bei ya Ruijie RAP 52 OD ni ngapi?', {}, history);
  assert.doesNotMatch(separate.body, /picha ya awali/);
});

test('monthly seller rankings clarify the group and platform and keep the original period', async () => {
  const first = await say('Tupe list la wauzaji bora wa November');
  assert.match(first.body, /resellers.*mawakala.*November/);
  const agents = await say('Mawakala', first.memory);
  assert.match(agents.body, /ripoti ya WoteFy au LubFy/);
  const wotefy = await say('WoteFy', agents.memory);
  assert.match(wotefy.body, /Super Admin.*Milestone → Custom.*November.*Agent economics/);
  assert.equal(wotefy.memory.salesRanking, undefined);
  const lubfy = await say('Top resellers of LubFy in November 2026', { language: 'en' });
  assert.match(lubfy.body, /Overview → Top resellers.*November 2026.*ask an admin/);
  const commissions = await say('May I see the top agents for LubFy?', { language: 'en' });
  assert.match(commissions.body, /Milestone → Custom.*Top agents by commission/);
  assert.doesNotMatch(commissions.body, /for May/);
});

test('voucher creation requests use the platform form and keep actual generation failures in support', async () => {
  const first = await say('Hi SSDomada support, I need help with:\n\nCreating vocher', { language: 'en' });
  assert.match(first.body, /WoteFy.*Vouchers → Generate vouchers.*batch name.*package.*quantity/);
  assert.equal(first.memory.support, undefined);
  assert.equal(first.memory.dashboardQuestion, 'voucher_creation_package');
  const unknown = await say('Nataka kutengeneza vocha');
  assert.match(unknown.body, /WoteFy au LubFy/);
  const lubfy = await say('LubFy mkuu', unknown.memory);
  assert.match(lubfy.body, /LubFy.*Vouchers → Add voucher.*Single.*Groups.*site/);
  const missing = await say('Sioni kifurushi', lubfy.memory);
  assert.match(missing.body, /Packages.*site.*Vouchers/);
  assert.equal(missing.handoff, undefined);
  const broken = await say('I cannot create vouchers on LubFy. It shows an error.', { language: 'en' });
  assert.match(broken.body, /voucher form.*package.*what error appears/);
  assert.equal(broken.memory.support.waitingFor, 'check');
  assert.doesNotMatch(broken.body, /number you entered|checkout/);
  const guest = await say('Can I buy a voucher for TZS 500?', { language: 'en' });
  assert.doesNotMatch(guest.body, /Generate vouchers|Add voucher/);
});

test('package speed explains the limit and diagnoses lower and higher measured Mbps separately', async () => {
  const memory = { language: 'sw', systemInUse: 'wotefy' };
  const settings = await say('Naulizia kwenye apps naweza kuset Mbps na zikasoma zile zile nilizoset', memory);
  assert.match(settings.body, /Speed & sort order.*Down Mbps.*Up Mbps/);
  assert.match(settings.body, /Mbps unazoweka ni kikomo.*Kasi ya mteja inaweza kuwa chini/);
  const real = await say('Na kwenye app naona wapi Mbps halisi?', settings.memory);
  assert.match(real.body, /traffic.*router.*Mbps/);
  assert.doesNotMatch(real.body, /mapato|Analytics/);
  const lower = await say('Nimeweka 10 Mbps ila wateja wanapata 3 Mbps', settings.memory);
  assert.match(lower.body, /10 Mbps.*3 Mbps.*pima kwanza intaneti kwa waya.*SSID ya wageni/);
  assert.equal(lower.handoff, undefined);
  const higher = await say('Nimeweka 5 Mbps lakini speed test inasoma 12 Mbps', settings.memory);
  assert.match(higher.body, /12 Mbps.*5 Mbps.*SSID ya wageni.*kifurushi sahihi/);
  assert.equal(higher.handoff, undefined);
  const mixed = await say('I set download to 10 Mbps, but the speed test shows 3 Mbps upload.',
    { language: 'en', systemInUse: 'lubfy' });
  assert.match(mixed.body, /different directions.*compare download.*upload/);
  const matches = await say('Nimeweka 5Mbps lakini napata 5 Mbps', settings.memory);
  assert.match(matches.body, /5 Mbps kinalingana.*download.*upload/);
});

test('registered site count points to the Sites page and remembers a requested platform', async () => {
  const ask = await say('How many sites do i have', { language: 'en' });
  assert.match(ask.body, /registered site count.*WoteFy or LubFy/);
  assert.equal(ask.memory.dashboardQuestion, 'site_inventory_platform');
  const wotefy = await say('WoteFy', ask.memory);
  assert.match(wotefy.body, /WoteFy.*\*Sites\*.*\*Total sites\*/);
  assert.doesNotMatch(wotefy.body, /Analytics|revenue/);
  assert.equal(wotefy.memory.dashboardQuestion, undefined);
  const lubfy = await say('Site zangu naziona wapi?', { language: 'sw', systemInUse: 'lubfy' });
  assert.match(lubfy.body, /LubFy.*Maeneo \(Sites\).*Idadi/);
  assert.equal(lubfy.handoff, undefined);
  assert.match((await say('Nina site ngapi?', { systemInUse: 'wotefy' })).body, /Total sites/);
  const performance = await say('Which of my sites is performing best?', { language: 'en', systemInUse: 'wotefy' });
  assert.match(performance.body, /Analytics.*revenue/);
  assert.doesNotMatch((await say('How many sites can I add to my current plan?', { language: 'en' })).body, /registered site count/);
});

test('paid but still disconnected starts a transaction check, even during an earlier portal case', async () => {
  const problem = 'Mteja kalipia lakini hajaunganishwa';
  const first = await say(problem);
  assert.match(first.body, /intaneti.*muamala.*kabla ya kulipa tena.*yanasubiri au yamekamilika/);
  assert.equal(first.memory.support.problem, problem);
  assert.equal(first.memory.support.waitingFor, 'check');
  const earlier = await say(problem, { support: { problem: 'Portal haifunguki', system: 'wotefy', waitingFor: 'check' } });
  assert.equal(earlier.memory.support.problem, problem);
  assert.equal(earlier.memory.support.system, 'wotefy');
  const status = await say('Yamekamilika', earlier.memory);
  assert.equal(status.handoff, true);
  assert.equal(status.memory.lastSupport.checkResult, 'Yamekamilika');
  const english = await say('My guest paid but could not get online', { language: 'en' });
  assert.match(english.body, /payment status.*pending payment or a completed one/);
  assert.equal(english.memory.support.waitingFor, 'check');
});

test('a short disconnection follow-up keeps the earlier paid-guest issue in context', async () => {
  const problem = 'Mteja kalipia lakini hajaunganishwa';
  const history = [
    { direction: 'inbound', body: problem },
    { direction: 'outbound', body: 'Ni hatua ipi inakwama?' },
  ];
  const recovered = await say('Hajaunganishwa', {}, history);
  assert.match(recovered.body, /bado hajaunganishwa baada ya kulipa.*muamala.*Pending.*Completed/);
  assert.equal(recovered.memory.support.problem, problem);
  assert.equal(recovered.handoff, undefined);
  const active = await say('My guest paid but could not get online on LubFy', { language: 'en' });
  const repeat = await say('They still can’t get online', active.memory);
  assert.match(repeat.body, /still can’t get online after paying.*transaction.*Pending/);
  assert.equal(repeat.memory.support.system, 'lubfy');
  const other = await say('Hajaunganishwa', { support: { problem: 'Kifaa kinaonyesha Pending', system: 'wotefy' } }, history);
  assert.doesNotMatch(other.body, /baada ya kulipa/);
});

test('a portal reported as slow to open stays on guest sign-in checks', async () => {
  const report = 'Portal inakuwa nzito kufunguka mnaweza ancalia hilo? Maranyingi unavo muunga mteja poral inakuwa haijafunguka lakini muda huo utasikia nitification za whatsap fb zinzingia kwenyesimu ya mteja';
  const initial = await say(report);
  assert.match(initial.body, /Ukurasa wa kuingia.*unachelewa.*WoteFy au LubFy/);
  const followUp = await say('Ni WoteFy', initial.memory);
  assert.match(followUp.body, /browser.*kwa mkono/);
  assert.equal(followUp.handoff, undefined);
});

test('usage carried over from yesterday distinguishes a package total from a daily report and keeps the screenshot', async () => {
  const report = 'Unaona mfano hii data ya usage imeendelea alipoishia jana izi gb 5 sio alizotumia leo';
  const image = { count: 1, images: [{ mediaId: '71', base64: '', mimetype: 'image/png' }] };
  const turn = await customerTurn(client, chat({ systemInUse: 'wotefy' }), report, [], false, image);
  assert.match(turn.body, /jumla ya jana.*Data used.*kadi.*Analytics/);
  assert.equal(turn.memory.support.evidenceMediaId, '71');
  assert.equal(turn.handoff, undefined);
  const packageTotal = await say('Ni kwenye kadi ya kifurushi',turn.memory);
  assert.match(packageTotal.body, /jumla ya kifurushi hicho.*Analytics → Peak hours/);
  assert.equal(packageTotal.handoff, undefined);
  const daily = await say('Ni kwenye Analytics, nimechagua leo',turn.memory);
  assert.equal(daily.supportAlert, 'handoff');
  assert.equal(daily.memory.lastSupport.evidenceMediaId, '71');
  assert.match(daily.memory.lastSupport.problem,/imeendelea alipoishia jana/);
  assert.match((await say('The data usage report still counts yesterday’s usage today.', { language: 'en' })).body,
    /package card.*filtered to today only/);
});

test('guest payment wording distinguishes checkout failure from a deduction without access', async () => {
  const unable = await say('My clients can not pay for the 250Tsh, why?', { language: 'en', systemInUse: 'wotefy' });
  assert.match(unable.body, /selects a package.*Does the payment prompt reach the phone/);
  assert.equal(unable.memory.support.waitingFor, 'check');
  assert.equal(unable.handoff, undefined);
  const noPrompt = await say('The payment prompt does not reach the phone and no money was deducted', unable.memory);
  assert.match(noPrompt.body, /payment prompt.*not reaching/);
  assert.equal(noPrompt.handoff, true);
  assert.equal(noPrompt.memory.dashboardQuestion, undefined);
  const paid = 'Wanaunga 500 au 1000 hela inaenda haifanya kazi';
  const taken = await say(paid, { language: 'sw', systemInUse: 'lubfy' });
  assert.match(taken.body, /intaneti.*muamala.*kabla ya kulipa tena.*yanasubiri au yamekamilika/);
  assert.equal(taken.memory.support.problem, paid);
  assert.equal(taken.memory.support.waitingFor, 'check');
  const follow = await say('Masaada wifi', taken.memory);
  assert.match(follow.body, /muamala.*yanasubiri au yamekamilika/);
  assert.equal(follow.handoff, undefined);
  const completed = await say('Yamekamilika', follow.memory);
  assert.equal(completed.handoff, true);
  assert.equal(completed.memory.lastSupport.checkResult, 'Yamekamilika');
});

test('an unreadable provider template cannot trigger a previously open support case', async () => {
  const memory = { support: { problem:'Portal haifunguki', waitingFor:'system' } };
  const reply = await say('[WhatsApp template]', memory);
  assert.equal(reply.body, '');
  assert.deepEqual(reply.memory.support, memory.support);
});

test('an unfinished support introduction asks for the issue without handing off an old case', async () => {
  const intro = 'Hi SSDomada support, I need help with:';
  const support = { problem: 'Portal haifunguki', system: 'wotefy', waitingFor: 'check' };
  const open = await say(intro, { support, recentTopic: 'Portal haifunguki' });
  assert.match(open.body, /issue we were checking.*what happened.*new issue/);
  assert.deepEqual(open.memory.support, support);
  assert.equal(open.memory.recentTopic, 'Portal haifunguki');
  assert.equal(open.handoff, undefined);
  assert.equal(open.memory.lastSupport, undefined);

  const fresh = await say(intro + ' habar');
  assert.match(fresh.body, /Tell me what’s happening/);
  assert.equal(fresh.memory.support.waitingFor, 'problem');
  assert.equal(fresh.memory.support.system, 'wotefy');
  assert.equal(fresh.memory.support.problem, undefined);
  const realIssue = await say(intro + '\nPortal haifunguki', { language: 'sw' });
  assert.match(realIssue.body, /portal.*browser/i);
  assert.equal(realIssue.memory.support.waitingFor, 'check');
});

test('a video without a caption preserves the case and never starts a product search', async () => {
  const memory = { language:'sw', support:{ problem:'Portal haifunguki', system:'wotefy', waitingFor:'check' } };
  const reply = await say('[WhatsApp video]', memory);
  assert.match(reply.body, /video.*picha ya skrini/);
  assert.deepEqual(reply.memory.support, memory.support);
  const fresh = await say('[WhatsApp video]', { language:'en' });
  assert.match(fresh.body, /received your video.*screenshot/);
  assert.equal(fresh.memory.product, undefined);
});

test('Wi-Fi join reports about the voucher screen route to portal support', async () => {
  const report = 'Yaan inakuja ivyo ukibonyeza Jina la wifi ili ikupeleke kwenye vocha sasa hiyo haikupeleki na inachukua mda mrefu';
  const first = await say(report);
  assert.match(first.body, /Ukurasa wa kuingia.*unachelewa.*WoteFy au LubFy/);
  assert.equal(first.memory.support.waitingFor, 'system');
  assert.equal(first.memory.support.problem, report);
  const named = await say('Wotefy', first.memory);
  assert.match(named.body, /WoteFy.*portal kiotomatiki.*browser/);
  assert.equal(named.memory.support.waitingFor, 'check');
  const check = await say('Simu nyingine zinafungua ukurasa, lakini kwenye baadhi inachukua nusu saa.', named.memory);
  assert.equal(check.handoff, true);
  assert.equal(check.memory.lastSupport.problem, report);
  assert.match(check.memory.lastSupport.checkResult, /nusu saa/);
  const known = await say('Nikijiunga na WiFi ukurasa wa vocha haufunguki', {systemInUse:'lubfy'});
  assert.match(known.body, /LubFy.*browser/);
  const english = await say('When guests join the Wi-Fi, the voucher page takes too long to appear.', {language:'en'});
  assert.match(english.body, /sign-in page is slow.*WoteFy or LubFy/);
  const neverOpens = await say('When guests join the network, the Wi-Fi sign-in page never pops up.',
    {language:'en',systemInUse:'lubfy'});
  assert.match(neverOpens.body, /LubFy.*browser/);
  const sales = await say('Nikitaka kuunganisha WiFi yangu, bei ya vocha ni gani?');
  assert.equal(sales.memory.support, undefined);
});

test('slow sign-in stays on the captive portal step through informal follow-ups', async () => {
  const memory = {language:'sw',systemInUse:'wotefy'};
  const slow = await say('Tatizola kuchelewa kufunguka portal ni nini naomba msaada',memory);
  assert.match(slow.body,/WoteFy.*portal kiotomatiki.*browser/);
  assert.doesNotMatch(slow.body,/Payment expired|PENDING/);
  const detail = await say('Yaani kwenye vocha kule hamna shida kabisa kama mfumo ukikubali lakini tatizo linakuja pale ambalo unataka kuunga mtu ukibonyeza Jina lako la site ili Ije sehemu ya vocha ndo inakuja vile nilivyokutumia',memory);
  assert.match(detail.body,/portal kiotomatiki/);
  const click = await say('Nabonyeza wapi hapo',detail.memory);
  assert.match(click.body,/Settings.*Wi[-‑]Fi.*bonyeze jina.*browser/);
  assert.equal(click.handoff,undefined);
  const lastSupport = {system:'wotefy',problem:'Portal ya Wi-Fi inaonyesha hitilafu',checkResult:'Inachukua nusu saa'};
  for (const text of ['Bado kaka ni tatizo linakuja mda mwingi sana nikiwa nataka kumuunga mtu wifi','Iyo ishu inanitesa sana kaka']) {
    const ongoing = await say(text,{...memory,lastSupport,handoffPending:true});
    assert.match(ongoing.body,/foleni ya timu/);
    assert.deepEqual(ongoing.memory.lastSupport,lastSupport);
    assert.equal(ongoing.handoff,undefined);
  }
});

test('an informal report about reaching voucher entry separates the affected phones on the next turn', async () => {
  const report = 'Yaani mfano nataka kumuunga mtu bando nikibonyeza jina langu la wifi ina search halafu inaleta hiko ki meseji ikileta ivyo ujue haiendi kule kwenye kuweka vocha sasa inakuwa inafnya ivyo mda mrefu pengine ata nusu saa yaan inakuwa';
  const first = await say(report, { language: 'sw', systemInUse: 'wotefy' });
  assert.match(first.body, /WoteFy.*portal kiotomatiki.*browser/);
  assert.equal(first.memory.support.waitingFor, 'check');
  const phones = await say('Mbn simu zingn zinagoma jmn daah', first.memory);
  assert.match(phones.body, /linganisha simu yenye tatizo na inayofanya kazi kwenye Wi-Fi ileile.*browser/);
  assert.match(phones.memory.support.problem, /simu zingn zinagoma/);
  assert.equal(phones.handoff, undefined);
  const manual = await say('Portal inafunguka kwenye browser lakini popup bado haiji', phones.memory);
  assert.match(manual.body, /Portal inafunguka kwenye browser.*njia hiyo/);
  assert.equal(manual.handoff, true);
  assert.equal(manual.confirmedSupportCheck, undefined);
  const sales = await say('Nikibonyeza jina la wifi nataka kuweka vocha ya TZS 500, bei ni gani?');
  assert.equal(sales.memory.support, undefined);
  const checkoutReport = 'Mbn simu nyingi hazifungui sehemu ya mtu kulipia';
  const checkout = await say('Mbn simu zingn zinagoma jmn daah', { language: 'sw', systemInUse: 'lubfy' },
    [{ direction: 'inbound', body: checkoutReport }, { direction: 'outbound', body: 'Ni hatua ipi inakwama?' }]);
  assert.match(checkout.body, /Linganisha simu.*Wi-Fi ileile.*baada ya kuchagua kifurushi.*ukurasa wa malipo/);
  assert.equal(checkout.handoff, undefined);
  assert.match(checkout.memory.support.problem, /hazifungui sehemu ya mtu kulipia/);
});

test('repeating a slow portal report does not record a browser test or lose the Pending follow-up', async () => {
  const report = 'Tatizola kuchelewa kufunguka portal ni nini naomba msaada';
  const first = await say(report, { language: 'sw', systemInUse: 'wotefy' });
  const repeat = await say('Inachelewa kufunguka portal kwa mteja tatizo nini', first.memory);
  assert.match(repeat.body, /portal inafunguka ukijaribu kwa mkono kwenye browser, au huko pia inachelewa/);
  assert.equal(repeat.memory.support.problem, report);
  assert.equal(repeat.memory.support.waitingFor, 'check');
  assert.equal(repeat.memory.lastSupport, undefined);
  assert.equal(repeat.handoff, undefined);
  const pending = await say('Pending naona', repeat.memory);
  assert.equal(pending.memory.dashboardQuestion, 'pending_status_screen');
  assert.match(pending.body, /Pending.*muamala wa malipo.*portal kabla mteja hajalipa/);
  const result = await say('Kwenye browser bado portal inachelewa', repeat.memory);
  assert.equal(result.handoff, true);
  assert.equal(result.memory.lastSupport.checkResult, 'Kwenye browser bado portal inachelewa');
  const working = await say('Ndiyo, inafunguka kwenye browser', repeat.memory);
  assert.match(working.body, /Mteja anaweza kutumia njia hiyo/);
  assert.equal(working.handoff, true);
  assert.equal(working.confirmedSupportCheck, undefined);
  const repeated = await say('Portal bado inachelewa kufunguka', repeat.memory);
  assert.equal(repeated.handoff, true);
  assert.equal(repeated.memory.lastSupport.problem, report);
  assert.equal(repeated.memory.lastSupport.checkResult, undefined);
  assert.doesNotMatch(repeated.body, /Matokeo ya ukaguzi/);
  const english = await say('The captive portal is slow to load for guests.',
    { language: 'en', systemInUse: 'lubfy' });
  const followUp = await say('The voucher page takes too long to appear when guests join the Wi-Fi.',
    english.memory);
  assert.match(followUp.body, /manually in a browser, or is it slow there too/);
  assert.equal(followUp.handoff, undefined);
});

test('portal link and phone sign-in questions continue the guest connection check', async () => {
  const report = 'Portal haifunguki nikijiunga na Wi-Fi';
  const wotefy = await say(report, { language: 'sw', systemInUse: 'wotefy' });
  for (const question of ['Sijui link ya portal', 'Link ya portal naipata wapi?']) {
    const a = await say(question, wotefy.memory);
    assert.match(a.body, /WoteFy.*Profile.*Guest WiFi link.*Open portal/);
    assert.equal(a.memory.support.problem, report);
    assert.equal(a.memory.support.waitingFor, 'check');
    assert.equal(a.handoff, undefined);
  }
  const prompt = await say('Inaonyesha sign in to network', wotefy.memory);
  assert.match(prompt.body, /Bonyeza.*Sign in to network.*ukurasa wa vocha/);
  assert.equal(prompt.handoff, undefined);
  const opened = await say('Imefunguka', prompt.memory);
  assert.match(opened.body, /Sign in to network.*Timu itaangalia/);
  assert.equal(opened.handoff, true);
  assert.equal(opened.confirmedSupportCheck, undefined);
  assert.match(opened.memory.lastSupport.checkResult, /baada ya kubonyeza Sign in to network/);
  const noPrompt = await say('Sioni Sign in to network', wotefy.memory);
  assert.doesNotMatch(noPrompt.body, /Bonyeza \*Sign in/);
  assert.match(noPrompt.body, /Guest WiFi link.*Open portal/);
  assert.equal(noPrompt.handoff, undefined);
  const lubfy = await say('Where is the guest portal link?', {
    language: 'en', support: { problem: report, system: 'lubfy', waitingFor: 'check' },
  });
  assert.match(lubfy.body, /LubFy.*select that site.*Open live portal/);
  const unknown = await say('Sijui link ya portal', { language: 'sw', support: { problem: report, waitingFor: 'check' } });
  assert.match(unknown.body, /WoteFy au LubFy/);
  const platform = await say('LubFy', unknown.memory);
  assert.match(platform.body, /LubFy.*chagua site.*Open live portal/);
  assert.equal(platform.memory.support.portalLinkPending, undefined);
});

test('portal diagnostics distinguish limited connectivity, manual access and rejected vouchers', async () => {
  const support = { problem: 'Portal haifunguki nikijiunga na Wi-Fi', system: 'wotefy',
    waitingFor: 'check', checkInstruction: 'Jaribu kufungua portal kwenye browser.' };
  const memory = { language: 'sw', support };
  const connected = await say('Simu inasema Connected, no internet', memory);
  assert.match(connected.body, /kabla ya mteja kuingia.*Settings.*Sign in to network/);
  assert.equal(connected.handoff, undefined);
  const same = await say('Simu bado inasema Connected, no internet', connected.memory);
  assert.equal(same.handoff, true);
  assert.equal(same.memory.lastSupport.checkResult, 'Simu bado inasema Connected, no internet');
  const manual = await say('Portal inafunguka kwenye browser lakini popup bado haiji', memory);
  assert.match(manual.body, /Mteja anaweza kutumia njia hiyo/);
  assert.equal(manual.handoff, true);
  assert.equal(manual.confirmedSupportCheck, undefined);
  const browserOnly = await say('Browser inafunguka ila portal haionekani', memory);
  assert.equal(browserOnly.handoff, true);
  assert.doesNotMatch(browserOnly.body, /Portal inafunguka kwenye browser/);
  const voucher = await say('Imefunguka lakini vocha inakataa', memory);
  assert.match(voucher.body, /Baada ya kuingiza vocha.*bila kutuma namba ya vocha/);
  assert.match(voucher.memory.support.problem, /vocha inakataliwa/);
  assert.equal(voucher.handoff, undefined);
  const message = await say('Ujumbe ni Voucher expired', voucher.memory);
  assert.equal(message.handoff, true);
  assert.match(message.memory.lastSupport.problem, /vocha inakataliwa/);
  assert.match(message.memory.lastSupport.checkResult, /Voucher expired/);
});

test('priced guest vouchers are not confused with hardware or the reseller subscription', async () => {
  const memory = {language:'sw',systemInUse:'wotefy',product:{id:'old',name:'Cudy AP 3000'}};
  for (const text of [
    'Kifurushi cha 200 na 300 kwa sasa kinapatikana',
    'Yaani namaanisha kifurushi cha shingi200 na 300 kwenye mfumo malipo ya vocha au mitandao mingine kinapatikana??',
  ]) {
    const offer = await say(text,memory);
    assert.match(offer.body,/vocha.*site.*Packages.*portal/);
    assert.doesNotMatch(offer.body,/Cudy|SSD Growth|TZS 15,000/);
  }
  const issue = await say('Kwanini mteja akijaribu kununua kifurushi cha shilingi200 na 300 kinakataa kuunganishwa tatizo linakuwa nini??',memory);
  assert.match(issue.body,/ombi la malipo halifiki.*pesa inakatwa.*usilipe tena/);
  assert.equal(issue.memory.support.waitingFor,'check');
  const charged = await say('Pesa imekatwa', issue.memory);
  assert.match(charged.body, /kabla ya kulipa tena.*tarehe na kiasi/);
  assert.equal(charged.handoff, undefined);
  assert.equal(charged.memory.support.problem, issue.memory.support.problem);
  assert.equal(charged.memory.dashboardQuestion, 'pending_payment_details');
  const pending = await say('Malipo yanaonyesha Pending', charged.memory);
  assert.equal(pending.memory.support.paymentStatus, 'Pending');
  assert.equal(pending.confirmedSupportCheck, undefined);
  const review = await say('2026-12-01 TZS 300', pending.memory);
  assert.equal(review.supportAlert, 'payment_review');
  assert.equal(review.memory.lastSupport.system, 'wotefy');
  assert.equal(review.memory.lastSupport.problem, issue.memory.support.problem);
  assert.equal(review.memory.lastSupport.checkResult, 'Tarehe 2026-12-01 · Kiasi TZS 300 · Hali Pending');
  const missingPrompt = await say('Ombi halifiki kwa simu, pesa haijakatwa', issue.memory);
  assert.match(missingPrompt.body, /hakiki kama namba.*halifiki kwenye simu/);
  assert.equal(missingPrompt.supportAlert, 'handoff');
  assert.equal(missingPrompt.memory.lastSupport.problem, issue.memory.support.problem);
  assert.equal(missingPrompt.memory.dashboardQuestion, undefined);
  const englishCharge = await say('The guest was charged but still cannot connect', {
    ...issue.memory, language: 'en',
  });
  assert.match(englishCharge.body, /before paying again.*date and amount/);
  const english = await say('Is a 300 TZS guest pass available?',{language:'en'});
  assert.match(english.body,/availability depends on the site/);
});

test('an app-generated trip share preserves the active case and any customer-written question', async () => {
  const share = "I'm on my way — follow my Bolt ride: https://ride.bolt.eu/?s=example\n\nEstimated arrival: 14:52\nDropoff: Example location\nVehicle: Test vehicle";
  const memory = {language:'sw',support:{problem:'Portal haifunguki',waitingFor:'system'}};
  const only = await say(share,memory);
  assert.equal(only.body,'Asante kwa taarifa. Safari njema!');
  assert.deepEqual(only.memory.support,memory.support);
  const fromIntake = await say('Portal haifunguki');
  const lubfy = await say(share+'\nLubFy',fromIntake.memory);
  assert.match(lubfy.body,/LubFy.*portal.*browser/);
  assert.doesNotMatch(lubfy.body,/MikroTik|bridge/);
  const question = 'Kwan Kaz ya router n nn';
  for (const message of [share+'\n'+question,question+' '+share]) {
    const attached = await say(message,{language:'sw'});
    assert.match(attached.body,/Router inaunganisha/);
    assert.doesNotMatch(attached.body,/safari|ride\.bolt/i);
  }
});

test('a photo follow-up explains payment gateways in context and lets a fresh request change topics', async () => {
  const active = {paymentSettingsPending:true};
  const follow = await say('Sijaelewa sehm ii inausika kivp',active);
  assert.match(follow.body,/Payment gateway.*inayochakata malipo.*Ukurasa huu/);
  const direct = await say('Duuu kwanin maan ya payment gateway');
  assert.match(direct.body,/gateway.*inayochakata malipo/);
  assert.doesNotMatch(direct.body,/Ukurasa huu/);
  const fromHistory = await say("What does this part do?",{language:'en'},[
    {direction:'outbound',body:'I can see your screenshot. It lists mobile-money payment gateways and minimum amounts.'},
  ]);
  assert.match(fromHistory.body,/processes payments.*This screen/);
  const changed = await say('Kazi ya router ni nini?',active);
  assert.match(changed.body,/Router inaunganisha/);
  assert.equal(changed.memory.paymentSettingsPending,undefined);
});

test('an album can answer a support question from the readable screen instead of opening a generic case',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const screenshot = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="260">
      <rect width="800" height="260" fill="white"/><g font-family="sans-serif" font-size="46">
      <text x="40" y="75">Payment gateways</text><text x="40" y="150">Add Gateway</text>
      <text x="40" y="225">Snippe</text></g></svg>`)).png().toBuffer();
    const empty = {base64:Buffer.from('unreadable').toString('base64'),mimetype:'image/png'};
    const readable = {base64:screenshot.toString('base64'),mimetype:'image/png'};
    const memory = {language:'sw',support:{system:'wotefy',waitingFor:'problem'}};
    const reply = await customerTurn(client,chat(memory),
      '[WhatsApp album]\nShida ipo apo nataka kuelewa section iyo ap mim natakiwa kufanyje\n[WhatsApp image]',[],false,
      {count:3,images:[empty,readable,empty]});
    assert.match(reply.body,/inayochakata malipo/);
    assert.match(reply.body,/Add Gateway/);
    assert.equal(reply.memory.paymentSettingsPending,true);
    assert.equal(reply.handoff,undefined);
    assert.deepEqual(reply.memory.support,memory.support);
  });

test('an explanation request for an unreadable attachment stays on the attachment', async () => {
  const memory = { language: 'sw', system: 'lubfy', product: {id:'eap',name:'TP LINK EAP 650'} };
  const captions = ['Ikiwa hivi ina maana gani', '[WhatsApp image]\nHiyo inamaanisha nini?', 'What does the screenshot show?'];
  const { referencesImageContext } = await import('../dist/product-photo.js');
  for (const caption of captions) {
    assert.equal(referencesImageContext(caption), true);
    const reply = await customerTurn(client,chat(memory),caption,[],false,{count:1});
    assert.match(reply.body,/sijaweza kusoma|couldn’t read/i);
    assert.doesNotMatch(reply.body,/Wi.Fi billing|modeli kwenye lebo/i);
    assert.deepEqual(reply.memory.product,memory.product);
    assert.equal(reply.handoff,undefined);
  }
  const album = await customerTurn(client,chat(memory),'Ikiwa hivi ina maana gani',[],false,{count:2});
  assert.match(album.body,/picha kadhaa.*Ni ipi/);
  assert.equal(referencesImageContext('Wi-Fi billing ina maana gani?'), false);
});

test('an uncaptioned album and a reference back to it stay on the evidence without clearing a quote', async () => {
  const memory = { language:'sw', product:{ id:'eap', name:'TP LINK EAP 650' }, quoteFor:'product' };
  const photo = {count:2};
  for (const caption of ['[WhatsApp image]\n[WhatsApp image]', '[WhatsApp album]']) {
    const received = await customerTurn(client,chat(memory),caption,[],false,photo);
    assert.match(received.body,/Ni sehemu gani ungependa niangalie/);
    assert.deepEqual(received.memory.product,memory.product);
    assert.equal(received.memory.deviceIdentification,undefined);
    for (const reference of ['Natumia hiyo', 'Ninatumia iyo mkuu', 'Hiyo ndiyo ninayotumia']) {
      const follow = await customerTurn(client,chat(received.memory),reference,[],false,photo);
      assert.match(follow.body,/Unapoitumia, nini kinatokea/);
      assert.equal(follow.handoff,undefined);
      assert.deepEqual(follow.memory.product,memory.product);
    }
  }
});

test('a captionless album uses one identifiable screenshot and links its evidence to support',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const screenshot = async (line, mediaId) => ({ mediaId, mimetype:'image/png', base64: (await sharp(Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="160"><rect width="800" height="160" fill="white"/><text x="30" y="90" font-family="sans-serif" font-size="46">${line}</text></svg>`,
    )).png().toBuffer()).toString('base64') });
    const blank = {base64:'',mimetype:'image/png'};
    const login = await screenshot('Login failed. Incorrect password.', '22');
    const portal = await screenshot('Hotspot portal error.', '23');
    const memory = {language:'sw'};
    const reply = await customerTurn(client,chat(memory),'[WhatsApp album]',[],false,{count:2,images:[blank,login]});
    assert.match(reply.body,/hitilafu.*WoteFy au LubFy/);
    assert.equal(reply.memory.support.problem,'Siwezi kuingia kwenye akaunti');
    assert.equal(reply.memory.support.evidenceMediaId,'22');
    const newAlbum = {count:2,images:[{ ...blank, mediaId:'24' }, { ...blank, mediaId:'25' }]};
    const next = await customerTurn(client,chat(reply.memory),'[WhatsApp album]',[],false,newAlbum);
    const using = await customerTurn(client,chat(next.memory),'Natumia hiyo',[],false,newAlbum);
    assert.match(using.body,/unatumia WoteFy au LubFy/);
    assert.equal(using.memory.support.evidenceMediaId,'22');
    assert.equal(using.handoff,undefined);
    const conflict = await customerTurn(client,chat(memory),'[WhatsApp album]',[],false,{count:2,images:[portal,login]});
    assert.match(conflict.body,/Ni sehemu gani ungependa niangalie/);
    assert.equal(conflict.memory.support,undefined);
  });

test('a caption asking what the screenshot means gets the observed screen explanation',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const bytes = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="260"><rect width="800" height="260" fill="white"/><g font-family="sans-serif" font-size="46"><text x="40" y="75">Payment gateways</text><text x="40" y="150">Add Gateway</text><text x="40" y="225">Snippe</text></g></svg>')).png().toBuffer();
    const reply = await customerTurn(client,chat({}),'Ikiwa hivi ina maana gani',[],false,{base64:bytes.toString('base64'),mimetype:'image/png'});
    assert.match(reply.body,/Payment gateway.*inayochakata malipo/);
    assert.equal(reply.memory.paymentSettingsPending,true);
    assert.equal(reply.handoff,undefined);
    const statuses = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="260"><rect width="800" height="260" fill="white"/><g font-family="sans-serif" font-size="46"><text x="40" y="75">WiFi User</text><text x="40" y="150">ONLINE</text><text x="40" y="225">OFFLINE</text></g></svg>')).png().toBuffer();
    const users = await customerTurn(client,chat({}),'Ikiwa hivi ina maana gani',[],false,{base64:statuses.toString('base64'),mimetype:'image/png'});
    assert.match(users.body,/Online.*muunganisho.*Offline.*mtumiaji/);
    assert.doesNotMatch(users.body,/Omada|Wi.Fi billing|AP/);
  });

test('a WoteFy traffic notification stays in dashboard support instead of POS or an older case', async () => {
  const lastSupport = {system:'wotefy',problem:'Mteja anaombwa kulipa tena'};
  const memory = {language:'sw',handoffPending:true,lastSupport,product:{id:'eap',name:'TP LINK EAP 650'}};
  const photo = {count:1};
  const question = 'Naomba msg ya heavy data use';
  const reply = await customerTurn(client,chat(memory),'[WhatsApp image]\n'+question,[],false,photo);
  assert.match(reply.body,/Heavy data use.*viashiria vya uwezekano.*Live clients/s);
  assert.doesNotMatch(reply.body,/katalogi|POS|lebo/);
  assert.equal(reply.handoff,undefined);
  assert.deepEqual(reply.memory.lastSupport,lastSupport);
  assert.deepEqual(reply.memory.product,memory.product);
  const follow = await say('Nimu block?',reply.memory,[{direction:'inbound',body:question},{direction:'outbound',body:reply.body}]);
  assert.match(follow.body,/Kagua kwanza.*Live clients.*masharti/);
  assert.match((await say('What does the possible hotspot sharing alert mean?',{language:'en'})).body,/WoteFy.*possible hotspot sharing.*Live clients/s);
  assert.match((await say('Niandikie ujumbe kwa mteja aliyepewa arifa ya Heavy data use',memory)).body,/Habari.*matumizi makubwa ya data.*Je, ulikuwa/s);
  assert.doesNotMatch((await say('Kwa heavy data use, bei gani ya EAP 650?',memory)).body,/WoteFy.*viashiria/);
});

test('OCR recognizes a traffic alert when the caption only asks about the screenshot',
  {skip: spawnSync('tesseract', ['--version']).status !== 0}, async () => {
    const bytes = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="240">
      <rect width="1000" height="240" fill="white"/><g font-family="sans-serif" font-size="44">
      <text x="30" y="65">Heavy data use</text><text x="30" y="130">Possible hotspot sharing</text>
      <text x="30" y="195">Review in Live clients</text></g></svg>`)).png().toBuffer();
    const photo = {base64:bytes.toString('base64'),mimetype:'image/png',mediaId:'89'};
    const reply = await customerTurn(client,chat({language:'sw'}),'Hii ina maana gani?',[],false,photo);
    assert.match(reply.body,/Heavy data use.*Live clients/s);
    const active = {language:'sw',handoffPending:true,lastSupport:{system:'wotefy',problem:'Portal haifunguki'}};
    const unchanged = await customerTurn(client,chat(active),'[WhatsApp image]',[],false,photo);
    assert.match(unchanged.body,/Heavy data use.*Live clients/s);
    assert.deepEqual(unchanged.memory.lastSupport,active.lastSupport);
    assert.equal(unchanged.handoff,undefined);
    assert.equal(supportScreenFromText('Data usage: heavy data use in this month'),undefined);
  });

test('Omada compatibility checks the device and revision without creating a price quote', async () => {
  const question = 'Nauliz eap 110 bdo unafnya kazi kwny wotefy';
  const repeated = 'Bdo hjanijib inakubali ama vp';
  const first = await say(question, { language: 'sw' });
  assert.match(first.body, /EAP110.*WoteFy.*Omada Controller.*EAP110 V4.*EAP110-Outdoor V3.*Ver/s);
  assert.equal(first.stage, undefined);
  assert.equal(first.memory.lastQuote, undefined);
  assert.equal(first.memory.omadaCompatibility.model, 'EAP110');
  assert.doesNotMatch(first.body, /stock|bei|TZS/i);
  const previous = [{ direction: 'inbound', body: question },
    { direction: 'outbound', body: 'TP LINK EAP 110 — TZS 200,000\nIpo stock kwa sasa.' }];
  assert.match((await say(repeated, {}, previous)).body, /EAP110.*WoteFy.*Ver/s);
  const stock = await say('Stock ndy nn mzee hebu nyooka', {}, previous);
  assert.match(stock.body, /bidhaa inapatikana dukani.*EAP110.*WoteFy/s);
  assert.doesNotMatch(stock.body, /TZS|POS/);
  assert.equal(stock.memory.omadaCompatibility.model, 'EAP110');
  const second = await say('Nko na eap 110 je inakubali setup kwny wotefy', first.memory);
  assert.match(second.body, /Ver/);
  const version = await say('Ver: 3.0 mkuu', second.memory);
  assert.match(version.body, /V3\.0.*EAP110-Outdoor/);
  assert.equal(version.memory.omadaCompatibility.hardwareVersion, '3.0');
  const ready = await say('EAP110 Outdoor', version.memory);
  assert.match(ready.body, /Ndiyo.*EAP110-Outdoor V3\.0.*WoteFy.*firmware.*Connected/);
  assert.equal(ready.memory.omadaCompatibility, undefined);
  const old = await say('EAP110 Ver: 2.0', second.memory);
  assert.match(old.body, /EAP110 V2\.0.*Standalone.*Omada SDN Controller/);
  assert.doesNotMatch(old.body, /Ndiyo|stock/);
  const english = await say('Will an EAP110 V4 work with LubFy?', { preferredLanguage: 'en' });
  assert.match(english.body, /Yes.*EAP110 V4.*LubFy.*Omada Controller/);
  const other = await say('Je EAP610 Outdoor inaendana na WoteFy?');
  assert.match(other.body, /EAP610-Outdoor.*Omada Controller.*Ver/);
  const price = await say('Bei ya EAP110 ni ngapi?', first.memory);
  assert.doesNotMatch(price.body, /toleo.*Ver/);
  assert.equal(price.memory.omadaCompatibility, undefined);
});

test('operator signup keeps Google rejection in context and distinguishes guest accounts', async () => {
  const blocked = await say('I need to create a woty account and it is rejected me', {language:'en',support:{system:'lubfy',waitingFor:'problem'}});
  assert.match(blocked.body,/ssdomada\.site\/register.*Continue with email.*exact error/);
  assert.equal(blocked.handoff,undefined);
  const named = await say('Wotefy',blocked.memory);
  assert.match(named.body,/create your WoteFy account/);
  assert.match((await say('It is rejecting my Google account',named.memory)).body,/Continue with email/);
  for (const msg of ["I don't have any wotefy account yet", 'How to make a wotefy account or dashboard', 'How to make a wotefy dashboard']) {
    const result = await say(msg,{language:'en'});
    assert.match(result.body,/register.*business details.*dashboard/);
    assert.doesNotMatch(result.body,/customer list|gateway/);
  }
  const signed = await say('Signed',named.memory);
  assert.match(signed.body,/business details form.*error message/);
  const guest = await say('How do I create a customer account in WoteFy?',signed.memory);
  assert.match(guest.body,/customer account is created in the billing dashboard/);
  assert.equal(guest.memory.wotefySignupPending,undefined);
});

test('a vague app complaint and an app correction do not restart a device check', async () => {
  const old = {system:'wotefy',problem:'Kifaa kinaonyesha Pending',waitingFor:'check'};
  const initial = await say('Ninatatizo kwenye app yangu ya wotefy',{language:'sw',support:old});
  assert.match(initial.body,/sehemu gani ya app ya WoteFy/);
  assert.doesNotMatch(initial.body,/Omada|Pending/);
  assert.equal(initial.memory.support.appScope,'app');
  const correction = await say('Kwenye app sio kifaa',{language:'sw',support:old});
  assert.match(correction.body,/unazungumzia app.*ukurasa gani/);
  assert.equal(correction.handoff,undefined);
  assert.equal(correction.memory.support.system,'wotefy');
  const online = await say('Pia nataka kufaham jinsi ya kujua vifaa vilivyopo online',initial.memory);
  assert.match(online.body,/Devices.*chagua site.*Online/);
  assert.doesNotMatch(online.body,/Total sites/);
  assert.deepEqual(online.memory.support,initial.memory.support);
  const onlineUnscoped = await say('Vifaa gani vipo online?');
  assert.match(onlineUnscoped.body,/WoteFy au LubFy/);
  assert.equal(onlineUnscoped.memory.dashboardQuestion,'online_devices_platform');
  const onlineLubFy = await say('LubFy mkuu',onlineUnscoped.memory);
  assert.match(onlineLubFy.body,/LubFy.*Routers.*Online/);
  assert.equal(onlineLubFy.memory.dashboardQuestion,undefined);
  assert.match((await say('Which APs are online in WoteFy?', {language:'en'})).body,/Devices & APs.*Online/);
  const pending = await say('Kifaa kiko Pending kwenye app ya WoteFy',{language:'sw'});
  assert.match(pending.body,/Devices.*Omada Controller/);
  assert.equal(pending.memory.support?.appScope,undefined);
});

test('the WoteFy Add access point prompt is explained as onboarding when the screenshot is readable',
  {skip: spawnSync('tesseract', ['--version']).status !== 0}, async () => {
    const bytes = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="300">
      <rect width="1000" height="300" fill="white"/><g font-family="sans-serif" font-size="46">
      <text x="30" y="60">Step 2 of 7</text><text x="30" y="125">Add access point</text>
      <text x="30" y="190">Add device</text><text x="30" y="255">Remind me later</text></g></svg>`)).png().toBuffer();
    const photo = {mediaId:'44',base64:bytes.toString('base64'),mimetype:'image/png'};
    const app = await say('Ninatatizo kwenye app yangu ya wotefy',{language:'sw'});
    const seen = await customerTurn(client,chat(app.memory),'Nikiingia kwenye app unakuja ujumbe huu mala kwa mala',[],false,photo);
    assert.match(seen.body,/Remind me later.*Add access point/s);
    assert.equal(seen.memory.support.evidenceMediaId,'44');
    assert.equal(seen.memory.support.appScope,'device_setup_reminder');
    assert.equal(seen.handoff,undefined);
    const again = await say('Yani kila ninapoingia sehem yeyote kwenye app inaleta ujumbe huo',seen.memory);
    assert.match(again.body,/Kinaweza kurudi ukifungua sehemu nyingine/);
    assert.doesNotMatch(again.body,/Omada Controller|Pending/);
    const existing = await say('Ndiyo',again.memory,[{direction:'outbound',body:again.body}]);
    assert.match(existing.body,/Devices.*AP inaonekana kwenye orodha/);
  });

test('a readable fleet screenshot answers the device status and keeps the controller check in context',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const bytes = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="280">
      <rect width="800" height="280" fill="white"/><g font-family="sans-serif" font-size="50">
      <text x="35" y="70">Omada</text><text x="35" y="150">0/1 online</text>
      <text x="35" y="230">AP 1 offline</text></g></svg>`)).png().toBuffer();
    const photo = {base64:bytes.toString('base64'),mimetype:'image/png',mediaId:'44'};
    const lastSupport = {system:'wotefy',problem:'Ujumbe kuhusu dashboard'};
    const reply = await customerTurn(client,chat({language:'sw',preferredLanguage:'sw',handoffPending:true,lastSupport}),
      'Ok my problem this issue',[],false,photo);
    assert.match(reply.body,/0\/1 Online.*Omada Controller → Devices/s);
    assert.deepEqual(reply.memory.support.fleetSnapshot,{online:0,total:1});
    assert.equal(reply.memory.support.evidenceMediaId,'44');
    assert.equal(reply.memory.support.waitingFor,'check');
    assert.deepEqual(reply.memory.lastSupport,lastSupport);
    assert.equal(reply.handoff,undefined);
    const cause = await say('Cant show connected app 1 what causes this',reply.memory);
    assert.match(cause.body,/Fleet snapshot.*Omada Controller → Devices/);
    const online = await say('Omada inaonyesha Online lakini WoteFy iko Offline',cause.memory);
    assert.match(online.body,/site hiyo hiyo.*MAC ileile/);
    assert.equal(online.memory.support.evidenceMediaId,'44');
    const offline = await say('Omada pia iko Offline',cause.memory);
    assert.match(offline.body,/umeme.*PoE injector/);
    assert.equal(offline.confirmedSupportCheck,undefined);
  });

test('an empty WoteFy device list after onboarding prompts a site and filter check',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const bytes = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="290">
      <rect width="1000" height="290" fill="white"/><g font-family="sans-serif" font-size="42">
      <text x="30" y="50">Devices &amp; APs</text><text x="30" y="108">0% online - uptime</text>
      <text x="30" y="165">No devices</text><text x="30" y="234">Add an AP by MAC and assign a site.</text>
      </g></svg>`)).png().toBuffer();
    const photo = { base64: bytes.toString('base64'), mimetype: 'image/png', mediaId: '111' };
    const memory = { language: 'sw', support: {
      system: 'wotefy', problem: 'Ukumbusho wa usanidi kwenye app', appScope: 'device_setup_reminder', evidenceMediaId: '110',
    } };
    const empty = await customerTurn(client,chat(memory),'Inaonyesha hivi kama unavoona kwenye picha',[],false,photo);
    assert.match(empty.body,/orodha tupu.*Devices & APs.*site yako.*All.*No devices/s);
    assert.doesNotMatch(empty.body,/Omada Controller|Offline|0% Online/);
    assert.deepEqual(empty.memory.support.fleetSnapshot,{ emptyList: true });
    assert.equal(empty.memory.support.evidenceMediaId,'111');
    assert.equal(empty.memory.support.appScope,undefined);
    const unclear = await say('Naona nimeshindwa kutoa',empty.memory);
    assert.match(unclear.body,/kufunga ujumbe wa usanidi.*kutoa pesa/);
    assert.equal(unclear.handoff,undefined);
    const online = await say('Pia nataka kufaham jinsi ya kujua vifaa vilivyopo online',unclear.memory);
    assert.match(online.body,/Devices & APs.*chagua site.*Online/);
    assert.deepEqual(online.memory.support,unclear.memory.support);
  });

test('a screenshot of the same issue supplements the open support case only once', async () => {
  const lastSupport = { problem: 'Portal ya Wi-Fi haifunguki', system: 'wotefy', checkResult: 'Baadhi ya simu zinaathirika' };
  const memory = { language: 'sw', handoffPending: true, lastSupport };
  const photo = { count: 1, images: [{ mediaId: '44', base64: '', mimetype: 'image/png' }] };
  const caption = 'Iyo ishu inanitesa sana kaka';
  const reply = await customerTurn(client, chat(memory), caption, [], false, photo);
  assert.match(reply.body, /Nimeongeza picha kwenye kesi yako/);
  assert.equal(reply.handoff, true);
  assert.equal(reply.supportAlert, 'handoff');
  assert.deepEqual(reply.memory.lastSupport, { ...lastSupport, evidenceMediaId: '44' });
  assert.equal(reply.memory.support, undefined);
  const duplicate = await customerTurn(client, chat(reply.memory), caption, [], false, photo);
  assert.match(duplicate.body, /tayari ipo kwenye kesi/);
  assert.equal(duplicate.handoff, undefined);
  const unavailable = await customerTurn(client, chat(memory), caption, [], false, { count: 1 });
  assert.match(unavailable.body, /Sijaweza kufungua picha/);
  assert.deepEqual(unavailable.memory.lastSupport, lastSupport);
  const checked = await customerTurn(client, chat({ language: 'sw', support: { ...lastSupport, waitingFor: 'check' } }),
    '[WhatsApp image]', [], false, photo);
  assert.equal(checked.handoff, true);
  assert.equal(checked.memory.lastSupport.evidenceMediaId, '44');
  assert.doesNotMatch(checked.body, /tuma picha ya ujumbe/);
});

test('a screenshot asking where to tap gets navigation while retaining the open portal case', async () => {
  const problem = 'Portal haifunguki baada ya kujiunga na Wi-Fi';
  const lastSupport = { problem, system: 'wotefy', evidenceMediaId: '41' };
  const photo = { count: 1, images: [{ mediaId: '44', base64: '', mimetype: 'image/png' }] };
  const caption = 'Nabonyeza wapi hapo';
  for (const state of [{ support: { ...lastSupport, waitingFor: 'check' } }, { handoffPending: true, lastSupport }]) {
    const reply = await customerTurn(client, chat({ language: 'sw', ...state }), caption, [], false, photo);
    assert.match(reply.body, /Settings.*jina la Wi.?Fi.*browser/);
    assert.equal(reply.handoff, undefined);
    assert.equal(reply.memory.support.waitingFor, 'check');
    assert.equal(reply.memory.support.evidenceMediaId, '44');
    assert.equal(reply.memory.support.problem, problem);
    const outcome = await say('Hata kwenye browser bado inagoma', reply.memory);
    assert.equal(outcome.handoff, true);
    assert.equal(outcome.memory.lastSupport.evidenceMediaId, '44');
  }
  const english = await customerTurn(client, chat({ language: 'en', support: { ...lastSupport, waitingFor: 'check' } }),
    'Where should I tap in this screenshot?', [], false, photo);
  assert.match(english.body, /Settings.*tap the site.*browser/);
  const previewed = await say('Hakiki imefunguka', { language: 'sw', support: {
    ...lastSupport, waitingFor: 'check', portalPreviewPending: true, evidenceMediaId: '44',
  } });
  assert.match(previewed.body, /hakikisho limefunguka.*muunganisho wa mgeni.*Settings.*browser/s);
  assert.equal(previewed.confirmedSupportCheck, undefined);
  assert.equal(previewed.memory.support.portalPreviewPending, undefined);
  assert.equal(previewed.memory.support.evidenceMediaId, '44');
  const guest = await say('Hata kwenye browser bado inagoma', previewed.memory);
  assert.equal(guest.supportAlert, 'handoff');
  assert.equal(guest.memory.lastSupport.evidenceMediaId, '44');
});

test('a voucher screenshot clarification distinguishes opening the portal from entering the code', async () => {
  const lastSupport = { problem: 'Wi-Fi inakwama wakati wa kuunganisha mteja', system: 'wotefy', evidenceMediaId: '44' };
  const memory = { language: 'sw', handoffPending: true, lastSupport };
  const report = 'Yaan hiyo picha apo nikitaka kumuunga mtu wifi baada ya kwenda kule kwenye vocha inakuja hivyo tena mala kwa mala mteja anachoka anaondoka nakosa sana! Pesa';
  const unclear = await say(report, memory);
  assert.match(unclear.body, /kabla.*vocha.*baada/);
  assert.equal(unclear.handoff, undefined);
  assert.equal(unclear.memory.support.evidenceMediaId, '44');
  const short = await say('Kabla ya kuingiza vocha mkuu', unclear.memory);
  assert.match(short.body, /simu yenye tatizo.*browser.*kwa mkono/);
  assert.equal(short.memory.support.evidenceMediaId, '44');
  const after = await say('Baada ya kuingiza vocha', unclear.memory);
  assert.match(after.body, /ujumbe gani unaoonekana/);
  const correction = await say('Yaani kwenye vocha kule hamna shida kabisa kama mfumo ukikubali lakini tatizo linakuja pale ambalo unataka kuunga mtu ukibonyeza Jina lako la site ili Ije sehemu ya vocha ndo inakuja vile nilivyokutumia', unclear.memory);
  assert.match(correction.body, /browser.*kwa mkono/);
  assert.equal(correction.memory.support.evidenceMediaId, '44');
  assert.equal(correction.handoff, undefined);
});

test('a guest connection screenshot keeps the reported action and asks for the missing step', async () => {
  const caption = 'Nimejaribu kumuunganisha mteja napata ujumbe huu inagoma';
  const photo = { count: 1, images: [{ base64: Buffer.from('unreadable').toString('base64'), mimetype: 'image/png', mediaId: '44' }] };
  const initial = await customerTurn(client, chat({}), caption, [], false, photo);
  assert.match(initial.body, /unapojaribu kumuunganisha mteja.*WoteFy au LubFy/);
  assert.equal(initial.memory.support.problem, caption);
  assert.equal(initial.memory.support.evidenceMediaId, '44');
  assert.equal(initial.handoff, undefined);
  const platform = await say('Wotefy', initial.memory);
  assert.match(platform.body, /simu ya mteja.*dashboard/);
  assert.equal(platform.memory.support.problem, caption);
  assert.equal(platform.memory.support.evidenceMediaId, '44');
  const where = await say('Kwenye dashboard', platform.memory);
  assert.match(where.body, /jina la ukurasa na kitufe/);
  assert.equal(where.handoff, undefined);
  const phone = await say('Kwenye simu ya mteja', platform.memory);
  assert.match(phone.body, /jina la Wi-Fi.*ukurasa wa vocha/);
  assert.equal(phone.memory.support.evidenceMediaId, '44');

  const read = { kind: 'error', confidence: 0.9, model: '', brand: '', summary: 'Connection error' };
  const english = understoodReply(read, { systemInUse: 'lubfy' }, (_sw, en) => en,
    'I tried to connect a guest and this error keeps coming up', '45');
  assert.match(english.body, /connect a customer.*phone.*dashboard/);
  assert.equal(english.memory.support.evidenceMediaId, '45');
});

test('unexpected guest access distinguishes joining Wi-Fi from actually browsing without a voucher', async () => {
  const { symptomOf } = await import('../dist/customer-text.js');
  const caption = 'Mfumo wangu wateja Wana connect bila hata kulipia';
  assert.equal(symptomOf(caption), 'unexpected_guest_access');
  assert.equal(symptomOf('Customers can connect without paying'), 'unexpected_guest_access');
  assert.notEqual(symptomOf('Nimelipa lakini Wi-Fi haipatikani'), 'unexpected_guest_access');
  assert.notEqual(symptomOf('Nawezaje kupata Wi-Fi bila kulipia?'), 'unexpected_guest_access');
  const intro = await say('Hi SSDomada support, I need help with:');
  const initial = await say(caption, intro.memory);
  assert.match(initial.body, /voucher page.*browse normal websites.*mobile data|ukurasa wa vocha.*tovuti za kawaida.*data ya simu/s);
  assert.equal(initial.memory.support.problem, caption);
  assert.equal(initial.memory.support.system, 'wotefy');
  assert.equal(initial.handoff, undefined);

  const joined = await say('Imeconnect tu', initial.memory);
  assert.match(joined.body, /voucher page before payment|ukurasa wa vocha kabla ya kulipia/);
  assert.equal(joined.memory.support.problem, caption);
  assert.equal(joined.handoff, undefined);
  const restricted = await say('Tovuti hazifunguki', joined.memory);
  assert.match(restricted.body, /simu nyingine|another phone/);
  assert.equal(restricted.handoff, undefined);
  const confirmed = await say('Wanafungua tovuti za kawaida', initial.memory);
  assert.equal(confirmed.handoff, true);
  assert.equal(confirmed.supportAlert, 'handoff');
  assert.equal(confirmed.memory.lastSupport.problem, caption);
  assert.equal(confirmed.memory.lastSupport.checkResult, 'Wanafungua tovuti za kawaida');
  assert.equal(confirmed.memory.lastSupport.system, 'wotefy');
  const reopened = await say('Wanafungua tovuti za kawaida', {
    handoffPending: true, lastSupport: { problem: caption, system: 'wotefy', evidenceMediaId: '44' },
  });
  assert.equal(reopened.handoff, true);
  assert.equal(reopened.memory.lastSupport.evidenceMediaId, '44');

  const english = await say('Customers can connect on LubFy without paying', { preferredLanguage:'en' });
  assert.match(english.body, /voucher page.*browse normal websites/);
  assert.equal(english.memory.support.system, 'lubfy');
});

test('paying again after rejoining Wi-Fi checks the original package and routes the reported result', async () => {
  const { symptomOf } = await import('../dist/customer-text.js');
  const { paidRejoinObservation } = await import('../dist/support.js');
  const issue = 'Chagamoto nyingine,,mteja akitoka mbali kidg tu na wifi yangu akirud inamuomba alipie tena wakati ilikuwa tyr kalipia';
  assert.equal(symptomOf(issue), 'paid_access_rejoin');
  assert.equal(symptomOf('Wateja wakirudi kwenye Wi-Fi wanaambiwa walipe tena ingawa walishalipia.'), 'paid_access_rejoin');
  assert.equal(symptomOf('A customer reconnects to Wi-Fi and the portal asks them to pay again even though they already paid.'), 'paid_access_rejoin');
  assert.notEqual(symptomOf('Malipo ya Wi-Fi yanagoma kila nikijaribu kulipia tena'), 'paid_access_rejoin');
  assert.equal(paidRejoinObservation('Bado kinatumika'),'active');
  assert.equal(paidRejoinObservation('The customer was not charged twice'),undefined);
  assert.equal(paidRejoinObservation('Mteja hajakatwa mara mbili'),undefined);
  const memory = {language:'sw',handoffPending:true,lastSupport:{system:'wotefy',problem:'Tatizo la picha ya awali',evidenceMediaId:'99'}};
  const initial = await say(issue, memory);
  assert.match(initial.body,/kifurushi cha awali kabla ya kulipia tena.*Active/);
  assert.equal(initial.memory.support.system,'wotefy');
  assert.equal(initial.memory.support.problem,issue.replace(',,',' '));
  assert.equal(initial.memory.support.evidenceMediaId,undefined);
  assert.equal(initial.handoff,undefined);
  const active = await say('Kifurushi bado kiko active',initial.memory);
  assert.equal(active.supportAlert,'handoff');
  assert.equal(active.memory.lastSupport.problem,initial.memory.support.problem);
  assert.equal(active.memory.lastSupport.checkResult,'Kifurushi bado kiko active');
  assert.match(active.body,/subiri ukaguzi kabla ya kulipia tena/i);
  const expired = await say('Muda wake umeisha',initial.memory);
  assert.match(expired.body,/ikiwa kifurushi cha awali kiliisha.*kabla ya muda uliolipiwa kuisha/i);
  assert.equal(expired.handoff,undefined);
  const expiredVoucher = await say('Vocha imeisha',initial.memory);
  assert.equal(expiredVoucher.body,expired.body);
  const duplicate = await say('Mteja amekatwa mara mbili',initial.memory);
  assert.equal(duplicate.supportAlert,'payment_review');
  assert.equal(duplicate.memory.lastSupport.checkResult,'Mteja amekatwa mara mbili');
  assert.match(duplicate.body,/tarehe na kiasi/);
});

test('asking what to do next in an active check preserves the symptom instead of reporting a result', async () => {
  const support = { system: 'wotefy', problem: 'Account login failed', waitingFor: 'check',
    evidenceMediaId: '44', checkInstruction: 'Check that you’re using the intended account, then try again.' };
  for (const question of ['Nifanye nn', 'Sasa nifanye nini?', 'What should I do now?']) {
    const reply = await say(question, { language: 'en', support });
    assert.equal(reply.body, support.checkInstruction);
    assert.deepEqual(reply.memory.support, support);
    assert.equal(reply.handoff, undefined);
  }
});

test('connected without internet after guest payment checks the transaction, then the affected devices', async () => {
  const beforePayment = await say('Kitu kingine Leo refreshing imefanyika lakin still kwangu wateja wako connected without internet');
  assert.match(beforePayment.body,/imejiunga na Wi-Fi.*simu nyingine/s);
  assert.equal(beforePayment.handoff,undefined);
  const report = 'Mteja amelipia automatic lakin hapat mtandao kabisa kwenye simu yake ameandikiwa connected without internet';
  const paid = await say(report,beforePayment.memory);
  assert.match(paid.body,/imejiunga na Wi-Fi.*muamala.*kabla ya kulipa tena.*yanasubiri au yamekamilika/s);
  assert.equal(paid.handoff,undefined);
  const system = await say('Wotefy',paid.memory);
  assert.match(system.body,/muamala.*yanasubiri au yamekamilika/s);
  assert.equal(system.memory.support.system,'wotefy');
  const completed = await say('Malipo yamekamilika',system.memory);
  assert.match(completed.body,/simu nyingine/);
  assert.equal(completed.memory.support.paymentStatus,'Completed');
  assert.equal(completed.handoff,undefined);
  const otherDevices = await say('Simu zote',completed.memory);
  assert.match(otherDevices.body,/WAN.*router|router.*WAN/);
  const extended = await say('Simu zote zimeunganishwa bila intaneti',completed.memory);
  assert.match(extended.body,/WAN.*router|router.*WAN/);
  assert.equal(extended.memory.support.paymentStatus,'Completed');
  const oneDevice = await say('Simu moja tu',completed.memory);
  assert.match(oneDevice.body,/portal.*Active.*uingie tena/);
  const pending = await say('Pending',system.memory);
  assert.match(pending.body,/tarehe na kiasi/);
  assert.equal(pending.memory.dashboardQuestion,'pending_payment_details');
  const caseReview = await say('Tarehe 3 Dec 2026, TZS 2500',pending.memory);
  assert.equal(caseReview.supportAlert,'payment_review');
  assert.equal(caseReview.memory.lastSupport.problem,system.memory.support.problem);
  assert.equal(caseReview.memory.lastSupport.system,'wotefy');
  const album = await customerTurn(client,chat(system.memory),'[WhatsApp album]\n[WhatsApp image]\n[WhatsApp image]',[],false,
    {count:2, images:[{base64:'',mimetype:'image/png',mediaId:'91'}]});
  assert.equal(album.handoff,true);
  assert.equal(album.memory.lastSupport.evidenceMediaId,'91');
  assert.match(album.memory.lastSupport.checkResult,/ametuma picha/);
  assert.doesNotMatch(album.memory.lastSupport.checkResult,/WhatsApp album|WhatsApp image/);
  const english = await say('A guest paid for LubFy Wi-Fi but the phone is connected without internet', {language:'en'});
  assert.match(english.body,/joined Wi-Fi.*check the payment status/s);
  assert.equal(english.memory.support.system,'lubfy');
});

test('a short acknowledgement after an unreadable screenshot asks for the page title', async () => {
  const memory = {language:'sw',support:{system:'wotefy',waitingFor:'problem',evidenceMediaId:'44'}};
  const oldPrompt = 'Nimepokea picha. Unaweza kuniandikia ujumbe unaoonekana au kueleza hatua inayokwama?';
  const reply = await say('Eeh',memory,[{direction:'outbound',body:oldPrompt}]);
  assert.match(reply.body,/jina la ukurasa au kitufe/);
  assert.deepEqual(reply.memory.support,memory.support);
  assert.equal(reply.handoff,undefined);
  const restored = await say('Eeh', {}, [{direction:'inbound',body:'[WhatsApp image]'}, {direction:'outbound',body:oldPrompt}]);
  assert.match(restored.body,/jina la ukurasa au kitufe/);
  assert.doesNotMatch((await say('Eeh', {}, [{direction:'inbound',body:'Bei ya waya'}, {direction:'outbound',body:oldPrompt}])).body,
    /jina la ukurasa au kitufe/);
});

test('a brief correction recovers a pending package-edit question from the chat', async () => {
  const history = [
    {direction:'inbound',body:'Natumia wotefy je naweza kubadir vifurushi'},
    {direction:'inbound',body:'Nataka unielekeze namna ya kubadili kifurushi mfano nilikuwa natumia masaa12 bila kikomo sasa nataka niweke masaa 24 bila kikomo'},
    {direction:'outbound',body:'Unaona ujumbe gani kwenye skrini unapojaribu?'},
    {direction:'inbound',body:'Duh'},
  ];
  const memory = {language:'sw',systemInUse:'wotefy'};
  const reply = await say('Mbona huelewi 😅',memory,history);
  assert.match(reply.body,/Packages.*saa 24/s);
  assert.equal(reply.handoff,undefined);
  const restated = await say('Mbona huelewi nataka unielekeze namna ya kubadili kifurushi', { language: 'sw' }, history);
  assert.match(restated.body,/Edit package.*saa 24.*Data limit type.*Unlimited/s);
  const denied = await say('Sijakuuliza bei ya waya',memory,history);
  assert.doesNotMatch(denied.body,/Packages.*saa 24/s);
});

test('a payment gateway follow-up distinguishes where revenue goes from the withdrawal fee', async () => {
  const memory = {language:'sw', systemInUse:'wotefy'};
  const gateway = await say('Duuu kwanin maan ya payment gateway', memory);
  const destination = await say('Sio kwamb mtu anlipia online  el inaibgia kwenye  mpesa yngu moj kwamoj haip wotefy',
    gateway.memory, [{direction:'outbound',body:gateway.body}]);
  assert.match(destination.body, /gateway.*WoteFy.*wallet.*akaunti ya mtoa huduma/);
  assert.equal(destination.memory.support, undefined);
  const provider = await say('Gateway yangu mwenyewe', destination.memory);
  assert.match(provider.body, /mtoa huduma.*Settlements.*Payouts/);
  assert.doesNotMatch(provider.body, /TZS|stock|VPN/);
  const platform = await say('Natumia ya WoteFy', destination.memory);
  assert.match(platform.body, /WoteFy.*Withdrawals → Available/);
  assert.match((await say('Nataka niingie wapi kuangalia salio?', destination.memory)).body, /Withdrawals → Available/);
  const withdrawal = await say('Makato wakt wa kuto el wankt wankt  3000', destination.memory,
    [{direction:'outbound',body:destination.body}]);
  assert.match(withdrawal.body, /Withdrawals.*You receive.*Fee.*Total from wallet/);
  assert.doesNotMatch(withdrawal.body, /3000|3,000/);
  assert.equal(withdrawal.handoff, undefined);
  const source = await say('Hiyo 3000 inakatwa kwenye salio au M-Pesa?', withdrawal.memory);
  assert.match(source.body, /You receive.*Total from wallet.*pamoja na ada/);
  assert.doesNotMatch(source.body, /kiasi kinachobaki|3000|3,000/);
  const example = await say('Nikiandika 20,000 nitapokea ngapi?', withdrawal.memory);
  assert.match(example.body, /TZS 20,000.*You receive.*Total from wallet/);
  const min = await say('Na minimum ya kutoa ni kiasi gani?', withdrawal.memory);
  assert.match(min.body, /Withdrawals.*Minimum request/);
  assert.doesNotMatch(min.body, /TZS/);
  const english = await say('How much is the fee for withdrawing from the wallet?', {language:'en',systemInUse:'lubfy'});
  assert.match(english.body, /LubFy.*Wallet.*transaction fee/);
  const lubfy = await say('What is the minimum?', english.memory);
  assert.match(lubfy.body, /LubFy.*minimum shown on the form/);
  const hardware = await say('Ada ya installation ya EAP 650?', withdrawal.memory);
  assert.doesNotMatch(hardware.body, /Total from wallet/);
  const unknown = await say('Nikiamua kutoa salio, ada ni kiasi gani?');
  assert.match(unknown.body, /WoteFy au LubFy/);
  const named = await say('Natumia LubFy mkuu', unknown.memory, [{direction:'outbound',body:unknown.body}]);
  assert.match(named.body, /LubFy.*Wallet.*Ada ya Muamala/);
  const fault = await say('WoteFy nimetoa pesa lakini bado sijapokea M-Pesa, muamala umekwama', memory);
  assert.doesNotMatch(fault.body, /Total from wallet|gateway na mipangilio/);
  for (const report of [
    'WoteFy nimetoa pesa lakini bado sijapokea M-Pesa, muamala uko Pending',
    'Nilitoa salio jana lakini sijapokea',
  ]) {
    const pending = await say(report, withdrawal.memory);
    assert.match(pending.body, /Withdrawals.*Tarehe.*Kiasi/);
    assert.equal(pending.memory.dashboardQuestion, 'pending_withdrawal_details');
  }
  const delayed = await say('I have withdrawn money on LubFy but it is still Pending', {language:'en'});
  assert.match(delayed.body, /withdrawal history under.*Wallet.*Date.*Amount/);
  assert.equal(delayed.memory.dashboardQuestion, 'pending_withdrawal_details');
});

test('a request to get wallet funds distinguishes a new payout from an unresolved request', async () => {
  const question = 'Pesa za wallet yangu nazipataje';
  const fresh = await say(question,{language:'sw',system:'wotefy'});
  assert.match(fresh.body,/Withdrawals → Request payout.*Fee.*Total from wallet/);
  assert.equal(fresh.handoff,undefined);
  const memory = {language:'sw',system:'wotefy',dashboardQuestion:'pending_withdrawal_details',
    withdrawalReportedStatus:'Pending',withdrawalEvidenceMediaId:'44'};
  const pending = await say(question,memory);
  assert.match(pending.body,/Sales → Withdrawals.*Pending.*kabla ya kuwasilisha jingine/);
  assert.doesNotMatch(pending.body,/Submit request/);
  assert.equal(pending.memory.withdrawalEvidenceMediaId,'44');
  assert.equal(pending.memory.withdrawalReportedStatus,'Pending');
  const history = [
    {direction:'inbound',body:'Kwanini binapotaka kutoa pesa kwenye wallet yangu inaniambia pending ??'},
    {direction:'outbound',body:'Fungua Withdrawals ili kuangalia ombi.'},
    {direction:'inbound',body:'Hiyo withdrawals ipo sehemu gani?'},
    {direction:'outbound',body:'Kwenye menyu ya dashboard nenda Sales → Withdrawals.'},
  ];
  const remembered = await say(question,{language:'sw',system:'wotefy'},history);
  assert.match(remembered.body,/chagua ombi lako kwenye historia.*ikiwa bado linaonyesha \*Pending\*/i);
  assert.equal(remembered.memory.dashboardQuestion,'pending_withdrawal_details');
  assert.equal(remembered.memory.withdrawalReportedStatus,'Pending');
  const arrived = await say('Pesa zimeingia',remembered.memory);
  assert.match(arrived.body,/fedha zimefika|pesa zimefika/);
  const settled = await say('How can I get my funds out of my WoteFy wallet?',{language:'en',system:'wotefy'},[
    ...history,{direction:'inbound',body:'Pesa zimeingia'},
  ]);
  assert.match(settled.body,/Withdrawals → Request payout/);
  const unknown = await say(question);
  assert.match(unknown.body,/WoteFy au LubFy/);
  const lubfy = await say('LubFy',unknown.memory);
  assert.match(lubfy.body,/LubFy.*Wallet.*Ada ya Muamala/);
  assert.doesNotMatch((await say('How do I get money into my LubFy wallet?')).body,/Review the transaction fee and wallet debit/);
});

test('an unauthorized wallet transaction interrupts routine withdrawal and support flows', async () => {
  const memory = {language:'sw',support:{system:'wotefy',problem:'Portal haifunguki',waitingFor:'check'},
    supportUpdate:{status:'details'},diagnosticRequest:{id:'old'}};
  const report = await say('Habari LubFy\nNinaripoti muamala ambao sikufanya mimi\nTarehe: 22 Nov 2026\nKiasi: TZS 23,000 (Receive 20,000 + Fees 3,000)\nHali: Pending\nSikutoa hiyo pesa. My password is password-fixture',memory);
  assert.equal(report.supportAlert,'payment_dispute');
  assert.equal(report.handoff,true);
  assert.equal(report.stage,undefined);
  assert.equal(report.memory.lastSupport.system,'lubfy');
  assert.match(report.memory.lastSupport.checkResult,/22 Nov 2026.*TZS 23,000.*Pending/);
  assert.doesNotMatch(JSON.stringify(report.memory.lastSupport),/password-fixture/);
  assert.equal(report.memory.support,undefined);
  assert.equal(report.memory.diagnosticRequest,undefined);
  assert.doesNotMatch(report.body,/chagua kutoa|imerudishwa/);
  const english = await say('There is a withdrawal on my WoteFy wallet. I did not authorize this transaction.',{language:'en'});
  assert.equal(english.supportAlert,'payment_dispute');
  assert.match(english.body,/payments team.*official channel/);
  const how = await say('Jinsi ya kutoa pesa kwenye mfumo nafanyaje', {});
  assert.match(how.body,/Unatumia WoteFy au LubFy/);
  const wotefy = await say('Sijui jinsi yakutoa pesa yangu kwenye mfumo huu wa wotefy naomba msaada please', how.memory);
  assert.match(wotefy.body,/Withdrawals.*Request payout.*Mobile money.*Fee.*Submit request/);
  assert.equal(wotefy.handoff,undefined);
  const named = await say('WoteFy', how.memory);
  assert.match(named.body,/Request payout.*Submit request/);
  const direct = await say('Nitoaje fedha kwenye LubFy?');
  assert.match(direct.body,/Wallet.*Ingiza kiasi.*Ada ya Muamala.*historia/);
  const fee = await say('Ada ya kutoa pesa ni kiasi gani kwa WoteFy?');
  assert.match(fee.body,/You receive.*Fee.*Total from wallet/);
  assert.doesNotMatch(fee.body,/Submit request/);
  for (const text of ['Sikutuma risiti ya malipo bado', 'What if I see an unauthorized withdrawal?', 'Ada ya kutoa pesa ni kiasi gani kwa LubFy?']) {
    assert.notEqual((await say(text,{})).supportAlert,'payment_dispute');
  }
});

test('wallet discrepancy guidance diagnoses the balance before gathering payment review evidence', async () => {
  const missing = await say('Boss Hadi Leo Hela Zangu hazionekani kwenye dashboard', {systemInUse:'wotefy'});
  assert.match(missing.body, /Withdrawals.*Available/s);
  assert.match(missing.body, /muamala mmoja au kwenye salio la jumla/);
  assert.notEqual((await say('Vifaa havionekani kwenye dashboard')).memory.paymentHelp?.kind, 'balance');
  const report = 'Mbona kama Balancy yangu haiko sawa? Unadhani nini shida?';
  const unknown = await say(report);
  assert.match(unknown.body, /Salio.*WoteFy au LubFy/);
  assert.equal(unknown.memory.paymentHelp.kind, 'balance');
  const lubfy = await say('LubFy', unknown.memory);
  assert.match(lubfy.body, /LubFy.*Withdraw.*Transactions/);
  assert.match(lubfy.body, /muamala mmoja au kwenye salio la jumla/);
  assert.equal(lubfy.handoff, undefined);
  const one = await say('Ni muamala mmoja', lubfy.memory);
  assert.equal(one.memory.dashboardQuestion, 'pending_balance_details');
  assert.match(one.body, /tarehe na kiasi.*PIN na OTP/);
  const transaction = await say('2026-12-01, TZS 20,000', one.memory);
  assert.equal(transaction.supportAlert, 'payment_review');
  assert.match(transaction.memory.lastSupport.problem, /tofauti ya salio/);
  assert.doesNotMatch(transaction.memory.lastSupport.problem, /Pending/);
  assert.equal(transaction.memory.lastSupport.system, 'lubfy');
  const wotefy = await say('My wallet balance does not add up', { language: 'en', systemInUse: 'wotefy' });
  assert.match(wotefy.body, /WoteFy.*Withdrawals.*Available/);
  const totals = await say('The overall balance', wotefy.memory);
  assert.equal(totals.memory.dashboardQuestion, 'pending_balance_overview');
  const balance = await say('Shown balance TZS 12,000; expected balance TZS 15,000. OTP 123456', totals.memory);
  assert.equal(balance.supportAlert, 'payment_review');
  assert.match(balance.memory.lastSupport.checkResult, /12,000.*15,000/);
  assert.doesNotMatch(balance.memory.lastSupport.checkResult, /123456/);
  const unauthorized = await say('My wallet balance is wrong. I did not authorize this withdrawal.', lubfy.memory);
  assert.equal(unauthorized.supportAlert, 'payment_dispute');
});

test('a balance comparison keeps the reported amounts and waits only for a missing platform', async () => {
  const { reportedBalanceComparison } = await import('../dist/payment-help.js');
  const report = 'Jana kwenye akaunt yangu kulikuwa na 20500,ila Leo nimekuta 19500';
  const followUp = 'buku yangu imeenda wapi';
  assert.deepEqual(reportedBalanceComparison(report),{previous:20500,current:19500,currency:undefined});
  assert.deepEqual(reportedBalanceComparison('Yesterday my wallet showed USD 20.50. Today it shows USD 19.75. OTP 123456'),
    {previous:20.5,current:19.75,currency:'USD'});
  assert.equal(reportedBalanceComparison('Jana salio TZS 20,500, leo USD 19'),undefined);
  assert.equal(reportedBalanceComparison('Jana niliuliza bei ya router 20500, leo salio ni 19500'),undefined);
  assert.equal(reportedBalanceComparison('Jana M-Pesa ilikuwa na 20500, leo akaunti ina 19500'),undefined);
  const first = await say(report);
  assert.match(first.body,/20,500.*19,500.*1,000.*WoteFy au LubFy/);
  assert.doesNotMatch(first.body,/TZS|Nimepeleka/);
  assert.equal(first.handoff,undefined);
  const repeat = await say(followUp,first.memory);
  assert.equal(repeat.body,first.body);
  const recovered = await say(followUp,{},[
    {direction:'inbound',body:report},
    {direction:'outbound',body:'Unaweza kufafanua?'},
    {direction:'inbound',body:followUp},
    {direction:'outbound',body:'Niambie unauliza nini?'},
  ]);
  assert.equal(recovered.body,first.body);
  const submitted = await say('LubFy',repeat.memory);
  assert.equal(submitted.handoff,true);
  assert.equal(submitted.supportAlert,'payment_review');
  assert.equal(submitted.memory.lastSupport.system,'lubfy');
  assert.match(submitted.memory.lastSupport.checkResult,/20,500.*19,500.*1,000/);
  const after = await say(followUp,submitted.memory);
  assert.match(after.body,/Timu tayari ina kiasi/);
  assert.equal(after.handoff,undefined);
  const english = await say('Yesterday my wallet showed USD 20.50. Today it shows USD 19.75. OTP 123456',
    {preferredLanguage:'en',systemInUse:'wotefy'});
  assert.match(english.body,/difference of USD 0\.75/);
  assert.doesNotMatch(english.memory.lastSupport.checkResult,/123456/);
});

test('a short Pending reply during a portal check clarifies the screen and follows either answer', async () => {
  const support = { problem: 'Inachelewa kufunguka portal kwa mteja tatizo nini', system: 'wotefy', waitingFor: 'check', evidenceMediaId: '44' };
  const first = await say('Pending naona', { language: 'sw', support });
  assert.match(first.body, /Pending.*muamala wa malipo.*portal kabla mteja hajalipa/);
  assert.equal(first.memory.dashboardQuestion, 'pending_status_screen');
  assert.equal(first.handoff, undefined);
  assert.deepEqual(first.memory.support, support);
  const earlier = [
    { direction: 'inbound', body: support.problem },
    { direction: 'outbound', body: 'Je, unaona nini kwenye skrini kwa sasa?' },
  ];
  for (const message of ['Pending naona', 'Bado inaonyesha Pending']) {
    const recovered = await say(message, { systemInUse: 'wotefy' }, earlier);
    assert.equal(recovered.memory.dashboardQuestion, 'pending_status_screen');
    assert.equal(recovered.memory.support.problem, support.problem);
    assert.equal(recovered.handoff, undefined);
    assert.match((await say('Kwenye portal', recovered.memory)).body, /browser/);
    assert.match((await say('Muamala wa malipo', recovered.memory)).body, /historia ya malipo/);
  }
  const changed = await say('Pending naona', {}, [...earlier,
    { direction: 'inbound', body: 'Nataka kutoa pesa kwenye mfumo mbona inakawia kutoka' },
    { direction: 'outbound', body: 'Unaona hali gani kwenye ombi la kutoa sasa?' },
  ]);
  assert.notEqual(changed.memory.dashboardQuestion, 'pending_status_screen');
  const screen = await say('Kwenye portal', first.memory);
  assert.match(screen.body, /Settings.*browser/);
  assert.equal(screen.memory.dashboardQuestion, undefined);
  assert.equal(screen.memory.support.evidenceMediaId, '44');
  const payment = await say('Muamala wa malipo', first.memory);
  assert.match(payment.body, /historia ya malipo.*Tarehe.*Kiasi/);
  assert.equal(payment.memory.dashboardQuestion, 'pending_payment_details');
  const repeated = await say('Pending', payment.memory);
  assert.equal(repeated.memory.dashboardQuestion, 'pending_payment_details');
  const details = await say('Tarehe 22 Nov 2026, Kiasi TZS 20,000', repeated.memory);
  assert.equal(details.supportAlert, 'payment_review');
  assert.equal(details.memory.lastSupport.system, 'wotefy');
  const english = await say('It says pending', { language: 'en', support });
  assert.match(english.body, /transaction.*portal before the customer pays/);
});

test('a delayed withdrawal keeps its meaning through a correction and an uncaptained screenshot', async () => {
  const first = await say('Nataka kutoa pesa kwenye mfumo mbona inakawia kutoka');
  assert.match(first.body, /historia ya kutoa pesa/);
  assert.equal(first.memory.dashboardQuestion, 'pending_withdrawal_details');
  let pending = await say('Ujumbe upo PENDING', first.memory);
  pending = await say('Wotefy', pending.memory);
  assert.match(pending.body, /Withdrawals.*Tarehe.*Kiasi/);
  const corrected = await say('Sio kulipia wifi..nataka kutoa pesa yangu niliopata kutoka kwa wateja', pending.memory);
  assert.match(corrected.body, /Withdrawals/);
  assert.equal(corrected.handoff, undefined);
  const photo = { count: 1, images: [{ mediaId: '44', base64: '', mimetype: 'image/png' }] };
  const screenshot = await customerTurn(client, chat(corrected.memory), '[WhatsApp image]', [], false, photo);
  assert.match(screenshot.body, /picha ya ombi la kutoa pesa.*tarehe na kiasi/);
  assert.equal(screenshot.memory.withdrawalEvidenceMediaId, '44');
  const newerPhoto = { count: 1, images: [{ mediaId: '45', base64: '', mimetype: 'image/png' }] };
  const caption = await customerTurn(client, chat(screenshot.memory), 'Ela yangu ip pending mbn', [], false, newerPhoto);
  assert.match(caption.body, /picha ya ombi la kutoa pesa.*tarehe na kiasi/);
  assert.equal(caption.memory.dashboardQuestion, 'pending_withdrawal_details');
  const review = await say('22 Nov 2026, TZS 20,000', caption.memory);
  assert.equal(review.supportAlert, 'payment_review');
  assert.equal(review.memory.lastSupport.evidenceMediaId, '45');
  assert.equal(review.memory.lastSupport.system, 'wotefy');
  assert.match(review.memory.lastSupport.checkResult, /22 Nov 2026.*TZS 20,000/);
  assert.equal(review.memory.withdrawalEvidenceMediaId, undefined);
  const english = await say('My withdrawal from LubFy is taking too long', { language: 'en' });
  assert.match(english.body, /withdrawal history under \*Wallet\*/);
});

test('when a customer points to a saved withdrawal photo, staff gets the evidence even if OCR cannot read it', async () => {
  const memory = {language:'sw',system:'wotefy',dashboardQuestion:'pending_withdrawal_details',withdrawalEvidenceMediaId:'45'};
  const review = await say('Tarehe ipo hapo kwenye picha', memory);
  assert.match(review.body, /Nimepeleka picha kwa timu ili ihakiki tarehe na kiasi/);
  assert.equal(review.supportAlert,'payment_review');
  assert.equal(review.memory.lastSupport.evidenceMediaId,'45');
  assert.equal(review.memory.lastSupport.checkResult,undefined);
  const duplicate = await say('Kiasi kipo kwenye picha', {...review.memory,handoffPending:true});
  assert.match(duplicate.body,/Timu tayari ina picha hiyo/);
  assert.equal(duplicate.supportAlert,undefined);
});

test('voucher earnings guidance and payout evidence stay in their respective withdrawal paths', async () => {
  const earnings = await say('Unaweza nielekeza jinsi ya kujitoa Hela mteja alolipia vocha mtandaon', {language:'sw',systemInUse:'wotefy'});
  assert.match(earnings.body,/Withdrawals.*Request payout/);
  assert.equal(earnings.handoff,undefined);
  assert.equal(earnings.memory.paymentHelp.kind,'withdrawal');
  const restated = await say('Kunamteja kalipia mtandaoni Leo Sasa nalishindwa namna ya kuitoa iyo ela', earnings.memory);
  assert.match(restated.body,/Withdrawals.*Request payout/);
  assert.equal(restated.handoff,undefined);
  const report = 'Nimetoa pesa imekaa pending muda mrefu sana. Sikuanza na country code, niliandika 0712345678. Nataka pesa irudi kwa wallet';
  const initial = await say(report,{language:'sw',systemInUse:'wotefy'});
  assert.equal(initial.memory.dashboardQuestion,'pending_withdrawal_details');
  assert.equal(initial.memory.withdrawalDestinationConcern,true);
  assert.equal(initial.memory.withdrawalReportedStatus,'Pending');
  let turn = initial;
  for (const follow of ['Ndiyo pesa imekatwa','Hakuna  sms yeyote']) {
    turn = await say(follow,turn.memory);
    assert.match(turn.body,/historia ya kutoa pesa.*tarehe na kiasi/);
    assert.equal(turn.memory.dashboardQuestion,'pending_withdrawal_details');
    assert.equal(turn.memory.withdrawalDestinationConcern,true);
    assert.equal(turn.handoff,undefined);
  }
  const review = await say('Tarehe 3 Dec 2026, TZS 2500',turn.memory);
  assert.equal(review.supportAlert,'payment_review');
  assert.equal(review.memory.lastSupport.paymentKind,'withdrawal');
  assert.match(review.memory.lastSupport.problem,/msimbo wa nchi/);
  assert.match(review.memory.lastSupport.checkResult,/Hali Pending/);
  assert.match(review.memory.lastSupport.checkResult,/Salio limekatwa.*Mteja hajapokea SMS/);
  assert.doesNotMatch(JSON.stringify(review.memory.lastSupport),/0712345678/);
  const recovered = await say('Hakuna sms yeyote',{language:'sw',system:'wotefy'}, [
    {direction:'inbound',body:report},{direction:'outbound',body:'Fungua Withdrawals'},
    {direction:'inbound',body:'Ndiyo pesa imekatwa'},{direction:'outbound',body:'Je, unaona reference kwenye SMS?'}]);
  assert.equal(recovered.memory.withdrawalDestinationConcern,true);
  assert.equal(recovered.memory.dashboardQuestion,'pending_withdrawal_details');
});

test('a readable withdrawal screenshot contributes its own requested amount and date to support',
  { skip: spawnSync('tesseract', ['--version']).status !== 0 }, async () => {
    const memory = {language:'sw',system:'wotefy',dashboardQuestion:'pending_withdrawal_details'};
    const screenshot = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320">
      <rect width="800" height="320" fill="white"/><g font-family="sans-serif" font-size="46">
      <text x="40" y="65">HISTORY</text><text x="40" y="135">TZS 150,000</text>
      <text x="40" y="205">Platform fee: TZS 2,000</text><text x="40" y="275">2026-12-01 19:30</text></g></svg>`)).png().toBuffer();
    const photo = {mediaId:'45',base64:screenshot.toString('base64'),mimetype:'image/png'};
    const reviewed = await customerTurn(client,chat(memory),'[WhatsApp image]',[],false,photo);
    assert.match(reviewed.body,/Nimesoma tarehe na kiasi kwenye picha/);
    assert.equal(reviewed.supportAlert,'payment_review');
    assert.equal(reviewed.memory.lastSupport.checkResult,'Tarehe 2026-12-01 · Kiasi TZS 150,000');
    assert.equal(reviewed.memory.lastSupport.evidenceMediaId,'45');
    const twoRows = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="470">
      <rect width="800" height="470" fill="white"/><g font-family="sans-serif" font-size="37">
      <text x="35" y="50">HISTORY</text><text x="35" y="100">TZS 150,000</text>
      <text x="35" y="150">Platform fee: TZS 2,000</text>
      <text x="35" y="200">PENDING</text><text x="35" y="250">2026-12-01 19:30</text>
      <text x="35" y="300">TZS 40,000</text><text x="35" y="350">COMPLETED</text>
      <text x="35" y="400">2026-11-28 12:10</text></g></svg>`)).png().toBuffer();
    const saved = {...photo,base64:twoRows.toString('base64')};
    const ambiguous = await customerTurn(client,chat(memory),'[WhatsApp image]',[],false,saved);
    assert.equal(ambiguous.handoff,undefined);
    assert.equal(ambiguous.memory.withdrawalEvidenceMediaId,'45');
    const selected = await customerTurn(client,chat(ambiguous.memory),'Iko pending mda mrefu',[],false,saved);
    assert.equal(selected.supportAlert,'payment_review');
    assert.equal(selected.memory.lastSupport.checkResult,'Tarehe 2026-12-01 · Kiasi TZS 150,000 · Hali Pending');
    assert.equal(selected.memory.lastSupport.evidenceMediaId,'45');
  });

test('LubFy withdrawal spelling variants stay in payout support and language choices keep the case', async () => {
  const memory = {language:'en',support:{system:'lubfy',waitingFor:'problem'}};
  const report = await say('Samahani nimejalib kutoa hera kweny akount yang ya lubfy lakin bas sijaona muhama wa pesa kuingia kweny akount yang',memory);
  assert.match(report.body,/Wallet/);
  assert.equal(report.memory.dashboardQuestion,'pending_withdrawal_details');
  const follow = await say('Nmtoa pesa kweny akount yang ya lubfy ni Kama nusu sawa adi Sasa lakini sijaona pesa',report.memory);
  assert.match(follow.body,/Wallet/);
  const clarification = await say('Ko nifafanue kivip apo Sasa mkuuu mbna Kama maerekez yanaelewka',follow.memory);
  assert.equal(clarification.memory.dashboardQuestion,'pending_withdrawal_details');
  assert.match(clarification.body,/Wallet/);
  assert.match((await say('Nmtoa pesa lakin bad sijaona era kweny sim yang',clarification.memory)).body,/Wallet/);
  const swahili = await say('Kiswahili basi',memory);
  assert.equal(swahili.memory.preferredLanguage,'sw');
  assert.deepEqual(swahili.memory.support,memory.support);
  assert.equal(swahili.handoff,undefined);
});

test('abbreviated payout reports and pending delay questions retain the withdrawal context', async () => {
  const report = 'Nmetoa ela lakn mda bdo haijafika';
  const first = await say(report,{language:'en',systemInUse:'wotefy'});
  assert.match(first.body,/Withdrawals.*Tarehe.*Kiasi/);
  assert.equal(first.memory.dashboardQuestion,'pending_withdrawal_details');
  const history = [{direction:'inbound',body:report},{direction:'inbound',body:'[WhatsApp image]'}];
  const pending = await say('Iko pending mda mrefu',{language:'en',system:'wotefy'},history);
  assert.equal(pending.memory.withdrawalReportedStatus,'Pending');
  const why = await say('Shida nin',pending.memory);
  assert.match(why.body,/Pending.*chanzo cha kuchelewa.*tarehe na kiasi/);
  assert.equal(why.memory.withdrawalReportedStatus,'Pending');
  assert.equal(why.handoff,undefined);
  assert.equal(why.memory.support,undefined);
  const older = await say('Shida nin',{language:'sw',system:'wotefy'},
    [...history,{direction:'inbound',body:'Iko pending mda mrefu'}]);
  assert.match(older.body,/Pending.*chanzo cha kuchelewa/);
  const ordinary = await say('Shida nin',{language:'sw',system:'wotefy'});
  assert.doesNotMatch(ordinary.body,/Withdrawals|ombi bado/i);
});

test('withdrawal timing checks the request status and retains a completed payout that did not arrive', async () => {
  const start = await say('nimefanya withdraw, naweza kupata mchana huu, niko na kipengele hapa, nilijua ni auto chap.',
    { language: 'sw', systemInUse: 'lubfy' });
  assert.match(start.body, /Sina muda uliothibitishwa.*Wallet.*Pending.*Completed/);
  assert.equal(start.memory.dashboardQuestion, 'pending_withdrawal_details');
  assert.equal(start.handoff, undefined);
  const pending = await say('Inaonyesha Pending', start.memory);
  assert.match(pending.body, /Wallet.*Tarehe.*Kiasi/);
  assert.equal(pending.memory.withdrawalReportedStatus, 'Pending');
  const statusOnly = await say('It shows Completed', { ...start.memory, language: 'en' });
  assert.match(statusOnly.body, /Completed.*Are the funds visible/);
  assert.equal(statusOnly.memory.withdrawalReportedStatus, 'Completed');
  const missing = await say('I haven’t received it', statusOnly.memory);
  assert.equal(missing.memory.withdrawalReportedStatus, 'CompletedNotReceived');
  const completed = await say('It shows Completed but I haven’t received it', { ...start.memory, language: 'en' });
  assert.match(completed.body, /Completed.*funds haven’t arrived.*date and amount/);
  assert.equal(completed.memory.withdrawalReportedStatus, 'CompletedNotReceived');
  assert.equal(completed.handoff, undefined);
  const review = await say('2026-12-01, TZS 20,000', completed.memory);
  assert.equal(review.supportAlert, 'payment_review');
  assert.match(review.memory.lastSupport.problem, /Completed.*not arrived/);
  assert.match(review.memory.lastSupport.checkResult, /2026-12-01.*TZS 20,000.*Completed/);
  assert.equal(review.memory.withdrawalReportedStatus, undefined);
  const english = await say('I requested a withdrawal earlier. Will it arrive tonight?',
    { language: 'en', systemInUse: 'wotefy' });
  assert.match(english.body, /can’t confirm.*Withdrawals.*Pending.*Completed/);
  const future = await say('If I withdraw later, will it arrive tonight?', { language: 'en' });
  assert.doesNotMatch(future.body, /select the request/);
});

test('informal questions about payout delays explain the process and keep the withdrawal context', async () => {
  const message = 'kwann kutoa ela kweny mfumo kuj kwny lain inachelew saan kufk';
  const report = await say(message);
  assert.match(report.body, /kusubiri ukaguzi.*mtoa huduma.*Pending.*Completed/);
  assert.equal(report.memory.dashboardQuestion, 'pending_withdrawal_details');
  assert.equal(report.handoff, undefined);
  const seen = 'ipo pending ni mda mrefu sasa';
  const pending = await say(seen, report.memory);
  assert.match(pending.body, /Pending.*Tarehe.*Kiasi/);
  assert.equal(pending.memory.withdrawalReportedStatus, 'Pending');
  const recovered = await say(seen, {}, [
    { direction: 'inbound', body: message },
    { direction: 'outbound', body: 'Ni hatua ipi inakwama?' },
  ]);
  assert.equal(recovered.memory.dashboardQuestion, 'pending_withdrawal_details');
  assert.equal(recovered.memory.withdrawalReportedStatus, 'Pending');
  const urgent = await say('natak itoke halk', pending.memory);
  assert.match(urgent.body, /unahitaji fedha hizo haraka.*tuma tarehe na kiasi/);
  assert.equal(urgent.memory.withdrawalReportedStatus, 'Pending');
  const recoveredUrgency = await say('natak itoke halk', {}, [
    { direction: 'inbound', body: message },
    { direction: 'inbound', body: seen },
  ]);
  assert.equal(recoveredUrgency.memory.withdrawalReportedStatus, 'Pending');
  const platform = await say('LubFy', report.memory);
  assert.match(platform.body, /Wallet.*Pending.*Tarehe.*Kiasi/);
  const review = await say('2026-12-02, TZS 20,000', platform.memory);
  assert.equal(review.supportAlert, 'payment_review');
  assert.equal(review.memory.lastSupport.system, 'lubfy');
  const wotefy = await say('Why is my payout taking too long to reach my mobile money account?', { language: 'en', systemInUse: 'wotefy' });
  assert.match(wotefy.body, /wait for review.*payment provider.*Withdrawals.*Pending/);
  const guest = await say('Why is the voucher checkout payment taking too long?', { language: 'en' });
  assert.notEqual(guest.memory.dashboardQuestion, 'pending_withdrawal_details');
});

test('live payout details and later status remain part of the same withdrawal review', async () => {
  const report = 'Nimewithdraw pesa kwenye mfumo ila haijafika kwenye simu yangu na kwenye wallet kiasi kimetoka, msaada tafadhali.';
  const first = await say(report, {systemInUse:'wotefy'});
  const details = 'Tarehe 02.12.2026 kiasi cha Tsh 215,000/=';
  const queued = await say(details, first.memory);
  assert.equal(queued.supportAlert, 'payment_review');
  assert.equal(queued.memory.lastSupport.paymentKind, 'withdrawal');
  assert.match(queued.memory.lastSupport.checkResult, /02\.12\.2026.*Tsh 215,000$/);
  const handoff = { ...queued.memory, handoffPending: true };
  const status = 'Imeandika pending';
  const update = await say(status, handoff);
  assert.match(update.body, /ombi la kutoa pesa.*Pending/);
  assert.match(update.memory.lastSupport.checkResult, /02\.12\.2026.*Tsh 215,000.*Hali Pending/);
  assert.equal(update.notify, true);
  assert.equal((await say(status, update.memory)).notify, undefined);
  const urgency = 'Mimi nahitaji pesa nilo withdraw iingie kwenye account yangu ya Mpesa';
  assert.match((await say(urgency, update.memory)).body, /Ombi lako la kutoa pesa.*muda uliothibitishwa/);
  assert.match((await say('Zimeingia', update.memory)).body, /fedha zimefika/);
  const history = [{direction:'inbound',body:report},{direction:'outbound',body:first.body}];
  assert.equal((await say(details, {systemInUse:'wotefy'}, history)).supportAlert, 'payment_review');
  const recovered = await say(status, {}, [...history,{direction:'inbound',body:details},{direction:'outbound',body:'Unaona ujumbe gani?'}]);
  assert.equal(recovered.memory.dashboardQuestion, 'pending_withdrawal_details');
  assert.doesNotMatch(recovered.body,/Omada/);
});

test('customer-reported resolutions close only the matching support context', async () => {
  const solved = 'Nimetatua tayar Ai wetu 😊';
  const reply = await say(solved);
  assert.match(reply.body, /umepata suluhisho/);
  assert.equal(reply.confirmedSupportCheck, undefined);
  const withCase = await say(solved, { support: { problem: 'Portal haifunguki', system: 'wotefy', waitingFor: 'check' } });
  assert.equal(withCase.confirmedSupportCheck, true);
  assert.equal(withCase.memory.supportUpdate.status, 'resolved');
  assert.equal(withCase.memory.support, undefined);
  const partial = await say('Nimetatua moja ila nyingine bado haifanyi kazi', { support: { problem: 'Portal haifunguki', waitingFor: 'check' } });
  assert.notEqual(partial.memory.supportUpdate?.status, 'resolved');
  const withdrawal = 'Nisaidie nimewithdraw pesa toka saa 1 ila bd azijaingia kwenye cm';
  const sent = await say('Zimeingia', { support: { waitingFor: 'problem' } }, [
    { direction: 'inbound', body: withdrawal }, { direction: 'outbound', body: 'Bado hazijaingia?' },
  ]);
  assert.match(sent.body, /fedha zimefika/);
  assert.equal(sent.memory.lastSupport.problem, withdrawal);
  assert.equal(sent.memory.supportUpdate.status, 'resolved');
  assert.equal(sent.stage, undefined);
  const unrelated = await say('Zimeingia', { support: { problem: 'Portal haifunguki', waitingFor: 'check' } });
  assert.doesNotMatch(unrelated.body, /fedha zimefika/);
  const late = await say('Sema umechelewa kujibu, nilikua nankipengele jana sasa');
  assert.match(late.body, /kuchelewa kwa jibu.*kipengele cha jana/);
});

test('a Pending device screen remains a device check when the customer confirms the plan is active', async () => {
  const screen = supportScreenFromText('Pending\nRetry Portal Forget Delete\nConnected clients');
  assert.equal(screen.screenProblem, 'device_pending');
  assert.equal(supportScreenFromText('Withdrawal Pending\nPayment details\nAmount TZS 20,000'), undefined);
  const image = understoodReply(screen, { language: 'sw' }, sw => sw, '', '44');
  assert.match(image.body, /kifaa kiko.*Pending.*WoteFy au LubFy/);
  const pending = await say('Bado iko pending muda mrefu', image.memory);
  assert.equal(pending.memory.support.waitingFor, 'system');
  assert.match(pending.body, /kifaa bado kiko.*Pending.*WoteFy au LubFy/);
  const known = await say('Wotefy', pending.memory);
  assert.match(known.body, /Devices.*Omada Controller/);
  const active = await say('Hapana iko active nimelipia', known.memory);
  assert.match(active.body, /mpango wako uko \*Active\*.*Devices.*Omada Controller/s);
  assert.equal(active.memory.support.evidenceMediaId, '44');
  assert.equal(active.memory.support.waitingFor, 'check');
  assert.equal(active.stage, undefined);
  assert.equal(active.handoff, undefined);
  for (const text of ['Kwenye Omada kiko online ila WoteFy bado pending', 'Ipo connected kwenye controller', 'Connected']) {
    const comparison = await say(text, active.memory);
    assert.match(comparison.body, /Connected.*WoteFy.*linganisha MAC/);
    assert.equal(comparison.memory.support.evidenceMediaId, '44');
    assert.equal(comparison.handoff, undefined);
    const matched = await say('MAC inalingana, ila bado Pending', comparison.memory);
    assert.equal(matched.supportAlert, 'handoff');
    assert.equal(matched.memory.lastSupport.evidenceMediaId, '44');
    assert.match(matched.memory.lastSupport.checkResult, /MAC inalingana/);
  }
  const missing = await say('Hakionekani kwenye controller kabisa', active.memory);
  assert.match(missing.body, /hakiki.*site ya Omada/);
  assert.equal(missing.handoff, undefined);
  const buttons = await say('Naweza kubonyeza Retry au Forget?', active.memory);
  assert.match(buttons.body, /Devices.*Retry.*Forget.*kukatiza huduma/);
  assert.equal(buttons.handoff, undefined);
  const fixed = await say('Ipo Online kwenye zote sasa', active.memory);
  assert.equal(fixed.confirmedSupportCheck, true);
  assert.equal(fixed.memory.supportUpdate.status, 'resolved');
  const notFixed = await say('Kwenye zote bado haiko online', active.memory);
  assert.notEqual(notFixed.confirmedSupportCheck, true);
  const shopping = await say('Bei ya EAP 650?', active.memory);
  assert.doesNotMatch(shopping.body, /linganisha MAC/);
  const other = await say('My LubFy device still shows Pending', { language: 'en' });
  assert.match(other.body, /LubFy.*model.*Pending/);
});

test('a short Pending reply recovers the device screen from older conversation history', async () => {
  const history = [
    { direction: 'inbound', body: '[WhatsApp image]' },
    { direction: 'outbound', body: 'Nimeiona picha: Skrini inaonyesha kifaa cha mtandao kilicho katika hali ya PENDING, pamoja na vitufe vya Retry, Portal, Reboot, Forget na Delete.' },
  ];
  const restored = await say('Pending', {}, history);
  assert.match(restored.body, /kifaa bado kiko.*Pending.*WoteFy au LubFy/);
  const followups = [...history,
    { direction: 'inbound', body: 'Pending' },
    { direction: 'outbound', body: 'Ni hatua ipi inakwama?' },
    { direction: 'inbound', body: 'Bado iko pending muda mrefu' },
    { direction: 'outbound', body: 'Linapotokea kwenye WoteFy au LubFy?' },
  ];
  const platform = await say('Wotefy', { support: { waitingFor: 'system', problem: 'Bado iko pending muda mrefu' } }, followups);
  assert.match(platform.body, /Devices.*Omada Controller/);
  assert.doesNotMatch(platform.body, /muamala|ukurasa wa malipo/);
  assert.match((await say('Hapana iko active nimelipia', platform.memory)).body, /Active.*Omada Controller/s);
  const payment = await say('Pending', {}, [history[0], { direction: 'outbound', body: 'Picha inaonyesha muamala wa kutoa fedha uko Pending.' }]);
  assert.doesNotMatch(payment.body, /kifaa bado kiko/);
  const changed = await say('Pending', {}, [...history, { direction: 'inbound', body: 'Ninaulizia withdrawal yangu' },
    { direction: 'outbound', body: 'Ombi la kutoa fedha linaonyesha nini?' }]);
  assert.doesNotMatch(changed.body, /kifaa bado kiko/);
});

test('a pending funds caption keeps its payment meaning when an image is attached', async () => {
  const lastSupport = {system:'wotefy',problem:'Swali la gateway'};
  const memory = {language:'sw',lastSupport,handoffPending:true};
  const first = await customerTurn(client,chat(memory),'Ela yangu ip pending mbn',[],false,{count:1});
  assert.match(first.body,/Pending.*pesa uliyoomba kutoa.*malipo/);
  assert.doesNotMatch(first.body,/picha|IP ya router|imefika/);
  assert.equal(first.memory.dashboardQuestion,'pending_payment_type');
  assert.deepEqual(first.memory.lastSupport,lastSupport);
  const payout = await say('Ya kutoa',first.memory);
  assert.match(payout.body,/Withdrawals.*Tarehe.*Kiasi/);
  assert.equal(payout.memory.dashboardQuestion,'pending_withdrawal_details');
  assert.equal(payout.stage,undefined);
  const payment = await say('Malipo ya mteja',first.memory);
  assert.match(payment.body,/historia ya malipo/);
  const details = await say('Tarehe 22 Nov 2026, Kiasi TZS 20,000',payout.memory);
  assert.equal(details.supportAlert,'payment_review');
  assert.equal(details.handoff,true);
  assert.equal(details.memory.lastSupport.system,'wotefy');
  assert.match(details.memory.lastSupport.checkResult,/22 Nov 2026.*TZS 20,000/);
  const lubfy = await say('My LubFy withdrawal is still pending',{language:'en'});
  assert.match(lubfy.body,/withdrawal history under \*Wallet\*/);
  const voucher = await say('I paid for Wi-Fi but my access is still pending',{language:'en',systemInUse:'lubfy'});
  assert.match(voucher.body,/payment status.*pending payment/);
});

test('an expired platform subscription gets renewal steps, distinct from voucher or payment support', async () => {
  const unknown = await say('Jinsi ya kulipia mfumo ukiwa muda umeisha');
  assert.match(unknown.body,/Unatumia WoteFy au LubFy/);
  assert.equal(unknown.memory.dashboardQuestion,'renewal_platform');
  const selected = await say('WoteFy mkuu',unknown.memory);
  assert.match(selected.body,/Your WoteFy plan.*Renew & pay.*Active/);
  const current = {language:'sw',handoffPending:true,lastSupport:{system:'wotefy',problem:'Swali la wallet'}};
  const followup = await say('Yaani nilisha unganishwa kwenye mfumo wa billing system ila muda wake umeisha  nalipaje ?',current);
  assert.match(followup.body,/Your WoteFy plan.*Renew & pay/);
  assert.doesNotMatch(followup.body,/Packages zinazopatikana|TZS/);
  assert.deepEqual(followup.memory.lastSupport,current.lastSupport);
  const wotefy = await say('Jinsi yakulipa na fuata step gani ili niweze kuendelea kutumia huu mfumo wa wotefy');
  assert.match(wotefy.body,/Renew & pay.*checkout/);
  const restored = await say('Jinsi ya kulipia mfumo ukiwa muda umeisha',{},[
    {direction:'inbound',body:'Nataka kutoa pesa kwenye mfumo wa WoteFy'},
  ]);
  assert.match(restored.body,/Renew & pay/);
  assert.match((await say('Muda umeisha nalipaje kwenye mfumo?',restored.memory)).body,/Renew & pay/);
  const lubfy = await say('How do I renew my expired LubFy subscription?',{language:'en'});
  assert.match(lubfy.body,/Billing.*Mobile money.*Wallet/);
  for(const message of ['How do my guests pay for vouchers in WoteFy?', 'I already paid, but my WoteFy subscription still shows expired']) {
    const reply = await say(message,{language:'en'});
    assert.doesNotMatch(reply.body,/Renew & pay/);
  }
});

test('early renewal questions keep the date intent through platform selection and payment follow-ups', async () => {
  const question = 'Kama Nita renew billing yangu kabla ya muda kuisha siku zangu zitasogezwa mbele?';
  const clarification = await say(question);
  assert.match(clarification.body,/WoteFy au LubFy.*siku zilizobaki/);
  assert.equal(clarification.memory.dashboardQuestion,'renewal_timing_platform');
  const selected = await say('Wotefy',clarification.memory);
  assert.match(selected.body,/kipindi kipya kinaanza malipo yakithibitishwa.*Siku zilizobaki.*haziingii/);
  assert.doesNotMatch(selected.body,/Renew & pay|checkout/);
  const follow = 'Nikilipa kabla ya muda nitasogezezwa siku zangu mbele?\nMfano Bado siku 5 na nikaamua kulipa Leo tarehe 3 zitahesabika siku 35 kuisha?';
  const oldHistory = [{direction:'inbound',body:question},{direction:'outbound',body:'Unatumia WoteFy au LubFy?'},
    {direction:'inbound',body:'Wotefy'}, {direction:'outbound',body:'Ingia kwenye akaunti yako ya WoteFy na ufungue *Your WoteFy plan*.'}];
  const recovered = await say(follow,{language:'sw',systemInUse:'lubfy'},oldHistory);
  assert.match(recovered.body,/Kwa WoteFy.*Siku zilizobaki.*haziingii/);
  assert.equal(recovered.memory.dashboardQuestion,undefined);
  assert.equal(recovered.handoff,undefined);
  const translated = await say('If I pay for my LubFy plan before it expires, will the remaining days roll over?', {language:'en'});
  assert.match(translated.body,/LubFy.*when payment is confirmed.*not automatically added/);
  const guest = await say('If a guest pays for a voucher before it expires, do the remaining days roll over?',selected.memory,
    [{direction:'inbound',body:question},{direction:'outbound',body:selected.body}]);
  assert.doesNotMatch(guest.body,/Your WoteFy plan|Siku zilizobaki kwenye mpango wa sasa/);
});

test('a new Wi-Fi access-control question preserves the original reconnect check', async () => {
  const support = {system:'wotefy',waitingFor:'check',
    problem:'Mteja akitoka mbali kidogo na Wi-Fi yangu akirudi inamuomba alipie tena wakati tayari kalipia',
    checkInstruction:'Je, kifurushi kilikuwa Active simu iliporudi?'};
  const lastSupport = {system:'wotefy',problem:'Portal ilikuwa inachelewa'};
  const memory = {language:'sw',support,lastSupport,handoffPending:true};
  const question = 'Naomba mnifahamishe jinsi ya kumblock mtu anae scan wifi kwa mtu mwingine';
  const reply = await say(question,memory);
  assert.match(reply.body,/QR.*portal.*hotspot.*Live clients.*Block/s);
  assert.equal(reply.handoff,undefined);
  assert.deepEqual(reply.memory.support,support);
  assert.deepEqual(reply.memory.lastSupport,lastSupport);
  const history = [{direction:'inbound',body:question},{direction:'outbound',body:reply.body}];
  const qr = await say('Kwa QR',reply.memory,history);
  assert.match(qr.body,/Jaribu QR.*fungua tovuti.*vocha au malipo/s);
  assert.deepEqual(qr.memory.support,support);
  const tether = await say('Kupitia hotspot ya simu',reply.memory,history);
  assert.match(tether.body,/simu inayounganishwa moja kwa moja/);
  assert.deepEqual(tether.memory.support,support);
  const observation = 'Kifurushi bado kilikuwa Active lakini iliomba nilipie tena';
  const observed = await say(observation,reply.memory);
  assert.equal(observed.handoff,true);
  assert.equal(observed.memory.lastSupport.checkResult,observation);
  assert.equal(observed.memory.lastSupport.problem,support.problem);

  const unselected = await say('Nitawezaje kuzuia wateja kushare hotspot?');
  assert.match(unselected.body,/WoteFy au LubFy/);
  const selected = await say('LubFy',unselected.memory);
  assert.match(selected.body,/\*Clients\*.*\*Block\*/);
  assert.doesNotMatch(selected.body,/Live clients/);
  const direct = await say('How do I block a phone on my Wi-Fi in LubFy?',{language:'en'});
  assert.match(direct.body,/\*Clients\*.*\*Block\*/);
  assert.equal(direct.handoff,undefined);
});

test('a procedural question is not saved as a result of a different support check', async () => {
  const support = {system:'wotefy',waitingFor:'check',problem:'Portal haifunguki',
    checkInstruction:'Jaribu kufungua portal kwa mkono kwenye browser.'};
  const reply = await say('Naomba unielekeze jinsi ya kuweka nembo kwenye bango', {language:'sw',support});
  assert.match(reply.body,/jina la ukurasa au modeli/);
  assert.equal(reply.handoff,undefined);
  assert.deepEqual(reply.memory.support,support);
  assert.equal(reply.memory.lastSupport,undefined);
});

test('a damaged AP cable is handed off with safety guidance and keeps missed calls out of the check result', async () => {
  const report = 'Wire yangu ya kutoa internt kutoka kwenye router kwenda kwenye accesspoint imeungua wiki ya pili now';
  const prior = {language:'sw',systemInUse:'wotefy',support:{system:'wotefy',waitingFor:'check',problem:'Portal haifunguki'}};
  const answer = await say(report,prior);
  assert.match(answer.body,/Usalama kwanza.*Acha kutumia.*chanzo cha umeme.*fundi/s);
  assert.doesNotMatch(answer.body,/skrini|OTP|jaribu tena|bei/);
  assert.equal(answer.handoff,true);
  assert.equal(answer.supportAlert,'hardware_safety');
  assert.equal(answer.memory.lastSupport.problem,report);
  assert.equal(answer.memory.lastSupport.system,'wotefy');
  assert.equal(answer.memory.lastSupport.checkResult,undefined);
  const waiting = {...answer.memory,handoffPending:true};
  for (const text of ['Nawapigia simu hamupokei','Simu hamupokei']) {
    const reply = await say(text,waiting);
    assert.match(reply.body,/simu.*WhatsApp.*Maelezo ya tatizo/s);
    assert.deepEqual(reply.memory.lastSupport,waiting.lastSupport);
    assert.equal(reply.handoff,undefined);
  }
  const duplicate = await say(report,waiting);
  assert.match(duplicate.body,/Usalama kwanza/);
  assert.equal(duplicate.handoff,undefined);
  const smoke = await say('Bado inatoa moshi',waiting);
  assert.match(smoke.body,/Ondoka.*huduma za dharura/s);
  assert.equal(smoke.memory.lastSupport.problem,report);
  assert.equal(smoke.memory.lastSupport.checkResult,'Bado inatoa moshi');
  assert.equal(smoke.supportAlert,'hardware_safety');
});

test('ongoing hardware smoke goes to safety and admin review while ordinary hardware issues keep normal routing', async () => {
  const {hardwareHazardOf,supportAdminMessage} = await import('../dist/support.js');
  for (const text of ['If my cable burned, could I replace it?', 'Router yangu haiwaki na haina moshi',
    'The adapter is not smoking', 'Bei ya waya wa EAP?', 'Kifaa kinawaka na kuzima']) {
    assert.equal(hardwareHazardOf(text),undefined,text);
  }
  assert.equal(hardwareHazardOf('My access point was smoking yesterday'), 'damage');
  assert.equal(hardwareHazardOf('The Ethernet cable melted but there is no smoke now'), 'damage');
  const photo = {count:2,images:[{base64:'',mimetype:'image/png',mediaId:'44'}]};
  const answer = await customerTurn(client,chat({preferredLanguage:'en'}),
    'My PoE injector is giving off smoke and sparks',[],false,photo);
  assert.match(answer.body,/Move away.*safe place.*emergency services/s);
  assert.equal(answer.supportAlert,'hardware_safety');
  assert.equal(answer.memory.lastSupport.evidenceMediaId,'44');
  const alert = supportAdminMessage(chat(answer.memory),answer.memory.lastSupport,answer.supportAlert,true);
  assert.match(alert,/Usalama wa kifaa.*ukaguzi wa haraka.*PoE/s);
  assert.match(alert,/Kiambatisho/);
  const usual = await say('Vifaa vinawaka na kuzima',{systemInUse:'wotefy'});
  assert.doesNotMatch(usual.body,/Usalama kwanza/);
  assert.notEqual(usual.supportAlert,'hardware_safety');
});

test('password help clarifies mailbox versus platform and never needs the customer’s password', async () => {
  const first = await say('Nataka kubadili password ya email',{language:'sw',systemInUse:'lubfy'});
  assert.match(first.body,/WoteFy au LubFy.*email yenyewe/);
  assert.equal(first.memory.dashboardQuestion,'password_scope');
  const follow = await say('Sijui pa kuanzia',first.memory);
  assert.match(follow.body,/ukurasa unaotumia kuingia kawaida/);
  assert.equal(follow.memory.dashboardQuestion,'password_scope');
  const originalHistory = [
    { direction: 'inbound', body: 'Nataka kubadili password ya email' },
    { direction: 'outbound', body: 'Pole kwa usumbufu. Ni hatua ipi inakwama?' },
  ];
  assert.match((await say('Sijui pa kuanzia', {}, originalHistory)).body,/ukurasa unaotumia kuingia kawaida/);
  const restored = await say('Wotefy', {}, [...originalHistory,
    { direction: 'inbound', body: 'Sijui pa kuanzia' },
    { direction: 'outbound', body: 'Linatokea kwenye WoteFy au LubFy?' },
  ]);
  assert.match(restored.body,/WoteFy.*Settings → Password.*Forgot password/);
  assert.equal(restored.handoff,undefined);
  assert.match((await say('Gmail yangu', {}, originalHistory)).body,/tovuti rasmi ya huduma ya email/);
  assert.doesNotMatch((await say('WoteFy', {}, [...originalHistory,
    { direction: 'inbound', body: 'Portal haifunguki' },
    { direction: 'outbound', body: 'Unatumia mfumo upi?' },
  ])).body,/Forgot password/);
  const answer = await say('Wotefy',follow.memory);
  assert.match(answer.body,/WoteFy.*Settings → Password.*Forgot password/);
  assert.equal(answer.memory.dashboardQuestion,undefined);
  assert.equal(answer.memory.passwordRecoverySystem,'wotefy');
  assert.equal(answer.handoff,undefined);
  const missing = await say('Sijaipata email ya reset',answer.memory);
  assert.match(missing.body,/WoteFy.*Spam.*Resend code/);
  assert.doesNotMatch(missing.body,/LubFy/);
  assert.equal(missing.handoff,undefined);
  const older = await say('Naona code haitumiwi',{language:'sw',systemInUse:'lubfy'},[{direction:'outbound',body:answer.body}]);
  assert.match(older.body,/WoteFy.*Spam/);
  assert.equal(older.memory.passwordRecoverySystem,'wotefy');
  const lost = await say('Mimi sina access ya hiyo email',missing.memory);
  assert.match(lost.body,/WoteFy.*kuthibitisha umiliki/);
  assert.equal(lost.supportAlert,'handoff');
  assert.equal(lost.memory.lastSupport.system,'wotefy');
  assert.equal(lost.memory.passwordRecoverySystem,undefined);
  const code = await say('Code ni 123456',missing.memory);
  assert.match(code.body,/ukurasa rasmi/);
  assert.doesNotMatch(code.body,/123456/);
  assert.equal(code.handoff,undefined);
  const inbox = await say('Gmail yangu',first.memory);
  assert.match(inbox.body,/tovuti rasmi ya huduma ya email/);
  assert.doesNotMatch(inbox.body,/WoteFy|LubFy/);
  const gmail = await say('Nataka kubadili password ya Gmail niliyosajili WoteFy',answer.memory);
  assert.match(gmail.body,/tovuti rasmi ya huduma ya email/);
  assert.equal(gmail.memory.passwordRecoverySystem,undefined);
  const lubfy = await say('I forgot my LubFy password and can’t log in',{language:'en'});
  assert.match(lubfy.body,/LubFy.*Settings → Login.*Forgot password/);
  const english = await say('The reset code never arrived',lubfy.memory);
  assert.match(english.body,/LubFy.*Spam.*Resend code/);
  const router = await say('Nataka kubadili password ya router',first.memory);
  assert.doesNotMatch(router.body,/email yenyewe|Settings → Password/);
});

test('a vague IP request clarifies which address and follows the platform answer', async () => {
  const first = await say('habari naomba i.p inayutumikasasa');
  assert.match(first.body,/IP ya router.*WAN.*Inform URL/);
  assert.equal(first.memory.dashboardQuestion,'network_address');
  const controller = await say('Ya controller',first.memory);
  assert.match(controller.body,/Inform URL.*WoteFy au LubFy/);
  assert.equal(controller.memory.dashboardQuestion,'controller_platform');
  const lubfy = await say('LubFy mkuu',controller.memory);
  assert.match(lubfy.body,/Routers.*Adopt on controller.*Inform host/);
  assert.equal(lubfy.memory.dashboardQuestion,undefined);
  const router = await say('ya router yangu',first.memory);
  assert.match(router.body,/Gateway.*Router.*taarifa za mtandao/);
  const actual = await say('Nataka I.p adress');
  assert.match(actual.body,/IP ya router.*WAN.*Inform URL/);
  const model = await say('TP LINK EAP 225',actual.memory);
  assert.match(model.body,/EAP 225.*Devices.*IP Address.*MAC/);
  assert.doesNotMatch(model.body,/TZS|stock/);
  assert.equal(model.memory.dashboardQuestion,undefined);
  const originalHistory = [
    { direction: 'inbound', body: 'Nataka I.p adress' },
    { direction: 'outbound', body: 'Kwa IP ya router yako, unganisha simu kwenye Wi-Fi yake kisha angalia Gateway.' },
  ];
  const restored = await say('TP LINK EAP 225', {}, originalHistory);
  assert.match(restored.body,/EAP 225.*Devices.*IP Address.*MAC/);
  assert.doesNotMatch(restored.body,/TZS|stock/);
  assert.doesNotMatch((await say('Bei ya EAP 225', {}, originalHistory)).body,/IP Address/);
  assert.doesNotMatch((await say('TP LINK EAP 225', {}, [...originalHistory,
    { direction: 'inbound', body: 'Naomba bei ya access point' },
    { direction: 'outbound', body: 'Modeli ipi?' },
  ])).body,/IP Address/);
  const price = await say('Bei ya EAP 225',actual.memory);
  assert.doesNotMatch(price.body,/IP Address/);
  assert.equal(price.memory.dashboardQuestion,undefined);
  const wotefy = await say('Nipate wapi Inform URL ya WoteFy?');
  assert.match(wotefy.body,/Devices.*Add device.*Inform URL/);
  const wan = await say('Where can I check my public IP address?');
  assert.match(wan.body,/WAN.*Internet Status/);
  const newIssue = await say('Portal haifunguki',controller.memory);
  assert.equal(newIssue.memory.support.waitingFor,'system');
});

test('an affirmative URL follow-up uses the earlier server topic and a bare Inform URL stays on adoption', async () => {
  const server = 'Server name ni ipi ya lubfy';
  const first = await say(server);
  assert.match(first.body, /IP ya router.*Inform URL/);
  const history = [{ direction: 'inbound', body: server }, { direction: 'outbound', body: first.body }];
  const url = await say('URL', first.memory, history);
  assert.match(url.body, /LubFy.*Routers.*Inform host.*Controller Inform URL/);
  const recovered = await say('URL', {}, history);
  assert.equal(recovered.body, url.body);
  const direct = await say('Inform URL ya lubfy');
  assert.match(direct.body, /Adopt on controller.*hostname au IP pekee/);
  assert.doesNotMatch(direct.body, /QR|POS/);
});

test('AP address follow-ups retain the model and distinguish the router, WAN and Inform URL', async () => {
  const first = await say('Nataka I.p adress');
  const ap = await say('TP LINK EAP 225', first.memory);
  assert.equal(ap.memory.deviceAddress.model, 'EAP 225');
  for (const question of ['Ninaipata wapi kwenye simu?', 'Nataka IP ya hii AP kwenye simu', 'Sina Omada Controller, naiona wapi?']) {
    const reply = await say(question, ap.memory);
    assert.match(reply.body, /DHCP Client List.*MAC.*EAP 225/);
    assert.doesNotMatch(reply.body, /vocha|stock|TZS/);
  }
  const noController = await say('Bila controller naipataje?', ap.memory);
  const next = await say('Na naitafuta wapi?', noController.memory);
  assert.equal(next.memory.deviceAddress.noController, true);
  assert.match(next.body, /Connected Devices.*EAP 225/);
  const inform = await say('Na hiyo ndiyo Inform URL?', ap.memory);
  assert.match(inform.body, /IP ya EAP 225.*anwani ya AP.*Inform URL.*inaelekeza AP kwenye Omada Controller/);
  const wan = await say('IP ya WAN je?', ap.memory);
  assert.match(wan.body, /WAN.*Internet Status/);
  assert.equal(wan.memory.deviceAddress, undefined);
  const router = await say('Nataka IP ya router yangu', ap.memory);
  assert.match(router.body, /Gateway/);
  assert.doesNotMatch(router.body, /EAP 225/);
  for (const question of ['Bei ya EAP 225?', 'Natafuta IP ya EAP 650', 'Nataka kubadili IP ya AP']) {
    const other = await say(question, ap.memory);
    assert.equal(other.memory.deviceAddress, undefined);
    assert.doesNotMatch(other.body, /MAC.*EAP 225/);
  }
  const english = await say('Where can I find it on my phone without an Omada Controller?',
    { ...ap.memory, language: 'en' });
  assert.match(english.body, /Gateway.*DHCP Client List.*EAP 225/);
});

test('router explanations, shared Wi-Fi names and portal bypass keep distinct intents', async () => {
  const router = await say('Kwan Kaz ya router n nn',{product:{id:'1',name:'EAP 650'}});
  assert.match(router.body,/Router inaunganisha.*Access point/);
  assert.doesNotMatch(router.body,/POS/);
  for (const text of ['Je access point inafanya nini tofauti na router?', 'Router inanisaidia nini hapa?']) {
    const explanation = await say(text, {product:{id:'old',name:'EAP 650'}});
    assert.match(explanation.body, /Router inaunganisha.*Access point.*Wi-Fi/);
    assert.doesNotMatch(explanation.body, /POS|TZS|EAP 650/);
    assert.equal(explanation.stage, undefined);
  }
  const english = await say('Is a router the same thing as an access point?', {language:'en'});
  assert.match(english.body, /router connects.*access point.*broadcasts Wi-Fi/);
  const bands = await say('Nina omada natk 5g na 4g zote ziwe znasoma jn moja');
  assert.match(bands.body,/2.4 GHz na 5 GHz.*jina moja.*laini ya simu/);
  assert.equal(bands.memory.omadaBandChoicePending,true);
  const confirmed = await say('Ndiyo mkuu',bands.memory);
  assert.match(confirmed.body,/WLAN.*Band.*portal profile/);
  assert.equal(confirmed.memory.omadaBandChoicePending,undefined);
  assert.match((await say('Namaanisha 2.4 na 5',bands.memory)).body,/WLAN.*Band/);
  const mobile = await say('Namaanisha laini ya simu',bands.memory);
  assert.match(mobile.body,/4G au 5G.*SSID.*modeli gani ya router/s);
  assert.doesNotMatch(mobile.body,/WLAN/);
  assert.equal(mobile.memory.omadaBandChoicePending,'mobile_model');
  const model = await say('Cudy LT500',mobile.memory);
  assert.match(model.body,/LT500.*Network Mode.*4G\/LTE/);
  assert.doesNotMatch(model.body,/POS|stock|2\.4 GHz/);
  assert.equal(model.memory.omadaBandChoicePending,undefined);
  const purchase = await say('Bei ya Cudy LT500?',mobile.memory);
  assert.doesNotMatch(purchase.body,/Network Mode/);
  const changedSubject = await say('Kazi ya router ni nini?',bands.memory);
  assert.match(changedSubject.body,/Router inaunganisha/);
  assert.equal(changedSubject.memory.omadaBandChoicePending,undefined);
  const exact = await say('Omada 2.4 GHz na 5 GHz nitumie jina moja vipi?');
  assert.match(exact.body,/WLAN.*Band.*portal profile/);
  const direct = await say('Habari, EAP yangu iko Online kwenye Omada Controller lakini Portal haiwaki. Google inafunguka bila Portal.');
  assert.match(direct.body,/portal profile.*SSID.*profile/);
  assert.equal(direct.memory.support.waitingFor,'check');
  const where = await say('Naangalia wapi?',direct.memory);
  assert.match(where.body,/Portal.*SSID & Network/);
});

test('a request for one Wi-Fi name retains its purpose while asking for the router model', async () => {
  const initial = await say('Natak router isome jn Moja', { language: 'sw', product: { id: 'old', name: 'Cudy WR3000' } });
  assert.match(initial.body, /Jina moja la Wi-Fi.*modeli gani/);
  assert.equal(initial.memory.omadaBandChoicePending, 'model');
  assert.equal(initial.stage, undefined);
  assert.doesNotMatch(initial.body, /POS|stock|Cudy WR3000/);
  const omada = await say('Omada', initial.memory);
  assert.match(omada.body, /WLAN.*SSID.*portal profile/);
  assert.equal(omada.memory.omadaBandChoicePending, undefined);
  const shorthand = await say('Nina omada natk 5g na 4g zote ziwe znasoma jn moja', initial.memory);
  assert.equal(shorthand.memory.omadaBandChoicePending, true);
  assert.match(shorthand.body, /2\.4 GHz na 5 GHz.*laini/);
  const other = await say('Cudy WR3000', initial.memory);
  assert.match(other.body, /2\.4 GHz na 5 GHz.*jina lilelile/);
  assert.equal(other.memory.omadaBandChoicePending, undefined);
  const en = await say('Can my router use the same Wi-Fi name?', { language: 'en' });
  assert.match(en.body, /One Wi-Fi name.*model/);
  const sim = await say('Nataka 4G na 5G ya SIM zitumie jina moja kwenye router');
  assert.equal(sim.memory.omadaBandChoicePending, 'mobile_model');
  assert.match(sim.body, /laini ya simu.*SSID.*lilelile/s);
});

test('an ambiguous SSID request clarifies whether to hide or disconnect the network', async () => {
  const history = [
    {direction:'inbound',body:'Nina omada natk 5g na 4g zote ziwe znasoma jn moja'},
    {direction:'inbound',body:'Kwan Kaz ya router n nn'},
    {direction:'outbound',body:'Router inaunganisha mtandao na intaneti.'},
  ];
  const first = await say('Jins ya kuzima ssid',{language:'sw'},history);
  assert.match(first.body,/lisitokee.*ikome kutumika/);
  assert.deepEqual(first.memory.ssidHelp,{omada:true});
  const hide = await say('Nataka isionekane tu',first.memory);
  assert.match(hide.body,/WLAN.*Advanced Settings.*SSID Broadcast.*bado.*kujiunga/);
  const stop = await say('Nataka izime kabisa',first.memory);
  assert.match(stop.body,/Devices.*Config.*Wireless.*WLANs.*Enable.*WLAN Schedule.*Radio Off/);
  assert.doesNotMatch(stop.body,/SSID Broadcast|password|nenosiri/);
  const unknown = await say('How do I hide my Wi-Fi network?',{language:'en'});
  assert.match(unknown.body,/Which router or access point/);
  const named = await say('Omada EAP 225',unknown.memory);
  assert.match(named.body,/SSID Broadcast/);
  const change = await say('Bei ya EAP 650?',first.memory);
  assert.equal(change.memory.ssidHelp,undefined);
  assert.doesNotMatch(change.body,/SSID Broadcast/);
});

test('an explicit request to readopt an Omada device carries recovery details to support', async () => {
  const before = await say('EAP yangu iko Online kwenye Omada Controller lakini Google inafunguka bila Portal.');
  const message = 'Fundi, EAP ilifanya Reset bahati mbaya. Nimerudisha SSID kuwa Guest WiFi. Tafadhali i-adopt tena kwenye Controller LubFy-site-test, Inform host server.ssdomada.site, MAC AA-BB-CC-DD-EE-FF, halafu uwasha Portal.';
  const handed = await say(message,before.memory);
  assert.match(handed.body,/Nimepeleka ombi.*Controller.*timu ya kiufundi.*portal/);
  assert.equal(handed.supportAlert,'handoff');
  assert.equal(handed.memory.lastSupport.system,'lubfy');
  assert.match(handed.memory.lastSupport.problem,/Google inafunguka bila Portal/);
  assert.match(handed.memory.lastSupport.checkResult,/Guest WiFi.*AA-BB-CC-DD-EE-FF/);
  assert.equal(handed.memory.support,undefined);
  const direct = await say(message);
  assert.equal(direct.memory.lastSupport.system,'lubfy');
  assert.equal(direct.handoff,true);
  const repeat = await say(message,{...handed.memory,handoffPending:true});
  assert.match(repeat.body,/Timu tayari ina ombi/);
  assert.equal(repeat.handoff,undefined);
  const how = await say('How do I adopt my EAP after a reset in Omada?');
  assert.match(how.body,/Devices.*Pending.*Adopt/);
  assert.equal(how.handoff,undefined);
});

test('a new multi-model invoice request invalidates the old preview and its PDF follow-up', async () => {
  const product = { id:'old', name:'EAP 650' };
  const order = { currency:'TZS', lines:[{ productId:'old', name:'EAP 650', quantity:2, unitPrice:450000, role:'device' }] };
  const memory = { product, installationQuote:{productId:'old',order},
    documentRequest:{kind:'invoice',order}, issuedProforma:{number:'PF-OLD',order,summary:'Old order'} };
  const turn = await say('No, naomba invoice ya EAP 110,225,605,610,650 na Cudy WR3000 na Comfast', memory);
  assert.equal(turn.handoff,true);
  assert.equal(turn.memory.documentReviewPending,true);
  assert.equal(turn.memory.documentRequest,undefined);
  assert.equal(turn.memory.issuedProforma,undefined);
  assert.equal(turn.memory.installationQuote,undefined);
  const follow = await say('naomba nitengenezee pdf', turn.memory);
  assert.match(follow.body,/orodha mpya lipo kwa timu/);
  assert.doesNotMatch(follow.body,/900,000|uthibitishe/);
  assert.equal(follow.document,undefined);
});

test('a customer who asks to speak Kiswahili switches an English chat immediately', async () => {
  const turn = await say('Mm naongea kiswahili', { language: 'en' });
  assert.equal(turn.memory.language, 'sw');
  assert.match(turn.body, /kuendelea kwa Kiswahili/);
  assert.match((await say('Unaweza kuongea kiswahili', { language: 'en' })).body, /Kiswahili/);
  const support = {system:'wotefy',waitingFor:'problem'};
  for (const phrase of ["I'm speaking swahili please", 'Tunaweza kuzungumza kiswahili?', 'I am writing in Kiswahili']) {
    const switched = await say(phrase, { language: 'en', support });
    assert.equal(switched.memory.preferredLanguage, 'sw');
    assert.deepEqual(switched.memory.support, support);
    assert.equal(switched.handoff, undefined);
    assert.match(switched.body, /kuendelea kwa Kiswahili/);
  }
  const chosen = await say('Kiswahil uhakika', {language:'en', support});
  assert.equal(chosen.memory.preferredLanguage,'sw');
  assert.deepEqual(chosen.memory.support,support);
  assert.equal(chosen.handoff,undefined);
  const question = await say('What is hotspot billing?',chosen.memory);
  assert.match(question.body,/Wi-Fi billing ni mfumo/);
  const english = await say('English',question.memory);
  assert.equal(english.memory.preferredLanguage,'en');
  assert.match(english.body,/continue in English/);
  const colloquial = await say('We can discus in kiswahil languag coz am not perfect in engils language',english.memory);
  assert.equal(colloquial.memory.preferredLanguage,'sw');
  assert.deepEqual(colloquial.memory.support,support);
  assert.doesNotMatch((await say('Can guests use Kiswahili on the portal?')).body,/kuendelea kwa Kiswahili/);
});

test('withdrawal navigation follows the verified dashboard menu without losing a pending case', async () => {
  const memory = {language:'sw',system:'wotefy',dashboardQuestion:'pending_withdrawal_details',
    withdrawalEvidenceMediaId:'45',withdrawalReportedStatus:'Pending'};
  const nav = await say('Hiyo withdrawals ipo sehemu gani?',memory);
  assert.match(nav.body,/Sales → Withdrawals/);
  assert.equal(nav.memory.dashboardQuestion,'pending_withdrawal_details');
  assert.equal(nav.memory.withdrawalEvidenceMediaId,'45');
  assert.equal(nav.memory.withdrawalReportedStatus,'Pending');
  const whichSystem = await say('Where do I find withdrawals?');
  assert.match(whichSystem.body,/in WoteFy or LubFy/);
  assert.match((await say('LubFy',whichSystem.memory)).body,/Payments → Withdraw/);
});

test('a business autoresponder is silent, and a customer question appended to it stays eligible', async () => {
  const auto = 'Hi there! 👋\nThanks for reaching out to us. This channel is used for sharing exciting offers and updates.\nIf you need support, please reach us on Facebook https://example.test/facebook or Instagram https://example.test/instagram\nWe look forward to assisting you!';
  assert.equal((await say(auto)).body, '');
  assert.ok((await say(auto + '\nNina shida kwenye LubFy')).body);
});

test('a distance answer follows the coverage question rather than quoting cable', async () => {
  const product = { id: 'cf', name: 'COMFAST CF-WA 933' };
  const memory = { product, installationQuote: { productId: 'cf', wantsCable: true } };
  const history = [{ direction: 'outbound', body: 'Unahitaji Wi-Fi ifike umbali gani kutoka kwenye kifaa?' }];
  const reply = await say('Mita 300', memory, history);
  assert.match(reply.body, /mita 300.*eneo la wazi/);
  assert.doesNotMatch(reply.body, /CAT 6|TZS|waya/i);
  assert.equal(reply.memory.requirements.coverageMeters, 300);
  assert.equal(reply.memory.installationQuote.cableMeters, undefined);
});

test('access-point shopping distinguishes the target distance from the model being replaced', async () => {
  const { siteDistance } = await import('../dist/brain.js');
  assert.equal(siteDistance('mita300_350'), 350);
  assert.equal(siteDistance('mita 250 hadi 320'), 320);
  assert.equal(siteDistance('350–300 metres'), 350);
  assert.equal(siteDistance('waya mita 300–350'), undefined);
  assert.equal(siteDistance('umbali kati ya 300–350'), undefined);
  assert.equal(siteDistance('umbali kati ya 300–350', true), 350);
  const question = 'Nataka acces point omada inayo enda umbali kati ya 300-350 ni EAP ngapi na inashilingi ngapi nataka nibadilishe hii iliyopo ni EAP225';
  const previous = [
    { direction: 'inbound', body: 'Acces point AX3000 omada inaenda mita ngapi' },
    { direction: 'outbound', body: 'Umbali halisi unategemea modeli na eneo.' },
  ];
  const first = await say(question, {}, previous);
  assert.equal(first.memory.requirements?.coverageMeters, 350);
  assert.equal(first.memory.optionQuery, 'access point');
  assert.match(first.body, /mita 350.*eneo lote/s);
  assert.doesNotMatch(first.body, /Sijaipata bidhaa hiyo|tuma picha ya kifaa/i);
  const history = [...previous, { direction: 'inbound', body: question }, { direction: 'outbound', body: first.body }];
  const followup = await say('Kifaa kiende umbali wa mita300_350', first.memory, history);
  assert.equal(followup.memory.requirements?.coverageMeters, 350);
  assert.match(followup.body, /mita 350/);
  assert.doesNotMatch(followup.body, /Sijaipata bidhaa hiyo|tuma picha ya kifaa/i);
  const recovery = await say('Kifaa kiende umbali wa mita300_350', {}, history);
  assert.equal(recovery.memory.requirements?.coverageMeters, 350);
  assert.match(recovery.body, /mita 350/);
});

test('a beginner who says mfumo wa vocha gets guidance and can ask which devices are available', async () => {
  const first = await say('Nahitaji kuanza biashara ya Mfumo wa vocha');
  assert.match(first.body, /eneo moja/);
  const choices = await say('Mna device zipi?', first.memory);
  assert.match(choices.body, /router.*access point/i);
  assert.equal(choices.memory.product, undefined);
});

test('a greeting receives a welcome on a new or active chat', async () => {
  const first = await say('Kaka');
  assert.match(first.body, /nini|nini leo|kusaidia/i);
  assert.doesNotMatch(first.body, /WoteFy|LubFy|bei/i);
  const again = await say('Kaka', {}, [{ direction: 'outbound', body: first.body }]);
  assert.match(again.body, /karibu|kusaidia/i);
  for (const text of ['Nipo mtwara', 'Nimelipa chakula', 'Uko na gme']) {
    const reply = await say(text, { support: { problem: 'Nipo Mtwara', system: 'lubfy' } });
    assert.ok(reply.body, text);
    assert.equal(reply.stage, undefined);
    assert.equal(reply.handoff, undefined);
  }
});

test('greeting shorthand and well-being questions get a reply in Kiswahili', async () => {
  for (const [text, expected] of [['Hbar', /^Habari/], ['Mamb vp', /^Mambo/], ['Uko poa', /^Niko poa/]]) {
    const reply = await say(text, { language: 'en' });
    assert.match(reply.body, expected);
    assert.equal(reply.memory.language, 'sw');
  }
  assert.equal((await say('.')).body, '');
  for (const text of ['Habali yako', 'Habar ndugu', 'Habari kiongozi', 'Habari za leo, kamanda!', 'Habari za hivi sasa bosi', 'Habari za mda huu mheshimiwa']) {
    assert.match((await say(text, {language:'en'})).body, /^Habari/);
  }
  assert.match((await say('Shikamoo kiongozi', {language:'en'})).body, /^Marahaba/);
  const purchase = await say('Habari kiongozi, Wi-Fi billing system ni nini?');
  assert.match(purchase.body, /Wi-Fi billing ni mfumo/);
  const help = await say('Habari bosi\nKwenye WoteFy vifaa vyangu vinawaka na kuzima.');
  assert.match(help.body, /taa ya power/);
  assert.equal(help.memory.support.system, 'wotefy');
  const memory = { support: { waitingFor:'check', system:'wotefy' } };
  const farewell = await say('Pow usku mwema', memory);
  assert.equal(farewell.body, 'Asante, usiku mwema pia!');
  assert.deepEqual(farewell.memory.support, memory.support);
  assert.match((await say('Wwe unajishuhulisha na nn')).body,/WoteFy na LubFy/);
  assert.match((await say('Hbar, vifaa vina waka na kuzima')).body, /tatizo|WoteFy|umeme/i);
});

test('short support reactions preserve an open case while a substantive message gets a real answer', async () => {
  const lastSupport = { problem: 'Ombi la kutoa pesa linaonyesha Pending', system: 'wotefy' };
  const memory = { language: 'sw', handoffPending: true, lastSupport, supportUpdate: { status: 'details' } };
  for (const text of ['Mmh', 'Sawa', 'Okay boss']) {
    const turn = await say(text, memory);
    assert.match(turn.body, /taarifa zaidi kuhusu tatizo|more details about the issue/);
    assert.equal(turn.handoff, undefined);
    assert.deepEqual(turn.memory.lastSupport, lastSupport);
    assert.deepEqual(turn.memory.supportUpdate, memory.supportUpdate);
  }
  const report = await say('Sawa, mteja kalipia lakini hajaunganishwa', memory);
  assert.match(report.body, /status ya muamala/);
  const greeted = await say('Mamb vp', { language: 'en', support: { system: 'wotefy', waitingFor: 'problem' } });
  assert.match(greeted.body, /^Mambo/);
  assert.equal(greeted.memory.support.waitingFor, 'problem');
  assert.equal((await say('Mmh')).body, 'Nipo hapa ukitaka tuendelee.');
});

test('colloquial paid Wi-Fi access reports stay in support across a screenshot', async () => {
  const start = 'Mtandao unasumbua sana wif inafunguka ila aisomi tulikua tunaomb mtusaidie';
  const guest = 'Watu nilio waunga intanet aifanyi  chochote';
  const goal = 'Naitaji simu zinazo nunua waif zisome';
  const first = await say(start);
  assert.match(first.body,/simu nyingine/);
  assert.equal(first.memory.support.waitingFor,'check');
  const second = await say(guest,first.memory);
  assert.equal(second.stage,undefined);
  assert.doesNotMatch(second.body,/POS|stock|bidhaa/);
  const context = [{direction:'inbound',body:start},{direction:'inbound',body:guest}];
  const latest = await say(goal,{language:'sw'},context);
  assert.match(latest.body,/waliolipia.*Active.*vocha/);
  assert.equal(latest.memory.support.problem,guest);
  assert.doesNotMatch(latest.body,/POS|stock/);
  const video = await say('[WhatsApp video]',latest.memory);
  assert.match(video.body,/skrini ya simu yenye tatizo baada ya kujiunga na Wi-Fi/);
  assert.deepEqual(video.memory.support,latest.memory.support);
  const evidence = await customerTurn(client,chat(video.memory),'[WhatsApp image]',context,false,
    {count:1,images:[{mediaId:'129',base64:'',mimetype:'image/png'}]});
  assert.equal(evidence.supportAlert,'handoff');
  assert.equal(evidence.memory.lastSupport.problem,guest);
  assert.equal(evidence.memory.lastSupport.evidenceMediaId,'129');
});

test('a request for support feedback uses the existing case and keeps its evidence', async () => {
  const lastSupport = {system:'wotefy',problem:"Some of my package can't be accessed by my customers",
    checkResult:'Some packages are missing from the customer portal',evidenceMediaId:'120'};
  const memory = {language:'en',handoffPending:true,lastSupport};
  for (const line of ['Mbn sipewi feedback','Nlishawaambia shida','Bado sijapata mrejesho','Bado sijasaidika','Sijasaidiwa mkuu']) {
    const reply = await say(line,memory);
    assert.match(reply.body,/foleni ya timu/);
    assert.deepEqual(reply.memory.lastSupport,lastSupport);
    assert.equal(reply.memory.language,'sw');
    assert.equal(reply.handoff,undefined);
  }
  const progress = await say("I haven't heard back", {...memory,supportUpdate:{status:'progress'}});
  assert.match(progress.body,/team is working on your case/);
  const details = await say('Mbn sipewi feedback',{...memory,supportUpdate:{status:'details'}});
  assert.match(details.body,/Timu inaomba taarifa za ziada/);
  assert.doesNotMatch((await say('Mbn sipewi feedback',{language:'sw'})).body,/foleni ya timu/);
});

test('an unread voice note follow-up never becomes the reported problem, and a written symptom can continue', async () => {
  const voice = { direction: 'inbound', body: '[WhatsApp audio]' };
  const notice = { direction: 'outbound', actor: 'bot', body: 'Nimepokea voice note yako. Nimekabidhi mazungumzo kwa timu ili isikilize na ikusaidie hapa.' };
  const history = [voice, notice];
  const memory = { language: 'sw', handoffPending: true, lastSupport: { system: 'lubfy' } };
  for (const question of ['Yani tatizo lipi hapo', 'Kwahy tatizo ndo lip\nSas', 'Mbn kmy sas']) {
    const response = await say(question, memory, history);
    assert.match(response.body, /Bado sijapata maneno ya voice note.*chanzo cha tatizo hakijabainika/);
    assert.doesNotMatch(response.body, /WoteFy au LubFy|Changamoto/);
    assert.equal(response.memory.support, undefined);
    assert.equal(response.handoff, undefined);
  }
  const staffHistory = [...history, { direction:'outbound', actor:'admin', body:'Nimesikiliza, tunaangalia router.' }];
  assert.doesNotMatch((await say('Yani tatizo lipi hapo', memory, staffHistory)).body, /Bado sijapata maneno/);
  const reported = await say('Ukisogea kdg jina linagoma yan', memory, history);
  assert.match(reported.body, /jina la Wi-Fi linapotea kabisa.*simu inashindwa kuunganishwa/);
  assert.equal(reported.memory.support.system, 'lubfy');
  assert.equal(reported.memory.support.problem, 'Ukisogea kdg jina linagoma yan');
  assert.equal(reported.handoff, undefined);
  const disappears = await say('Jina linapotea kabisa', reported.memory);
  assert.match(disappears.body, /ufikaji wa mawimbi.*simu nyingine/);
  const stillVisible = await say('Jina bado lipo ila simu inagoma', reported.memory);
  assert.match(stillVisible.body, /jina bado linaonekana.*simu nyingine/);
  const standalone = await say('When I move away, the Wi-Fi disappears', {preferredLanguage:'en'});
  assert.match(standalone.body, /network name disappear/);
});

test('intermittent Wi-Fi support follows signal and recovery observations without guessing the cause', async () => {
  const originalReport = 'Mbona jamani wifi yangu saa zingine inakata network';
  const weakSignal = 'Net wek signo';
  const attribution = 'Asubuhi ilisumbua lakini baadae ikakaa sawa tatizo ni kwenu au kwangu';
  const first = await say(originalReport);
  assert.match(first.body, /inajitoa kwenye Wi-Fi kabisa, au inabaki imeunganishwa/);
  assert.doesNotMatch(first.body, /WoteFy|LubFy/);
  assert.equal(first.memory.support.waitingFor, 'check');
  assert.equal(first.memory.support.problem, originalReport);
  const weak = await say(weakSignal, first.memory);
  assert.match(weak.body, /Mawimbi dhaifu yanaweza kuchangia.*karibu na router au AP/);
  const reply = await say(attribution, weak.memory);
  assert.match(reply.body, /muunganisho ulirudi.*Chanzo bado hakijathibitishwa.*simu nyingine/);
  assert.match(reply.memory.support.problem, /saa zingine.*Net wek signo.*Asubuhi/);
  assert.equal(reply.handoff, undefined);
  assert.equal(reply.confirmedSupportCheck, undefined);
  assert.doesNotMatch(reply.body, /WoteFy|LubFy/);

  const old = await say(attribution, { support: { problem: weakSignal, waitingFor: 'system' } }, [
    { direction: 'inbound', body: originalReport }, { direction: 'outbound', body: 'Ni hatua ipi inakwama?' },
    { direction: 'inbound', body: weakSignal }, { direction: 'outbound', body: 'Linatokea kwenye WoteFy au LubFy?' },
  ]);
  assert.match(old.body, /Chanzo bado hakijathibitishwa/);
  assert.match(old.memory.support.problem, /saa zingine.*Net wek signo/);
  const repeated = await say(attribution, old.memory);
  assert.equal(repeated.memory.support.problem, old.memory.support.problem);
  const english = await say('My Wi-Fi drops every now and then', { preferredLanguage: 'en' });
  assert.match(english.body, /disconnect from Wi-Fi.*while internet access stops/);
  const signal = await say('The signal is weak', english.memory);
  assert.match(signal.body, /weak Wi-Fi signal.*near the router or AP/);
  const restored = await say('It came back later. Was it on your end or mine?', signal.memory);
  assert.match(restored.body, /cause is still unclear/);
  assert.equal(restored.handoff, undefined);
  const price = await say('Bei ya router ya Wi-Fi ni ngapi?', weak.memory);
  assert.doesNotMatch(price.body, /Mawimbi dhaifu yanaweza kuchangia|Chanzo bado hakijathibitishwa/);
});

test('intermittent portal reports get a phone comparison and a manual success keeps the case open', async () => {
  const first = await say('Portal haifunguki kwenye WoteFy');
  assert.equal(first.memory.support.waitingFor, 'check');
  const issue = 'Yaani tatizo Hilo halitokei mda wote ila mala nyingi hutokea Kuna simu unaziunga vizuri tu ila Kuna simu Kila zikija ndo tatizo Hilo mpaka ije kukubali ata nusu saa imefika asa mteja kumuweka nusu saa kwell';
  const memory = { ...first.memory, support: { ...first.memory.support, evidenceMediaId: '44' } };
  const comparison = await say(issue, memory);
  assert.match(comparison.body, /linganisha simu.*Wi-Fi ileile.*browser ya simu yenye tatizo/);
  assert.equal(comparison.handoff, undefined);
  assert.match(comparison.memory.support.problem, /nusu saa/);
  const manual = await say('Imefunguka', comparison.memory);
  assert.match(manual.body, /browser.*timu inakagua/);
  assert.equal(manual.handoff, true);
  assert.equal(manual.confirmedSupportCheck, undefined);
  assert.equal(manual.memory.lastSupport.evidenceMediaId, '44');
  assert.match(manual.memory.lastSupport.problem, /nusu saa/);
  const failure = await say('Hapana, hata kwenye browser inachelewa', comparison.memory);
  assert.equal(failure.handoff, true);
  assert.match(failure.memory.lastSupport.checkResult, /browser inachelewa/);
  assert.doesNotMatch(failure.body, /tuma picha/);
});

test('a returning WoteFy user reports early voucher disconnection without repeating the platform', async () => {
  const topic = [{ direction: 'inbound', body: 'Kuhusu WoteFy' }];
  const introduction = await say(topic[0].body);
  assert.match(introduction.body, /kujiunga na WoteFy.*tayari unaitumia/);
  assert.equal(introduction.memory.system, 'wotefy');
  assert.equal(introduction.memory.systemInUse, undefined);
  const confirmation = 'Natumia tayari mfumo huo';
  const inUse = await say(confirmation, {}, topic);
  assert.equal(inUse.memory.systemInUse, 'wotefy');
  const vague = await say('Kuna kitu kinani changanya na kunivuruga', inUse.memory, topic);
  const history = [...topic, { direction: 'inbound', body: confirmation }];
  const report = 'Mtu anakuja unampa voucher anatoka baada ya dakika tano mfumo unamtoa tena na kudai tena voucher';
  const old = { support: { waitingFor: 'problem' } };
  for (const memory of [vague.memory, old]) {
    const reply = await say(report, memory, history);
    assert.equal(reply.memory.support.system, 'wotefy');
    assert.equal(reply.memory.support.waitingFor, 'check');
    assert.match(reply.body, /muda uliowekwa.*vocha moja/);
    assert.doesNotMatch(reply.body, /WoteFy au LubFy/);
  }
  const explicit = await say('Kwa LubFy, voucher inaisha mapema', { systemInUse: 'wotefy' }, history);
  assert.equal(explicit.memory.support.system, 'lubfy');
  const ambiguous = await say(report, { system: 'wotefy' }, [{ direction: 'inbound', body: 'WoteFy au LubFy?' }]);
  assert.equal(ambiguous.memory.support.waitingFor, 'system');
  const elsewhere = await say('Kwenye site yangu mpya voucher inaisha mapema', { systemInUse: 'wotefy' }, history);
  assert.equal(elsewhere.memory.support.waitingFor, 'system');
});

test('a short English platform introduction carries its language into troubleshooting', async () => {
  const topic = await say('About LubFy');
  assert.match(topic.body, /get started with LubFy/);
  const confirmed = await say('I already use that system', topic.memory, [{ direction: 'inbound', body: 'About LubFy' }]);
  assert.match(confirmed.body, /you already use LubFy/);
  const report = await say('People get disconnected even with a valid voucher', confirmed.memory);
  assert.match(report.body, /On LubFy.*voucher package duration/);
});

test('a connection that repeatedly cuts out gets a targeted check before platform selection', async () => {
  const first = await say('Vifaa vyangu vya lntanet wakati mwingne lnakata arafu lnaludi mtandaoni tatizo nini');
  assert.equal(first.memory.support.waitingFor, 'check');
  assert.match(first.body, /simu inajitoa kwenye Wi-Fi.*inabaki imeunganishwa/i);
  const check = await say('Wotefy', first.memory);
  assert.equal(check.memory.support.waitingFor, 'check');
  assert.equal(check.memory.support.system, 'wotefy');
  assert.match(check.body, /simu inajitoa kwenye Wi-Fi.*inabaki imeunganishwa/i);
  assert.doesNotMatch(check.body, /PENDING|kuadopt|API/i);
  const report = await say('Vyote vinakatika pamoja, taa ya umeme inawaka', check.memory);
  assert.equal(report.handoff, true);
  assert.match(report.memory.lastSupport.checkResult, /Vyote vinakatika pamoja/);
  const english = await say('The Wi-Fi drops and comes back. I use LubFy.', { language: 'en' });
  assert.equal(english.memory.support.system, 'lubfy');
  assert.match(english.body, /disconnect from Wi-Fi.*stay connected/);
});

test('speed increase distinguishes a guest limit from the site connection and keeps the platform', async () => {
  const question = 'Habari nataka unisaidie kuongeza Mbps kwenye kifaa changu';
  const first = await say(question);
  assert.match(first.body, /eneo zima au kikomo cha Mbps kwa kila mteja/);
  assert.equal(first.memory.dashboardQuestion, 'speed_scope');
  const scoped = await say(question + ' kwenye WoteFy');
  const guest = await say('Kwa kila mteja mkuu', scoped.memory);
  assert.match(guest.body, /WoteFy.*Speed & sort order.*Down Mbps.*Up Mbps/);
  assert.equal(guest.memory.dashboardQuestion, undefined);
  const connection = await say('Eneo zima', first.memory);
  assert.match(connection.body, /kwa waya.*mtoa huduma.*signal/);
  const lubfy = await say('How do I raise the LubFy voucher speed limit for each guest?', { language: 'en' });
  assert.match(lubfy.body, /LubFy.*Speed.*Custom/);
});

test('a heavy-use request distinguishes one client, a shared package, and a data allowance', async () => {
  const question = 'Nataka kueeka speed limit kwa mteja anayetumia data kubwa sana';
  const prior = {system:'wotefy',problem:'Portal haifunguki',waitingFor:'check'};
  const first = await say(question,{language:'sw',support:prior});
  assert.match(first.body,/huyu mteja pekee au kwa kila mteja.*Mbps.*MB au GB/s);
  assert.doesNotMatch(first.body,/ongeza|eneo zima/);
  assert.equal(first.memory.dashboardQuestion,'guest_speed_scope');
  assert.deepEqual(first.memory.support,prior);
  const each = await say('Kwa Kila mteja',first.memory);
  assert.match(each.body,/WoteFy.*Speed & sort order.*Down Mbps.*Up Mbps/s);
  assert.match(each.body,/kwa kila mteja.*jumla ya data.*MB au GB/s);
  assert.deepEqual(each.memory.support,prior);
  const one = await say('Kwa mteja huyo tu',first.memory);
  assert.match(one.body,/kifurushi cha pamoja huathiri wanaokitumia.*Omada Controller.*Rate Limit/s);
  assert.equal(one.handoff,undefined);
  const direct = await say('How can I limit the speed for one heavy user on LubFy?',{language:'en'});
  assert.match(direct.body,/shared package limit affects its users.*LubFy.*router or controller model/s);
  const lower = await say('Nataka kupunguza kasi ya kifurushi cha WoteFy kwa kila mteja');
  assert.match(lower.body,/Speed & sort order.*Down Mbps.*Up Mbps/);
  const unselected = await say('Nataka kuweka speed limit kwa mteja mmoja tu');
  assert.equal(unselected.memory.dashboardQuestion,'client_speed_platform');
  const selected = await say('WoteFy',unselected.memory);
  assert.match(selected.body,/Omada Controller.*Config.*Rate Limit/);
});

test('operator requests for analytics bypass an old support intake and clarify bandwidth units', async () => {
  const memory = { systemInUse: 'wotefy', support: { waitingFor: 'system', problem: 'Portal haifunguki' } };
  const results = await say('Can you analyse and temm me which of my sites are doing well', memory);
  assert.match(results.body, /Analytics in WoteFy.*same date range.*revenue/);
  assert.deepEqual(results.memory.support, memory.support);
  const usage = await say('tell me how much bandwidth is beeing used on my site 1', results.memory);
  assert.match(usage.body, /current rate or the total MB\/GB/);
  const volume = await say('GB', usage.memory);
  assert.match(volume.body, /Peak hours.*Data used/);
  assert.equal(volume.memory.dashboardQuestion, undefined);
  const live = await say('How much bandwidth is my site using right now?', usage.memory);
  assert.match(live.body, /download and upload rates in Mbps/);
  assert.doesNotMatch(live.body, /Which system|frustrating|are you after/i);
  const fault = await say('My WoteFy dashboard is not working');
  assert.equal(fault.memory.support?.system ?? fault.memory.lastSupport?.system, 'wotefy');
});

test('slow hotspot sales start with checkout and continue based on what the operator sees', async () => {
  const start = await say('Mbn kwny saite yang wateja wahanunui kwnn mzee', {systemInUse:'wotefy'});
  assert.match(start.body,/simu moja.*portal.*vifurushi/);
  assert.equal(start.memory.dashboardQuestion,'sales_step');
  const portal = await say('Portal inafunguka na vifurushi vinaonekana',start.memory);
  assert.match(portal.body,/malipo yanakamilika/);
  assert.equal(portal.memory.dashboardQuestion,'sales_checkout');
  const payment = await say('Malipo yanakwama',portal.memory);
  assert.match(payment.body,/Kwenye WoteFy.*ujumbe gani/);
  assert.equal(payment.memory.support.waitingFor,'check');
  assert.equal(payment.memory.dashboardQuestion,undefined);
  const demand = await say('Malipo yanapita',portal.memory);
  assert.match(demand.body,/idadi ya wanaounganisha na malipo yaliyokamilika/);
  assert.equal(demand.memory.support,undefined);
  const completed = await say('I used my own phone and the full transaction was successful',{...portal.memory,language:'en'});
  assert.match(completed.body,/Compare connections with completed payments/);
  assert.equal(completed.memory.dashboardQuestion,undefined);
  const english = await say("Customers aren't buying Wi-Fi packages at my site. Why?");
  assert.match(english.body,/payment screen.*customers reaching the portal/);
});

test('FAQ and QR instructions address the customer’s task without opening a support case', async () => {
  const faq = await say('whats does your FAQ cover?', { language: 'en', support: { waitingFor: 'system' } });
  assert.match(faq.body, /setup and troubleshooting/);
  const question = await say("Can you share a guide on how to get users' QR code", faq.memory);
  assert.match(question.body, /QR code that opens the Wi-Fi portal.*sign-in, payment or a voucher/);
  assert.equal(question.memory.dashboardQuestion, 'qr_purpose');
  const next = await say('Portal', question.memory);
  assert.match(next.body, /public Wi-Fi portal URL.*test it on another phone/);
  assert.equal(next.memory.dashboardQuestion, undefined);
  assert.deepEqual(next.memory.support, faq.memory.support);
});

test('guest checkout failure gets a payment-prompt check and retains the customer’s platform', async () => {
  const first = await say('Napata shida kwenye mfumo wangu wa Wotefy');
  assert.equal(first.memory.support.system, 'wotefy');
  assert.equal(first.memory.support.waitingFor, 'problem');
  assert.equal(first.handoff, undefined);
  const next = await say('Wateja wanashindwa kulipia', first.memory);
  assert.match(next.body, /kifurushi.*kabla ya kulipa tena.*ombi la kuthibitisha malipo linafika/);
  assert.equal(next.memory.support.problem, 'Wateja wanashindwa kulipia');
  assert.equal(next.memory.support.system, 'wotefy');
  assert.equal(next.memory.support.waitingFor, 'check');
  const result = await say('Ombi halifiki hata nikijaribu kwa simu nyingine', next.memory);
  assert.equal(result.handoff, true);
  assert.match(result.memory.lastSupport.checkResult, /Ombi halifiki/);
  const english = await say('My guests can’t pay for Wi-Fi', { language: 'en' });
  assert.match(english.body, /Does the payment prompt reach the phone/);
});

test('guest Wi-Fi joining and rejoining stay in troubleshooting and advance to the portal check', async () => {
  const joined = await say('Watu wanashindwa kujiunga na wifi', {
    language: 'sw', systemInUse: 'wotefy', handoffPending: true,
    lastSupport: { system: 'wotefy', problem: 'Akaunti inasubiri uthibitisho' },
  });
  assert.match(joined.body, /simu moja.*kuunganishwa kabisa.*ukurasa wa kuingia/);
  assert.equal(joined.memory.support.system, 'wotefy');
  assert.equal(joined.memory.support.waitingFor, 'check');
  assert.equal(joined.handoff, undefined);
  const next = await say('Inaunganisha ila portal haifunguki', joined.memory);
  assert.match(next.body, /WoteFy.*browser.*kwa mkono/);
  assert.equal(next.memory.support.system, 'wotefy');
  assert.equal(next.memory.support.waitingFor, 'check');
  assert.equal(next.handoff, undefined);
  const reconnect = await say('Mimi nimteja wa lubfy lakini tatizo la wateja wangu wakitolewa kwenye mtandao wengine simu hazikubali kurudi au kuconnect tena');
  assert.match(reconnect.body, /simu moja inayoshindwa kurudi.*kuunganishwa tena.*ukurasa wa kuingia/);
  assert.equal(reconnect.memory.support.system, 'lubfy');
  assert.equal(reconnect.handoff, undefined);
  const en = await say('Our customers can’t join the Wi-Fi', { language: 'en' });
  assert.match(en.body, /fail to connect.*sign-in page/);
  assert.doesNotMatch((await say('Nataka kujiunga na mfumo wa WoteFy')).body, /simu moja yenye tatizo/);
});

test('checkout page problems distinguish opening the portal from reaching payment', async () => {
  const greeting = await say('Kwema');
  assert.match(greeting.body,/^Habari/);
  const sw = await say('Mbn simu nyingi hazifungui sehemu ya mtu kulipia',greeting.memory);
  assert.match(sw.body,/simu moja yenye tatizo.*browser.*ukurasa wa malipo.*portal yenyewe/);
  assert.equal(sw.memory.support.waitingFor,'check');
  const en = await say('The payment screen never loads on most phones');
  assert.match(en.body,/affected phone.*browser.*payment page.*portal itself/);
  const hello = await say('Hellow');
  assert.match(hello.body,/^Hey!/);
});

test('editing hotspot packages and changing a reseller subscription stay distinct across turns', async () => {
  const openSupport = {system:'lubfy',waitingFor:'problem'};
  const question = await say('Natumia wotefy je naweza kubadir vifurushi',{support:openSupport});
  assert.match(question.body,/\*Packages\*.*vifurushi vya wateja au plan/);
  assert.equal(question.memory.dashboardQuestion,'package_kind');
  assert.deepEqual(question.memory.support,openSupport);
  const customers = await say('vya wateja',question.memory);
  assert.match(customers.body,/\*Packages\*.*\*Edit package\*.*hifadhi/);
  assert.equal(customers.memory.dashboardQuestion,undefined);
  assert.equal(customers.memory.dashboardPackageSystem,undefined);
  const plan = await say('Plan yangu',question.memory);
  assert.match(plan.body,/Your WoteFy plan/);
  const lubfy = await say('Can I change my packages on LubFy?');
  const moreTime = await say('I want the people paying at my cafe to get more time online',lubfy.memory);
  assert.match(moreTime.body,/Adjust.*duration.*site’s portal/);
  const english = await say('Can I edit the packages on my LubFy hotspot?');
  assert.match(english.body,/\*Packages\*.*\*Adjust\*.*save/);
  const billing = await say('How can I change my LubFy subscription plan?');
  assert.match(billing.body,/\*Billing\*.*available changes/);
  const broken = await say("LubFy won't save a change to my hotspot package and shows an error");
  assert.equal(broken.memory.support?.system ?? broken.memory.lastSupport?.system,'lubfy');
  assert.match(broken.body,/error next to a field.*save button/);
  assert.doesNotMatch(broken.body,/Edit the price/);
});

test('package edits use the requested duration and preserve a stated unchanged price', async () => {
  const first = await say('Natumia wotefy je naweza kubadir vifurushi');
  const direct = await say('Nataka unielekeze namna ya kubadili kifurushi mfano nilikuwa natumia masaa12 bila kikomo sasa nataka niweke masaa 24 bila kikomo',first.memory);
  assert.match(direct.body,/Edit package.*1 day.*saa 24.*Data limit type.*Unlimited.*Hifadhi/);
  const retried = await say('Mbona huelewi nataka unielekeze namna ya kubadili kifurushi',direct.memory,[
    {direction:'inbound',body:'Nataka kubadili kifurushi kutoka masaa 12 kwenda masaa 24 bila kikomo'},
  ]);
  assert.match(retried.body,/Edit package.*1 day.*Unlimited.*Hifadhi/);
  const history = [{direction:'inbound',body:'Mbona huelewi nataka unielekeze namna ya kubadili kifurushi'}];
  const recovered = await say('Kutoka masaa 12 bila kikomo kwa sh 1000 kwenda masaa 24 bila kikomo kwa sh 1000',
    {lastSupport:{system:'wotefy',problem:'kubadili kifurushi'},handoffPending:true}, history);
  assert.match(recovered.body,/1 day.*Unlimited.*Acha bei iwe TZS 1,000/);
  assert.equal(recovered.handoff,undefined);
  const different = await say('How do I edit my LubFy hotspot package from 6 hours to 8 hours?');
  assert.match(different.body,/Adjust.*480 minutes.*Custom/);
  const capped = await say('Nataka kubadili kifurushi cha WoteFy kutoka saa 12 bila kikomo kwenda saa 24 na data 2 GB');
  assert.match(capped.body,/1 day.*saa 24.*2 GB.*Total Data.*Data limit/);
  assert.doesNotMatch(capped.body,/Data limit type.*Unlimited/);
});

test('hotspot discovery distinguishes notifying arrivals from showing the portal', async () => {
  const discovery = await say('Napenda kufahamu ni njia gani mtakuja nayo itakayotusaidia kuwapa taarifa wateja wapya kuwa kuna huduma ya internet mahali alipo');
  assert.match(discovery.body,/kabla ya kujiunga.*bango.*jina.*Portal/);
  const place = await say('Eneo langu liko kigamboni maweni',discovery.memory);
  assert.match(place.body,/site yako ya kigamboni maweni.*bango.*wageni/);
  const idea = await say('Angeweza kupata sms ya kumjulisha kuna huduma ingekuwa nzuri sana kupata watu wengi zaidi',place.memory);
  assert.match(idea.body,/Sina uthibitisho.*SMS/);
  const qrFollowUp = await say('Na QR?',place.memory);
  assert.match(qrFollowUp.body,/QR ya kujiunga na mtandao wa wageni.*simu ambayo bado haijaunganishwa/);
  const oldChat = await say('Eneo langu liko kigamboni maweni',{},[
    {direction:'inbound',body:'Nifanye nini kuwapa taarifa wateja kuhusu Wi-Fi mahali alipo?'},
  ]);
  assert.match(oldChat.body,/site yako ya kigamboni maweni/);
  const sms = await say('Eneo husika ni pale mtu akifika eneo langu apate sms kny simu yake kwamba kuna huduma yangu',discovery.memory);
  assert.match(sms.body,/Sina uthibitisho.*SMS.*amefika karibu.*wajiandikishe/);
  const correction = await say('Sio hadi aingie kny WiFi',sms.memory);
  assert.match(correction.body,/kabla ya kujiunga.*bango/);
  const en = await say('Can visitors receive a text message when they arrive near my hotspot?');
  assert.match(en.body,/can’t confirm.*text.*arrived nearby.*opt in/);
  const qr = await say('Can I have a QR that opens my Wi-Fi portal?');
  assert.match(qr.body,/public Wi-Fi portal URL/);
  const order = await say('Bei ya EAP 650 ni ngapi?',discovery.memory);
  assert.equal(order.memory.dashboardQuestion,undefined);
});

test('a venue comparison extends a Wi-Fi business discussion without repeating startup advice', async () => {
  const history = [{ direction: 'inbound', body: 'Nataka kuanza biashara ya Wi-Fi' }];
  const response = await say('Nataka kutafuta kijiwe kizuri cha boda au cha kahawa', {}, history);
  assert.match(response.body, /boda.*husubiri.*kahawa.*ameridhia/);
  assert.doesNotMatch(response.body, /mapato na gharama|Unalenga mtaa gani/);
});

test('mixed distance units trigger a clarification without advancing an unrelated support case', async () => {
  const support = { system: 'wotefy', waitingFor: 'problem' };
  const question = await say('Ni kifaa gani ambacho kinaweza kwenda umbali wa kilomera250 hadi mia300 na kinasapoti kifaa chenu', { support });
  assert.match(question.body, /mita 250–300.*kilomita 250–300/);
  assert.equal(question.handoff, undefined);
  assert.deepEqual(question.memory.support, support);
  assert.equal(question.memory.facts.coverage_m, undefined);
  const metres = await say('Mita mkuu', question.memory);
  assert.match(metres.body, /mita 250–300.*maeneo mawili.*eneo lote/);
  assert.equal(metres.memory.facts.coverage_m, '300');
  const area = await say('Eneo lote', metres.memory);
  assert.match(area.body, /access point.*simu/);
  const kilometres = await say('Kilomita', question.memory);
  assert.match(kilometres.body, /kilomita 250–300.*mtoa huduma/);
  const english = await say('Which device will cover 2 km to 3 metres?', { language: 'en' });
  assert.match(english.body, /metres.*kilometres/);
  const consistent = await say('Which device will cover 2 km to 3000 metres?', { language: 'en' });
  assert.equal(consistent.memory.coverageExtension?.unitRange, undefined);
});

test('extending a network continues through a short yes, distance, and building layout', async () => {
  const memory = { language: 'sw', lastQuote: 'MIKROTIK HAP AX2', product: { id: 'hap', name: 'MIKROTIK HAP AX2' } };
  const request = await say('Na kifaa kingine cha kuongeza umbali wa intranet', memory);
  assert.match(request.body, /access point.*router uliyonayo/s);
  assert.match(request.body, /takribani mita ngapi/);
  const acknowledgement = await say('Ndy', request.memory);
  assert.match(acknowledgement.body, /takribani mita ngapi/);
  assert.doesNotMatch(acknowledgement.body, /HAP AX2|stock/);
  const originalHistory = [
    { direction: 'inbound', body: 'Na kifaa kingine cha kuongeza umbali wa intranet' },
    { direction: 'outbound', body: 'Unatafuta kifaa cha kusambaza Wi-Fi au router ya kuunganisha intaneti?' },
  ];
  const restored = await say('Ndy', memory, originalHistory);
  assert.match(restored.body, /takribani mita ngapi/);
  assert.doesNotMatch(restored.body, /HAP AX2|stock/);
  assert.match((await say('Kama mita 80', memory, originalHistory)).body, /mita 80.*jengo hilohilo/);
  assert.doesNotMatch((await say('Bei ya waya wa mita 80', memory, originalHistory)).body, /jengo hilohilo/);
  const distance = await say('Kama mita 80', acknowledgement.memory);
  assert.match(distance.body, /mita 80.*jengo hilohilo au jengo lingine/);
  const bare = await say('80', acknowledgement.memory);
  assert.match(bare.body, /mita 80.*jengo hilohilo au jengo lingine/);
  assert.equal(bare.memory.facts.coverage_m, '80');
  const km = await say('Km moja', acknowledgement.memory);
  assert.match(km.body, /kilomita 1.*maeneo mawili.*eneo lote/);
  assert.equal(km.memory.facts.coverage_m, '1000');
  assert.equal((await say('80', memory)).memory.coverageExtension, undefined);
  const bridge = await say('Majengo mawili', distance.memory);
  assert.match(bridge.body, /point-to-point.*access point.*bila kizuizi/);
  assert.match((await say('Hapana', bridge.memory)).body, /imezibwa.*mahali pengine/);
  assert.match((await say('Kuna miti katikati', bridge.memory)).body, /imezibwa.*mahali pengine/);
  assert.match((await say('Yanaonana vizuri', bridge.memory)).body, /njia iliyo wazi.*point-to-point/);
  const local = await say('Jengo moja', distance.memory);
  assert.match(local.body, /access point.*waya.*router uliyonayo/);
  assert.match((await say('Ndio mkuu', local.memory)).body, /access point.*waya.*router uliyonayo/);
  assert.match((await say('Ndio naweza kupitisha waya', local.memory)).body, /access point.*waya.*router uliyonayo/);
  const wireless = await say('Siwezi kupitisha waya', local.memory);
  assert.match(wireless.body, /mesh inayooana/);
  assert.doesNotMatch(wireless.body, /CAT 6|TZS/);
  const cablePrice = await say('Bei ya waya wa mita 80', local.memory);
  assert.doesNotMatch(cablePrice.body, /mesh inayooana|Basi unaweza kuunganisha/);
  const english = await say('What can I add to extend my Wi-Fi?', { language: 'en' });
  assert.match(english.body, /access point.*how far/s);
  const anotherBuilding = await say('Another building', english.memory);
  const obstruction = await say('There are trees in the way', anotherBuilding.memory);
  assert.match(obstruction.body, /path is blocked.*mounting points/);
});

test('mesh follow-ups remember placement and keep AP spacing separate from coverage', async () => {
  const question = 'I need to extend my Access Point ( Meshing)';
  const initial = await say(question, { preferredLanguage: 'en', facts: { coverage_m: '250' } });
  assert.match(initial.body, /Will the APs be indoors or outdoors\?/);
  const history = [
    { direction: 'inbound', body: question },
    { direction: 'outbound', body: initial.body },
  ];
  for (const placement of ['Out doors', 'out-doors', 'Outdoors', 'Outside']) {
    const follow = await say(placement, initial.memory, history);
    assert.match(follow.body, /outdoors.*How far apart are the planned AP locations\?/);
    assert.equal(follow.memory.facts.place, 'outdoor');
    assert.equal(follow.memory.requirements.environment, 'outdoor');
    assert.equal(follow.memory.meshSpacingPending, true);
    const continuedHistory = [...history, { direction: 'inbound', body: placement }, { direction: 'outbound', body: follow.body }];
    for (const reply of ['65 metres', '65m', '65', '65m between APs']) {
      const spaced = await say(reply, follow.memory, continuedHistory);
      assert.match(spaced.body, /65 metres between the APs.*model is your current access point/);
      assert.equal(spaced.memory.meshSpacingMeters, 65);
      assert.equal(spaced.memory.facts.coverage_m, '250');
      assert.equal(spaced.memory.requirements.coverageMeters, undefined);
      assert.equal(spaced.memory.meshSpacingPending, undefined);
    }
    const cable = await say('How much is 65 metres of cable?', follow.memory, continuedHistory);
    assert.equal(cable.memory.meshSpacingMeters, undefined);
  }
  const recovered = await say('In doors', { preferredLanguage: 'en' }, history);
  assert.match(recovered.body, /indoors.*How far apart/);
  assert.equal(recovered.memory.requirements.environment, 'indoor');
  const local = await say('nje mkuu', { planning: 'mesh', preferredLanguage: 'sw' });
  assert.match(local.body, /nje.*umbali gani kati ya sehemu za kuweka AP/);
  assert.equal((await say('80', { preferredLanguage: 'en' })).memory.meshSpacingMeters, undefined);
});

test('rental Wi-Fi advice covers the layout before billing and continues with a building answer', async () => {
  const answer = await say('Hivi ruijie AP inafaa kwneye nyumba za wapangaji nikiweka');
  assert.match(answer.body,/wapangaji.*vyumba.*kuta/);
  assert.match(answer.body,/LubFy.*modeli na firmware.*WoteFy/s);
  assert.equal(answer.memory.survey.waitingFor,'site');
  const follow = await say('Jengo moja',answer.memory);
  assert.match(follow.body,/jengo moja.*watu wangapi/i);
  assert.equal(follow.memory.survey.waitingFor,'users');
  const omada = await say('Would TP-Link Omada access points work for apartments?',{language:'en'});
  assert.match(omada.body,/tenants.*floors.*walls/);
  assert.match(omada.body,/WoteFy.*Omada Controller/);
});

test('a safe WhatsApp name or handle gives a personal greeting once in a day', async () => {
  const named = { ...chat(), customer_name: 'Asha Juma 🌿' };
  const first = await customerTurn(client, named, 'Habari', []);
  assert.match(first.body, /^Habari, Asha!/);
  assert.doesNotMatch((await customerTurn(client, { ...named, memory: first.memory }, 'Habari', [])).body, /Asha/);
  assert.match((await customerTurn(client, { ...chat(), customer_name: '@asha_net' }, 'Hello', [])).body, /@asha_net/);
  assert.doesNotMatch((await customerTurn(client, { ...chat(), customer_name: 'asha@example.test' }, 'Hi', [])).body, /asha/);
  const introduction = await customerTurn(client, named, 'Niite Zuri', []);
  assert.match(introduction.body, /Zuri/);
  assert.equal(introduction.memory.preferredName, 'Zuri');
});

test('a model or product code is optional when asking for help choosing a device', async () => {
  const quote = await say('Nahitaji proforma');
  assert.match(quote.body, /picha ya kifaa au lebo/);
  assert.doesNotMatch(quote.body, /SKU/);
  const noModel = await say('Sijui modeli yake', quote.memory);
  assert.match(noModel.body, /unataka kifaa kifanye nini/);
  assert.equal(noModel.memory.documentRequest?.kind, 'quote');
  assert.match((await say('SKU ndio nini?', noModel.memory)).body, /namba ya kumbukumbu/);
});

test('brand and model replies after an existing-device question continue identification and setup', async () => {
  const history = [{ direction:'outbound', body:'Unatumia brand na model gani ya kifaa, na eneo lako lina ukubwa gani?' }];
  const brand = await say('Tp link omada', {}, history);
  assert.match(brand.body, /chapa Tp link omada.*chini au nyuma.*Model No\./);
  assert.equal(brand.memory.deviceIdentification.purpose, 'help');
  assert.equal(brand.memory.product, undefined);
  const where = await say('Wap ten', brand.memory);
  assert.match(where.body, /stika iliyo chini au nyuma/);
  const speed = await say('AC1200', where.memory);
  assert.match(speed.body, /daraja la Wi-Fi/);
  const model = await say('Model EAP 650', speed.memory);
  assert.equal(model.memory.deviceIdentification.model, 'EAP 650');
  const setup = await say('Nataka kuiunganisha na WoteFy', model.memory);
  assert.match(setup.body, /Omada Controller.*EAP 650/s);
  assert.equal(setup.stage, undefined);
  const oldPrompt = [{ direction:'outbound', body:'Nimesoma AC1200 kwenye picha. Bado sijathibitisha bei na stock ya modeli hiyo. Unaweza kuthibitisha modeli kamili iliyo kwenye lebo?' }];
  const recovered = await say('Wap ten', {}, oldPrompt);
  assert.match(recovered.body, /Model No\./);
  assert.equal(recovered.memory.deviceIdentification.purpose, 'catalog');
  const app = await say('Sina boksi, naiona wapi kwenye app?', recovered.memory);
  assert.match(app.body, /Omada Controller.*Devices.*Model/);
  assert.equal(app.memory.deviceIdentification.purpose, 'catalog');
  assert.equal(app.handoff, undefined);
});

test('a brand answers the pending photo identification instead of opening a product list', async () => {
  const oldPrompt = [{direction:'outbound',body:'Nimesoma EAP22 kwenye picha. Bado sijathibitisha bei na stock ya modeli hiyo. Unaweza kuthibitisha modeli kamili iliyo kwenye lebo?'}];
  const brand = await say('Tp link',{},oldPrompt);
  assert.match(brand.body,/chapa Tp link.*Model No\./);
  assert.equal(brand.memory.deviceIdentification.purpose,'catalog');
  assert.equal(brand.memory.deviceIdentification.brand,'Tp link');
  assert.equal(brand.stage,undefined);
  assert.doesNotMatch(brand.body,/Hizi ni modeli|TZS/);
  const where = await say('Wap ten',brand.memory);
  assert.match(where.body,/stika iliyo chini au nyuma/);
  const className = await say('AC1200',where.memory);
  assert.match(className.body,/daraja la Wi-Fi/);
  assert.equal(className.memory.deviceIdentification.brand,'Tp link');
  const printedBrand = await say('TP Link pembeni imeandikwa tu',where.memory);
  assert.equal(printedBrand.memory.deviceIdentification.brand,'TP Link');
  const withVersion = await say('Ni AC1200 na hardware version V2',printedBrand.memory);
  assert.match(withVersion.body,/AC1200.*daraja la Wi-Fi/);
  assert.equal(withVersion.memory.deviceIdentification.brand,'TP Link');
  const version = await say('V3 kwenye stika',withVersion.memory);
  assert.match(version.body,/toleo la kifaa.*Model No/);
  assert.equal(version.memory.deviceIdentification.model,undefined);
  const confirmed = await say('I can see Archer C6 V3 on the label',{...version.memory,language:'en'});
  assert.match(confirmed.body,/ARCHER C6/);
  assert.doesNotMatch(confirmed.body,/price.*in stock/);
  const switched = await say('Kazi ya router ni nini?',brand.memory);
  assert.match(switched.body,/Router inaunganisha/);
});

test('adding a device starts setup in the customer language, while a failed add stays in support', async () => {
  const add = await say('Natak kuadd device', { language:'en', systemInUse:'wotefy' });
  assert.match(add.body,/modeli kamili.*lebo/);
  assert.equal(add.memory.language,'sw');
  assert.equal(add.memory.setup.system,'wotefy');
  const next = await say('Tp link omada', add.memory);
  assert.match(next.body,/Omada Controller/);
  assert.equal(next.memory.setup.family,'omada');
  const failed = await say("I can't add a device on WoteFy", {});
  assert.match(failed.body,/In WoteFy.*selected the site.*already listed/);
  assert.doesNotMatch(failed.body,/PENDING|Kupitia|kuadopt/);
  assert.equal(failed.memory.support.problem,"I can't add a device");
  assert.equal(failed.memory.support?.system ?? failed.memory.lastSupport?.system,'wotefy');
  assert.equal(failed.memory.setup,undefined);
  const thanks = await say('Ahsante sana', {language:'en',support:{waitingFor:'system'}});
  assert.equal(thanks.body,'Karibu sana!');
  assert.equal(thanks.memory.support.waitingFor,'system');
});

test('Omada AP advice distinguishes the internet router from the controller and voucher setup', async () => {
  const router = await say('Nina weza conect Ap ya Omada bila kuwa na Mikrtotik?');
  assert.match(router.body, /bila router ya MikroTik.*Standalone Mode.*kuuza vocha/s);
  const controller = await say('sina Omada Controller', router.memory);
  assert.match(controller.body, /Standalone Mode.*WoteFy au LubFy.*Omada Controller/s);
  assert.equal(controller.memory.setup.waitingForOmadaUse, true);
  const voucher = await say('Nataka kuuza vocha za WoteFy', controller.memory);
  assert.match(voucher.body, /portal ya WoteFy.*Omada Controller.*iliyohostiwa/);
  assert.doesNotMatch(voucher.body, /Standalone Mode/);
  const ordinary = await say('Wi-Fi ya kawaida', controller.memory);
  assert.match(ordinary.body, /Standalone Mode/);
  assert.doesNotMatch(ordinary.body, /vocha|portal/);
  const english = await say('Do I need an Omada Controller for basic Wi-Fi?', { language: 'en' });
  assert.match(english.body, /ordinary Wi-Fi.*Standalone Mode/);
});

test('an additional Omada AP reuses an existing site’s billing with a separate path for another site', async () => {
  const exact = 'Vip nikitaka kuongeza acces point nyingine ikiwa mwanzoni niliwekewa billing system kwenye omada je hiyo accespoint nilazima iwekewe billing system tens';
  const current = {language:'sw',systemInUse:'wotefy'};
  const extra = await say(exact,current);
  assert.match(extra.body,/site ileile.*billing iliyopo.*WLAN Group.*SSID.*portal.*mpango/);
  assert.doesNotMatch(extra.body,/POST |server\.ssdomada|SSID mpya wazi/);
  assert.equal(extra.handoff,undefined);
  const adoption = await say('Nai adopt vipi?',extra.memory);
  assert.match(adoption.body,/Devices.*MAC.*Pending.*Adopt/);
  const another = await say('Kama iko site nyingine je?',adoption.memory);
  assert.match(another.body,/site mpya.*portal.*mpango/);
  assert.equal(another.memory.omadaExpansion.site,'different');
  const missing = await say('Ile site ileile lakini sioni kifaa',another.memory);
  assert.match(missing.body,/PoE.*Devices.*MAC.*iko mbali/);
  assert.equal(missing.memory.omadaExpansion.site,'same');
  assert.equal(missing.handoff,undefined);
  const local = await say('Mtandao huo huo',missing.memory);
  assert.match(local.body,/DHCP.*Devices.*VLAN/);
  const remote = await say('Iko mbali',missing.memory);
  assert.match(remote.body,/WoteFy.*Devices.*Add device.*Inform URL/);
  const alternatePlatform = await say('Ndio ila kwenye LubFy je?',another.memory);
  assert.equal(alternatePlatform.memory.omadaExpansion.system,'lubfy');
  const unrelated = await say('LubFy ni nini?',extra.memory);
  assert.equal(unrelated.memory.omadaExpansion,undefined);
  const newSite = await say('Does a second Omada AP for a new site need a separate LubFy subscription?',{language:'en'});
  assert.match(newSite.body,/new site.*linked to billing.*site and device limits/);
  const context = await say('What about adding another access point to the billing system?',{language:'en'},[
    {direction:'inbound',body:'I already have an Omada AP on this site'},
  ]);
  assert.match(context.body,/same site.*existing billing setup/);
  const englishAdoption = await say('How do I adopt it?',context.memory);
  assert.match(englishAdoption.body,/Devices.*MAC.*Pending.*Adopt/);
  const failed = await say("I can't add another Omada access point to the billing system on WoteFy",current);
  assert.match(failed.body,/selected the site.*already listed/);
});

test('a short power cycling report starts a useful check before handing off', async () => {
  const add = await say('Natak kuadd device', {language:'en'});
  const report = await say('Inawaka inazima',add.memory);
  assert.match(report.body,/taa ya power.*Wi-Fi/);
  assert.equal(report.memory.language,'sw');
  assert.equal(report.memory.support.waitingFor,'check');
  assert.equal(report.memory.support.problem,'Inawaka inazima');
  assert.equal(report.handoff,undefined);
  const platform = await say('Wotefy',report.memory);
  assert.equal(platform.memory.support.system,'wotefy');
  assert.match(platform.body,/taa ya power/);
  const check = await say('Taa ya power nayo inazima',platform.memory);
  assert.equal(check.handoff,true);
  assert.equal(check.memory.lastSupport.system,'wotefy');
  assert.equal(check.memory.lastSupport.problem,'Inawaka inazima');
  assert.match(check.memory.lastSupport.checkResult,/Taa ya power nayo/);
  const alternate = await say('Router inawaka kisha inazima', {language:'en'});
  assert.match(alternate.body,/taa ya power/);
  const nonDevice = await say('Wi-Fi inawaka inazima kwenye simu');
  assert.doesNotMatch(nonDevice.body,/Tuangalie umeme kwanza/);
});

test('a commission amount request and confirmation stay tied to the agent programme', async () => {
  const request = 'Nataka kujuwa malipo ya Commission kwa Agent yanakuwaje?';
  const info = await say(request);
  assert.match(info.body,/wallet.*Available/);
  const history = [{direction:'inbound',body:request},{direction:'outbound',body:info.body}];
  const rate = await say('Nahitaji kujuwa kiasi cha malipo',info.memory,history);
  assert.match(rate.body,/timu.*kiwango cha commission/);
  assert.equal(rate.handoff,undefined);
  const consent = await say('Ndio mkuu',rate.memory,[...history,{direction:'outbound',body:rate.body}]);
  assert.equal(consent.handoff,true);
  assert.match(consent.memory.documentSummary,/kiwango cha commission/);
  assert.equal(consent.memory.commissionCheck.requested,true);
  const phone = await say('Kwa simu',consent.memory,[{direction:'outbound',body:consent.body}]);
  assert.equal(phone.handoff,true);
  assert.match(phone.memory.documentSummary,/anapendelea kupigiwa simu/);
  assert.equal((await say('Kwa simu',phone.memory,[{direction:'outbound',body:phone.body}])).handoff,undefined);
  const legacy = await say('Ndio',{},[{direction:'outbound',
    body:'Ungependa nielekeze swali hili kwa timu ili wakuthibitishie kiwango cha commission kinachotumika?'}]);
  assert.equal(legacy.handoff,true);
  const direct = await say('Fikisha ujumbe wangu kwa team malipo ya commission exactly ni kiasi gani?');
  assert.equal(direct.handoff,true);
  const legacyPhone = await say('Kwa simu',{},[{direction:'outbound',
    body:'Nitaipeleka swali lako kwa team ya malipo ili wakuthibitishie kiasi halisi cha commission. Je, unahitaji jibu la haraka kwa simu au kwa ujumbe?'}]);
  assert.match(legacyPhone.memory.documentSummary,/kupigiwa simu/);
  const english = await say('How much commission do agents earn on LubFy?');
  const confirmed = await say('Yes please',english.memory,[{direction:'outbound',body:english.body}]);
  assert.match(confirmed.memory.documentSummary,/LubFy/);
  const unrelated = await say('Ndiyo',rate.memory,[{direction:'outbound',body:'Do you also want more equipment options?'}]);
  assert.equal(unrelated.handoff,undefined);
});

test('the Wi-Fi business messages from WhatsApp start a beginner consultation', async () => {
  const opening = await say('mimi nipo kigoma ila nipo kigoma mjini nawaza nianze biashara ya ya wifi billing system ila sijui nianzie wap sina vifaa ila sina elimu ya biashara hii unanishaulije');
  assert.match(opening.body, /Kigoma mjini.*eneo moja/);
  assert.match(opening.body, /hostel, soko, makazi/);
  assert.doesNotMatch(opening.body, /Karibu\. Niambie unahitaji nini/);
  const short = await say('Nataka nianze Biashara ya kuuza WiFi');
  assert.equal(short.memory.survey.waitingFor, 'site');
  assert.doesNotMatch(short.body, /Growth|subscription|packages zinazopatikana/i);
  const equipment = await say('Device bei gani', short.memory);
  assert.match(equipment.body, /Router.*access point/);
  assert.match(equipment.body, /hostel, soko, makazi/);
  assert.equal(equipment.memory.product, undefined);
  const next = await say('Hostel', short.memory);
  assert.equal(next.memory.survey.waitingFor, 'users');
  assert.match(next.body, /watu wangapi/);
});

test('a vague complaint collects symptoms first and an account email can arrive after handoff', async () => {
  const first = await say('Nina shida ya mfumo wa WoteFy');
  assert.equal(first.memory.support?.problem, undefined);
  assert.doesNotMatch(first.body, /email/i);
  const detail = await say('Siwezi kuingia kwenye dashboard', first.memory);
  assert.match(detail.body, /ujumbe unaoonekana/);
  const waiting = await say('Sawa ngoja nijaribu', detail.memory);
  assert.equal(waiting.memory.support?.waitingFor, 'check');
  assert.equal(waiting.handoff, undefined);
  const handoff = await say('Inaandika invalid credentials', waiting.memory);
  assert.equal(handoff.handoff, true);
  assert.match(handoff.memory.lastSupport.checkResult, /invalid credentials/);
  assert.match(handoff.body, /Ukiweza, tuma email/);
  const email = await say('Email yangu ni Asha@Example.Test', { ...handoff.memory, handoffPending: true });
  assert.equal(email.memory.lastSupport.email, 'asha@example.test');
  assert.match(email.body, /Nimeongeza email/);
});

test('a direct request for a human routes to staff with the support issue intact', async () => {
  const previous = { support: { system: 'lubfy', problem: 'Login inagoma', waitingFor: 'check' } };
  const reply = await say('Naomba mhudumu', previous);
  assert.equal(reply.handoff, true);
  assert.equal(reply.memory.lastSupport?.problem, 'Login inagoma');
});

test('a support check answers a how-to question and closes on conversational confirmation', async () => {
  const symptom = await say('WoteFy vifaa vyangu vinawaka na kuzima');
  const help = await say('Sawa, naangaliaje hiyo taa?', symptom.memory);
  assert.match(help.body, /alama ya umeme/);
  assert.equal(help.handoff, undefined);
  assert.equal(help.memory.support.waitingFor, 'check');

  const pending = await say('Nitaangalia nikifika site mkuu', help.memory);
  assert.equal(pending.handoff, undefined);
  assert.equal(pending.memory.support.waitingFor, 'check');
  const confirmation = await say('Asante, sasa imefanya kazi mkuu!', pending.memory);
  assert.equal(confirmation.confirmedSupportCheck, true);
  assert.equal(confirmation.memory.supportUpdate.status, 'resolved');
  assert.match(confirmation.memory.lastSupport.problem, /vinawaka na kuzima/);
  const status = await say('Mmefikia wapi na tatizo langu?', confirmation.memory);
  assert.match(status.body, /Kesi imefungwa/);
  const next = await say('LubFy siwezi kuingia kwenye dashboard', confirmation.memory);
  assert.equal(next.memory.supportUpdate, undefined);
  assert.equal(next.memory.support.system, 'lubfy');
});

test('mixed feedback after a check retains the unresolved observation', async () => {
  const symptom = await say('WoteFy vifaa vyangu vinawaka na kuzima');
  const feedback = await say('Kimoja kimewaka lakini kile cha nje bado kinajizima', symptom.memory);
  assert.equal(feedback.handoff, true);
  assert.equal(feedback.confirmedSupportCheck, undefined);
  assert.match(feedback.memory.lastSupport.checkResult, /kile cha nje/);
});

test('support distinguishes multiple devices and accepts an email already provided in the chat', async () => {
  const one = await say('Nina tatizo kwenye LubFy');
  assert.doesNotMatch(one.body, /email/i);
  const two = await say('Nina vifaa vitatu', one.memory);
  assert.match(two.body, /kipi kati ya hivyo/i);
  assert.equal(two.memory.support?.problem, undefined);
  const three = await say('Kile cha nje kinajizima', two.memory);
  assert.match(three.memory.lastSupport?.problem ?? three.memory.support?.problem ?? '', /kile cha nje/i);
  assert.doesNotMatch(three.memory.lastSupport?.problem ?? '', /vifaa vitatu/);

  const known = { support: { problem: 'LubFy imegoma ku-sync', system: 'lubfy', waitingFor: 'email' } };
  const saved = await say('imeli yangu ile ile', known, [{direction:'inbound',body:'customer@example.test'}]);
  assert.equal(saved.memory.lastSupport?.email, 'customer@example.test');
});

test('a kilometre planning request and its follow-up keep the distance and clarify the network layout', async () => {
  const one = await say('Nawaza nipo na kilometer 1 huku iringa nataka kufunga vifaa vya internet unanishauri nini');
  assert.match(one.body, /1000/);
  assert.doesNotMatch(one.body, /TYPE A|TZS/);
  const two = await say('Na kwaeneo ilo unafikilia nitumie eap gani au ap gani', one.memory);
  assert.match(two.body, /1000/);
  assert.doesNotMatch(two.body, /mita ngapi/);
});

test('the monthly system fee overrides the hardware quote and preserves the MikroTik platform on follow-up', async () => {
  const one = await say('Sasa vp bei za mfumo kwa mwezi natumia microtick na ninatakiwa kutumia mfumo upi',
    {product:{id:'eap', name:'EAP 650'}, awaitingService:true});
  assert.equal(one.memory.plan.kind, 'subscription');
  assert.equal(one.memory.system, 'lubfy');
  assert.doesNotMatch(one.body, /SKU|installation|unaulizia bidhaa/i);
  const two = await say('Naulizia kwa mwezi nalipia shingap mfumo', one.memory);
  assert.equal(two.memory.system, 'lubfy');
  assert.doesNotMatch(two.body, /SKU|unaulizia bidhaa/i);
});

test('a bare problem word is the reason the customer came, so it is answered', async () => {
  for (const text of ['Tatizo', 'Shida', 'Problem', 'Portal haifunguki']) {
    const reply = await say(text);
    assert.notEqual(reply.body, '', text);
    // A support opener is met with a support question, never a price list.
    assert.match(reply.body, /shida|tatizo|mfumo|WoteFy|LubFy/i, text);
    assert.doesNotMatch(reply.body, /SKU|TZS|bidhaa gani/i, text);
  }
  // A bare address is a request for help, never idle chatter.
  assert.notEqual((await say('suachiti@gmail.com')).body, '');
});

test('a bare system name asks whether they want to join or need help', async () => {
  const reply = await say('Wotefy');
  assert.match(reply.body, /kujiunga/);
  assert.match(reply.body, /tatizo/);
  // The same word while a problem is being collected is the answer to "which system?", so
  // it must not restart the conversation.
  const intake = await say('Wotefy', { support: { waitingFor: 'system' } });
  assert.doesNotMatch(intake.body, /Unataka kujiunga/);
});

test('a monthly fee typed as "mwez" is a plan question, not a product search', async () => {
  const reply = await say('Sasa vp bei za mfumo kwa mwez natumia microtick na nina takiwa kutumia mfumo upi');
  assert.equal(reply.memory.plan?.kind, 'subscription');
  assert.equal(reply.memory.system, 'lubfy');
  assert.doesNotMatch(reply.body, /SKU|unaulizia bidhaa/i);
});

test('a market-wide billing comparison gives hardware fit without claiming a ranking', async () => {
  const ranking = await say('Ni mfumo gani wa Billing system namb moja unaofanya vzr apa Tanzania');
  assert.match(ranking.body, /WoteFy.*Omada.*LubFy.*MikroTik, Cudy au UniFi.*modeli/);
  const stale = await say('Ni mfumo gani wa Billing system namb moja unaofanya vzr apa Tanzania', {
    language: 'sw', dashboardQuestion: 'site_discovery', facts: { equipment: 'MikroTik' },
    product: { id: 'older-quote', name: 'TP LINK EAP 650' },
  });
  assert.match(stale.body, /Sina takwimu.*WoteFy.*LubFy.*Tayari una router/);
  assert.doesNotMatch(stale.body, /EAP 650|SMS/);
  const noEquipment = await say('Bado sina vifaa mkuu', stale.memory);
  assert.match(noEquipment.body, /eneo la kwanza.*hostel/);
  assert.equal(noEquipment.memory.survey.waitingFor, 'site');
  assert.match((await say('hostel', noEquipment.memory)).body, /hostel.*watu wangapi/i);
  const englishRanking = await say('What is the number one billing platform in Tanzania?', { language: 'en', product: { id: 'old', name: 'CUDY WR3000' } });
  assert.match(englishRanking.body, /verified data to rank.*WoteFy.*LubFy/);
  assert.doesNotMatch(englishRanking.body, /WR3000/);
  const neutral = await say('I have a UniFi controller');
  assert.match(neutral.body, /already have that equipment/);
  const answered = await say('I have a UniFi controller',ranking.memory);
  assert.match(answered.body, /recommend \*LubFy\*/);
  assert.match((await say('Cudy',ranking.memory)).body, /ningependekeza \*LubFy\*/);
  const owned = await say('Mfumo upi utanifaa?', {
    facts: { equipment: 'CUDY AP' }, product: { id: 'eap', name: 'EAP 650' },
  });
  assert.match(owned.body, /ningependekeza \*LubFy\*/);
  const continuing = await say('Which system is better for my Omada equipment?', {systemInUse:'lubfy'});
  assert.match(continuing.body, /recommend \*LubFy\*.*already use/);
});

test('naming the system does not repeat the same question, and "same email" is not asked again', async () => {
  const one = await say('Tatizo');
  const two = await say('Wotefy', one.memory);
  assert.notEqual(two.body, one.body);
  assert.match(two.body, /WoteFy/);
  assert.equal(two.memory.support?.system, 'wotefy');
  const three = await say('imeli yang ndo ile ile kaka', two.memory);
  assert.doesNotMatch(three.body, /Nipe email/);
  assert.notEqual(three.body, two.body);
  assert.match(three.body, /email ya awali/);
});

test('onboarding asks which equipment is in use and never requests a support email', async () => {
  const first = await say('Nataka kujiunga');
  assert.equal(first.memory.onboarding, true);
  assert.match(first.body, /router au access point/);
  const second = await customerTurn({ query: async (sql) => ({rows:sql.includes('AND id=$1') ? [{content:'Hatua za usajili za LubFy',source_url:null}] : []}) },
    chat(first.memory), 'Natumia MikroTik', []);
  assert.match(second.body, /usajili za LubFy/);
  assert.equal(second.memory.onboarding, undefined);
});

test('a LubFy admin alert is not answered with a price list', async () => {
  const notice = `💸 *Withdrawal request*\n\n🏢 Reseller\n💰 TZS 8,000 (mobile)\n\n👉 http://lubfy.online/admin/withdrawal`;
  const reply = await say(notice, { plan: { kind: 'wifi' }, system: 'lubfy', quoteFor: 'plan' });
  assert.equal(reply.body, '');
  assert.equal(reply.memory.plan.kind, 'wifi');
});

test('automated replies and renewal notices leave the conversation intact', async () => {
  const memory = { system: 'lubfy', handoffPending: true, lastSupport: { problem: 'Simu hazirudi kwenye Wi-Fi.' } };
  const notices = [
    '*Auto Reply*\nWelcome, thank you for contacting me, I will get back to you shortly.\nwhatauto.ai',
    '"Habari!\n\nTumekumiss mtandaoni! Rudi kwenye intaneti. Lipia huduma yako leo na uendelee kufurahia intaneti.\nLipia sasa: https://example.test/pay?campaign=renew',
    'Hello!\n\nWe missed you. Come back and enjoy your service.\nRenew now: https://example.test/renew',
  ];
  for (const notice of notices) {
    const reply = await say(notice, memory);
    assert.equal(reply.body, '');
    assert.deepEqual(reply.memory, memory);
  }
  const customer = await say(notices[1] + '\n\nNauliza, Wi-Fi billing ni nini?', memory);
  assert.match(customer.body, /Wi.Fi|vocha/i);
  assert.notEqual(customer.body, '');
});

test('an app promotion is removed without swallowing the customer’s own message', async () => {
  const { platformNotice, stripPromotionalNotice } = await import('../dist/customer-text.js');
  const download = '"Habari!\n\nHuduma zote zipo mkononi mwako. Nunua vifurushi, simamia akaunti yako na upate ofa maalum kupitia My Network App.\nPakua sasa: https://example.test/app?campaign=mobile';
  const english = 'Hello!\nManage your account, track data usage and access special offers in our app.\nDownload now: https://example.test/app';
  const question = 'Nahitaji kuanza biashara ya Mfumo wa vocha';
  assert.equal(platformNotice(download), true);
  assert.equal(platformNotice(english), true);
  assert.equal(stripPromotionalNotice(download + '\n\n' + english), '');
  assert.equal(stripPromotionalNotice(download + '\n\n' + question), question);
  assert.equal(stripPromotionalNotice(question + '\n\n' + download), question);
  assert.equal(stripPromotionalNotice(download + ' ' + question), question);
  const personal = 'Habari!\nNaomba msaada wa kupakua app, naona ujumbe huu.\nPakua sasa: https://example.test/app';
  assert.equal(platformNotice(personal), false);
  const memory = {system:'lubfy', support:{problem:'Portal haifunguki',waitingFor:'check',system:'lubfy'}};
  const pure = await say(download, memory);
  assert.equal(pure.body, '');
  assert.deepEqual(pure.memory, memory);
  const retained = await say(download + '\n\n' + question);
  assert.match(retained.body, /eneo moja/);
  assert.doesNotMatch(retained.body, /tangazo|ofa maalum|Network App/i);
});

test('support timing follows the handoff without restarting intake', async () => {
  const memory = { language: 'sw', handoffPending: true, lastSupport: {
    system: 'lubfy', problem: 'Simu nyingine haziunganishwi tena baada ya kutolewa kwenye mtandao.',
  } };
  const { supportReceipt, supportResponseTime } = await import('../dist/support.js');
  const sw = value => value;
  const history = [{ direction: 'outbound', body: supportReceipt(memory.lastSupport, sw) }];
  for (const question of ['Kwa muda gani', 'Itachukua muda gani mkuu?', 'Timu itanijibu lini?']) {
    const reply = await say(question, memory, history);
    assert.match(reply.body, /Sina muda uliothibitishwa.*foleni ya msaada/);
    assert.deepEqual(reply.memory.lastSupport, memory.lastSupport);
    assert.equal(reply.memory.handoffPending, true);
    assert.equal(reply.handoff, undefined);
  }
  const english = await say('How long will it take?', { ...memory, preferredLanguage: 'en' }, [
    { direction: 'outbound', body: supportReceipt(memory.lastSupport, (_sw, en) => en) },
  ]);
  assert.match(english.body, /confirmed response time.*support queue/);
  for (const text of ['Mpaka mda gani', 'Hadi lini mkuu?', 'itachukua mda gani']) {
    assert.match(supportResponseTime(text, memory, sw, '*Ombi lako la msaada limepokelewa*'), /Sina muda uliothibitishwa/);
  }
  assert.equal(supportResponseTime('Kwa muda gani?', memory, sw, 'Kifurushi hicho kinagharimu TZS 10,000.'), undefined);
  assert.equal(supportResponseTime('Timu itanijibu lini?', { ...memory, supportUpdate: { status: 'resolved' } }, sw), undefined);
});

test('creating a customer account is not answered by selling a gateway', async () => {
  const reply = await say('Gateway tunamtengenezea mteja account wapi? Sd omada au lubfy');
  assert.match(reply.body, /dashboard/i);
  assert.match(reply.body, /WoteFy/);
  assert.match(reply.body, /LubFy/);
  assert.doesNotMatch(reply.body, /TZS|SKU|EAP|bei/i);
});

test('an Iringa site survey and investment enquiry gets planning advice', async () => {
  const reply = await say('Hivi ukija iringa mjini ukafanya survaey unashauli ni invest aje kwmeye wifi billing system na vifaa');
  assert.match(reply.body, /Iringa mjini/);
  assert.match(reply.body, /survey.*gharama/s);
  assert.doesNotMatch(reply.body, /SKU|stock/i);
});

test('a profitability question gets business advice, never a product prompt', async () => {
  const reply = await say('nipo kigoma mjini hilo eneo mkiangalia naweza pata faida kwa biashara hii');
  assert.match(reply.body, /faida|biashara|Kigoma/i);
  assert.doesNotMatch(reply.body, /bidhaa gani|SKU|model au SKU/i);
  assert.equal(reply.memory.survey?.town, 'kigoma');
});

test('an informal viability question keeps the neighbourhood and estimates daily sales', async () => {
  const opening = await say('hivi mwanza biashara ya wifi ukiangalia inalipa kweli');
  assert.match(opening.body, /mapato na gharama za kipindi kilekile/);
  assert.equal(opening.memory.survey.waitingFor, 'location');
  const location = await say('Mwanza mkuyuni', opening.memory);
  assert.match(location.body, /Mwanza mkuyuni/);
  assert.equal(location.memory.survey.town, 'Mwanza mkuyuni');
  const venue = await say('Hostel', location.memory);
  assert.match(venue.body, /watanunua vocha kwa siku/);
  const demand = await say('30', venue.memory);
  assert.match(demand.body, /vocha kwa bei gani/);
  assert.equal(demand.memory.requirements?.users, undefined);
  const projection = await say('500', demand.memory);
  assert.match(projection.body, /mapato kabla ya gharama ni TZS 15,000 kwa siku/);
  assert.equal(projection.memory.survey, undefined);
});

test('short answers to the survey continue planning in the same chat', async () => {
  const first = await say('Nahitaji survey ya WiFi');
  const site = await say('Hostel', first.memory);
  assert.match(site.body, /wangapi/);
  const count = await say('kama 80', site.memory);
  assert.equal(count.memory.requirements.users, 80);
  assert.match(count.body, /80.*Hostel/i);
});

test('ambiguous and unavailable product photos cannot quote a previously discussed device', async () => {
  for (const count of [1, 2]) {
    const before = chat({ product: { id: 'old', name: 'Old router' }, lastQuote: 'TZS 123,000' });
    const reply = await customerTurn(client, before, 'Naweza kupata hii kwenu?', [], false, {count});
    assert.match(reply.body, count === 1 ? /lebo/i : /kipi kwanza/i);
    assert.equal(reply.memory.product, undefined);
    assert.doesNotMatch(reply.body, /123,000|Old router/);
  }
});

test('a repeated greeting keeps the open quote and support intake', async () => {
  const memory = { product: { id: 'ap', name: 'EAP 650' }, lastQuote: 'EAP 650 · TZS 200,000',
    support: { system: 'wotefy', problem: 'Kifaa kimezimika', waitingFor: 'email' } };
  const history = [{ direction: 'outbound', body: 'Habari! Karibu.' }];
  for (const message of ['Habari', 'Habari mkuu', 'Habari\nHabari mkuu', 'Hujambo', 'Habari kiongozi']) {
    const reply = await say(message, memory, history);
    assert.match(reply.body, /karibu|kusaidia/i, message);
    assert.equal(reply.memory.lastQuote, memory.lastQuote);
    assert.deepEqual(reply.memory.support, memory.support);
    assert.equal(reply.memory.replyStatus, 'answered');
    assert.equal(reply.stage, undefined);
  }
  assert.match((await say('Asante', memory, history)).body, /karibu sana/i);
});

test('messages without sales keywords receive a response without opening a sale', async () => {
  const dialogue = [{ direction: 'outbound', body: 'Niko hapa kukusaidia.' }];
  const reply = await say('Ningependa kuanza ila sijui nianzie wapi', {}, dialogue);
  assert.ok(reply.body);
  assert.equal(reply.stage, undefined);
  const offTopic = await say('Nimelipa chakula', {}, dialogue);
  assert.match(offTopic.body, /WoteFy au LubFy/);
  assert.equal(offTopic.stage, undefined);
});

test('installation advice follows the selected Omada platform and remembers the device model', async () => {
  const one = await say('Nauliza nafungaje TP-Link EAP650?');
  assert.match(one.body, /WoteFy na LubFy/);
  assert.equal(one.memory.setup.model, 'EAP650');
  const two = await say('WoteFy', one.memory);
  assert.match(two.body, /Omada Controller/);
  assert.match(two.body, /portal ya WoteFy/);
  assert.match(two.body, /Nimepata modeli EAP650/);
  const three = await say('firmware ni v1.2.0', two.memory);
  assert.match(three.body, /EAP650 na firmware 1\.2\.0/);
  assert.match(three.body, /jaribu simu moja/);
  assert.equal(three.memory.setup, undefined);
  assert.equal(three.stage, undefined);
});

test('installation advice checks device family and avoids quoting when the customer asks for steps', async () => {
  const m = await say('Jinsi ya kufunga MikroTik hAP ax2 kwenye LubFy');
  assert.match(m.body, /Add Router/);
  assert.match(m.body, /RouterOS/);
  assert.equal(m.stage, undefined);
  const c = await say('Cudy WR3000 nafungaje kwenye WoteFy?');
  assert.match(c.body, /WoteFy hutumia Omada Controller/);
  assert.doesNotMatch(c.body, /^\*Hatua za mwanzo kwenye WoteFy\*/);
  const unknown = await say('Nafungaje switch hii?');
  assert.match(unknown.body, /modeli kamili/);
});

test('Cudy configuration keeps the model and firmware before asking which authentication modes are available', async () => {
  const start = await say('Helloo chat 😊\nNielekeze namna ya kufanya configuration ya cudy kwenye lubfy', { language: 'sw' });
  assert.match(start.body, /modeli gani kamili.*Cudy/);
  assert.doesNotMatch(start.body, /UAM Server|\/go|herufi 51/);
  assert.equal(start.memory.setup.family, 'cudy');
  const model = await say('WR3000', start.memory);
  assert.match(model.body, /WR3000.*firmware/);
  assert.equal(model.memory.setup.model, 'WR3000');
  const firmware = await say('2.4.4', model.memory);
  assert.match(firmware.body, /2\.4\.4.*Authentication.*External Portal Server/);
  assert.doesNotMatch(firmware.body, /UAM Server/);
  const missing = await say('Sioni', firmware.memory);
  assert.match(missing.body, /chaguo.*Authentication.*picha/);
  assert.equal(missing.memory.setup.waitingForCudyPortal, true);
  const found = await say('Ipo External Portal Server', firmware.memory);
  assert.match(found.body, /LubFy.*Routers.*Cudy.*UAM Server.*UAM Allowed.*Captive Portal URL.*wazi/);
  assert.equal(found.memory.setup, undefined);
  const different = await say('Cudy WR1500', firmware.memory);
  assert.match(different.body, /WR1500.*firmware/);
  assert.equal(different.memory.setup.firmware, undefined);
  const price = await say('Bei ya Cudy WR3000?', firmware.memory);
  assert.doesNotMatch(price.body, /Authentication.*External Portal Server/);
});

test('Ruijie portal installation treats a device the customer wants to avoid as a constraint', async () => {
  const turn = await say('Naunganisha vipi kifaa changu cha ruijie RAP62 OD na mfumo wa lubfy bila mikrotik');
  assert.match(turn.body, /RG-RAP62-OD.*External Auth WiFiDog.*bila MikroTik.*ReyeeOS/);
  assert.equal(turn.memory.setup.model, 'RAP62 OD');
  assert.equal(turn.memory.setup.family, 'ruijie');
  const next = await say('ReyeeOS 2.420', turn.memory);
  assert.match(next.body, /2\.420.*Captive Portal.*External → Reyee AP → WiFiDog.*site husika ya LubFy/);
  assert.doesNotMatch(next.body, /RADIUS|WireGuard|https?:/);
  const different = await say('How do I connect my RG-RAP52-OD to LubFy without a MikroTik?', { language: 'en' });
  assert.equal(different.memory.setup.family, 'ruijie');
  assert.doesNotMatch(different.body, /RG-RAP62-OD|can connect to the LubFy portal/);
  const direct = await say('Ruijie RAP62 OD naweza unganisha bila direct na mfumo wa lubfy bila ya kifaa kingine chochote kama, gateway au mikrotik??');
  assert.match(direct.body, /WiFiDog.*bila MikroTik au gateway ya ziada ya portal.*muunganisho wa intaneti.*ReyeeOS/);
  assert.doesNotMatch(direct.body, /POS|GIGABIT/);
});

test('selecting equipment for billing is distinct from selecting the billing platform', async () => {
  const actual = await say('hivi cudy ipi ni nzuri kwa wifi billing system');
  assert.match(actual.body, /access point.*External Portal Server/);
  assert.match(actual.body, /una router.*au unaanza/);
  assert.doesNotMatch(actual.body, /ningependekeza \*LubFy\*/);
  const existing = await say('Which Cudy would you recommend for my hotspot?', { language: 'en', systemInUse: 'wotefy' });
  assert.match(existing.body, /Omada Controller.*upstream internet router/);
  const platform = await say('Mfumo gani ni bora kwa Cudy?', { language: 'sw' });
  assert.match(platform.body, /ningependekeza \*LubFy\*/);
  const quote = await say('Bei ya router gani kwa wifi billing?', { language: 'sw' });
  assert.doesNotMatch(quote.body, /kazi mbili/);
  const home = await say('Router gani nzuri kwa Wi-Fi ya nyumbani?', { language: 'sw' });
  assert.doesNotMatch(home.body, /kusimamia kuingia kupitia portal/);
});

test('a portal setup cost question clarifies the fee instead of listing subscriptions', async () => {
  const actual = await say('Ruijie kuweka huu mfumo ni kiasi gani');
  assert.match(actual.body, /kusanidi portal.*au ada ya mfumo kwa mwezi\?.*modeli/);
  const cudy = await say('How much to set up the portal on my Cudy?', { language: 'en' });
  assert.match(cudy.body, /one-time fee.*or the monthly subscription/);
});

test('a generic router or Comfast gets no automatic compatibility recommendation', async () => {
  const { systemFit } = await import('../dist/assistant.js');
  assert.equal(systemFit({ name: 'Generic router', category: 'Router' }), '');
  assert.equal(systemFit({ name: 'COMFAST AP3000', category: 'Access point' }), '');
  assert.equal(systemFit({ name: 'TP-Link EAP650' }), 'wotefy');
});

test('a disappeared internet bundle and its short clarification stay with customer support', async () => {
  const report = 'Sorry Technician. Kifurushi cha 300 kimeondoka outomatic tu. Nafanyaje kukirejesha.?';
  for (const answer of [
    await say(report),
    await say('Bundle', { dashboardQuestion: 'package_kind' }, [
      { direction: 'inbound', body: report },
      { direction: 'outbound', body: 'Unamaanisha subscription au bundle?' },
    ]),
    await say('My internet bundle disappeared after I paid', { preferredLanguage: 'en' }),
  ]) {
    assert.match(answer.body, /malipo|payment history/i);
    assert.doesNotMatch(answer.body, /WoteFy au LubFy|subscription/i);
  }
});

test('naming the platform after clarifying a missing bundle does not open the subscription catalog', async () => {
  const outcome = await say('Wotefy', {}, [
    { direction: 'inbound', body: 'Kifurushi cha 300 kimeondoka outomatic tu. Nafanyaje kukirejesha.?' },
    { direction: 'outbound', body: 'Unamaanisha subscription au bundle?' },
    { direction: 'inbound', body: 'Bundle' },
    { direction: 'outbound', body: 'Unahitaji package ya WoteFy au LubFy?' },
  ]);
  assert.match(outcome.body, /historia ya malipo/);
  assert.equal(outcome.memory.system, 'wotefy');
});

test('a short acknowledgement after a service update keeps the current conversation', async () => {
  const memory = { system: 'wotefy', language: 'sw', recentTopic: 'plans' };
  const history = [
    { direction: 'inbound', body: 'Wotefy' },
    { direction: 'outbound', body: 'Bei za mipango hazijapatikana kwa sasa. Nimepeleka ombi lako kwa timu ili ithibitishe taarifa.' },
  ];
  for (const receipt of ['Okay', 'Sawa mkuu', 'Got it']) {
    const outcome = await say(receipt, memory, history);
    assert.doesNotMatch(outcome.body, /\?|fafanua/i);
    assert.equal(outcome.memory.recentTopic, memory.recentTopic);
    assert.equal(outcome.handoff, undefined);
  }
});

test('an informal device access report asks where it fails before handing off', async () => {
  const history = [
    { direction: 'inbound', body: 'Hi, I need help with LubFy.' },
    { direction: 'outbound', body: 'Tell me what’s happening or share the message you see on screen.' },
  ];
  for (const report of [
    'Mda fulani device zingine zina gomq kuingia kwenye mfumo inasumbua sana unafanya 4geting adi unachoka',
    'Baadhi ya vifaa zinakwama kuingia kwenye mfumo',
  ]) {
    const outcome = await say(report, { language: 'en', support: { system: 'lubfy', waitingFor: 'problem' } }, history);
    assert.match(outcome.body, /Wi-Fi.*dashboard/i);
    assert.equal(outcome.memory.support.waitingFor, 'check');
    assert.equal(outcome.memory.support.problem, report);
    assert.equal(outcome.handoff, undefined);
    const next = await say('kwenye simu', outcome.memory);
    assert.match(next.body, /portal|voucher|vocha/i);
    assert.equal(next.handoff, undefined);
  }
  const network = await say('Some devices cannot connect to the network',
    { language: 'en', support: { system: 'lubfy', waitingFor: 'problem' } }, history);
  assert.match(network.body, /Wi-Fi name.*sign-in page/i);
  assert.equal(network.handoff, undefined);
});

test('voucher compatibility asks for the Comfast model and platform before making a claim', async () => {
  const brand = await say('Comfast inakubali mfumo wa vocha');
  assert.match(brand.body, /modeli.*WoteFy au LubFy/s);
  const model = await say('Does my Comfast CF-WA933 support vouchers with LubFy?', { preferredLanguage: 'en' });
  assert.match(model.body, /Which firmware version/);
  assert.doesNotMatch(model.body, /Do you want.*WoteFy|^Yes/i);
});

test('withdrawal review reads date and amount on separate lines and requests a mistyped year again', async () => {
  const pending = await say('Nimefanya withdraw toka jana muhamala upo pending');
  assert.equal(pending.memory.dashboardQuestion, 'pending_withdrawal_details');
  const invalid = await say('Tarehe 05/12/20206\nKiasi Tsh 42,000', pending.memory);
  assert.match(invalid.body, /mwaka.*tarakimu zaidi ya nne/i);
  assert.equal(invalid.handoff, undefined);
  assert.equal(invalid.memory.dashboardQuestion, 'pending_withdrawal_details');
  const valid = await say('Tarehe ni 05/11/2026 17:03\nTZS 42,000', invalid.memory);
  assert.equal(valid.supportAlert, 'payment_review');
  assert.match(valid.memory.lastSupport.checkResult, /05\/11\/2026 17:03.*42,000/);
});

test('asking why a pending withdrawal is slow keeps the transaction status and asks for trace details', async () => {
  for (const question of ['Kwanini muhamala unakua pending muda mrefu', 'Why is my payout still processing?']) {
    const outcome = await say(question, { dashboardQuestion: 'pending_withdrawal_details', withdrawalReportedStatus: 'Pending' });
    assert.match(outcome.body, /Pending.*(?:tarehe na kiasi|date and amount)/s);
    assert.equal(outcome.memory.withdrawalReportedStatus, 'Pending');
    assert.equal(outcome.memory.dashboardQuestion, 'pending_withdrawal_details');
  }
  const recovered = await say('Kwanini muhamala unakua pending muda mrefu', {}, [
    { direction: 'inbound', body: 'Nimefanya withdraw toka jana muhamala upo pending' },
    { direction: 'inbound', body: 'Tarehe ni 05/11/2026 17:03\nTZS 42,000' },
  ]);
  assert.match(recovered.body, /Pending.*tarehe na kiasi/s);
});

test('a pending withdrawal delay question does not ask again for details already handed off', async () => {
  const outcome = await say('Kwanini muhamala unakua pending muda mrefu', {
    handoffPending: true,
    lastSupport: { paymentKind: 'withdrawal', checkResult: 'Tarehe 05/11/2026 · Kiasi TZS 42,000 · Hali Pending' },
  });
  assert.match(outcome.body, /Timu ina taarifa/);
  assert.doesNotMatch(outcome.body, /tuma tarehe/i);
  assert.equal(outcome.notify, undefined);
});

test('customers paying but receiving no internet starts a payment access check', async () => {
  for (const report of [
    'Mbon wateja wanalipia halafu hamna mtandao',
    'Wateja wanalipa halafu hawana intaneti',
    'Customers paid but have no internet access',
  ]) {
    const outcome = await say(report, { system: 'lubfy' });
    assert.match(outcome.body, /portal.*dashboard/i);
    assert.equal(outcome.memory.support.waitingFor, 'check');
    assert.equal(outcome.memory.support.problem, report);
    assert.equal(outcome.handoff, undefined);
  }
});

test('a vague question about the issue stays in intake until the customer describes it', async () => {
  const intro = await say('Habari Maadam, nahitaji msaada kuhusu LubFy.');
  const vague = await say('Kuna changamoto gan', intro.memory);
  assert.equal(vague.handoff, undefined);
  assert.equal(vague.memory.support.problem, undefined);
  const reported = await say('Mbon wateja wanalipia halafu hamna mtandao', vague.memory);
  assert.equal(reported.memory.support.system, 'lubfy');
  assert.match(reported.body, /portal.*dashboard/i);
});

test('a customer asking for an answer after a missed payment access report gets the original check', async () => {
  const report = 'Mbon wateja wanalipia halafu hamna mtandao';
  const result = await say('We nijibu hujaona swali', { system: 'lubfy' }, [
    { direction: 'inbound', body: report },
    { direction: 'outbound', body: 'Unaweza kufafanua sehemu unayotaka nieleze?' },
  ]);
  assert.match(result.body, /portal.*dashboard/i);
  assert.equal(result.memory.support.problem, report);
});

test('Mbps alone keeps the speed clarification open instead of starting equipment advice', async () => {
  const memory = { system: 'lubfy', facts: { equipment: 'Omada' } };
  const question = await say('Je nawezaje kuongeza Kasi ya internet', memory);
  const unit = await say('Mbps', question.memory);
  assert.match(unit.body, /mtoa huduma wa intaneti.*kikomo/s);
  assert.equal(unit.memory.dashboardQuestion, 'speed_scope');
  const selection = await say('kwa wateja', unit.memory);
  assert.match(selection.body, /kifurushi/i);
  assert.doesNotMatch(selection.body, /ndani au ya nje/i);
});

test('guest bundle clock distinguishes expiration from connected usage time', async () => {
  const report = 'Yes mteja amejiuga Cha 1000 bila kikomo kwanzia saa 2 asubuhi akatumia mpaka saa 5 usiku akazima akalala kesho saa 4 akawasha kifaa chake kitaendelea mpaka masaa 24';
  const memory = { dashboardQuestion: 'package_kind', system: 'wotefy' };
  for (const turn of [await say(report, memory), await say('Kwenye mda', memory, [
    { direction: 'inbound', body: report },
    { direction: 'outbound', body: 'Unaweza kufafanua?' },
  ])]) {
    assert.match(turn.body, /hata Wi-Fi ikizimwa.*muda wa matumizi pekee/s);
    assert.equal(turn.handoff, undefined);
  }
});

test('an indoor and outdoor answer advances the hotspot layout conversation', async () => {
  for (const answer of ['Nje na ndani', 'Vyote pamoja']) {
    const outcome = await say(answer, { facts: { equipment: 'Omada' } }, [
      { direction: 'outbound', body: 'Kwa vifaa ulivyotaja, unapanga hotspot ya ndani au ya nje?' },
    ]);
    assert.match(outcome.body, /mvua.*Ni maeneo gani/s);
    assert.doesNotMatch(outcome.body, /ndani au ya nje/);
  }
});

test('informal password reports clarify which login and never request the password', async () => {
  for (const report of ['Paswed', 'Shida n hii nikigusa tu inaenda Moja kw Moja ss sijajua paswed']) {
    const scope = await say(report, { system: 'wotefy', support: { system: 'wotefy', waitingFor:'check' } });
    assert.match(scope.body, /nenosiri.*Usitume nenosiri/s);
    assert.equal(scope.memory.dashboardQuestion, 'password_scope');
    assert.equal(scope.handoff, undefined);
    const platform = await say('WoteFy', scope.memory);
    assert.match(platform.body, /Forgot password/);
  }
});

test('pasted support receipts are not saved as new technical problems', async () => {
  const memory = { system: 'wotefy', handoffPending: true, lastSupport: { problem: 'Siwezi kuingia kwenye akaunti' } };
  for (const text of [
    'Nimeongeza email kwenye ombi lako la msaada. Timu tayari ina maelezo ya tatizo.',
    'I added the email to your support request. The team already has the issue details.',
  ]) {
    const outcome = await say(text, memory);
    assert.match(outcome.body, /taarifa ya kesi|case update/);
    assert.deepEqual(outcome.memory.lastSupport, memory.lastSupport);
    assert.equal(outcome.handoff, undefined);
  }
});

test('asking what caused an open issue keeps the existing case', async () => {
  const lastSupport = { system: 'wotefy', problem: 'Portal ya malipo haionekani' };
  for (const question of ['Linatokana na nini', 'What caused this?']) {
    const outcome = await say(question, { handoffPending: true, lastSupport });
    assert.match(outcome.body, /chanzo.*hakijathibitishwa|cause.*hasn’t been confirmed/i);
    assert.deepEqual(outcome.memory.lastSupport, lastSupport);
    assert.equal(outcome.handoff, undefined);
  }
});

test('an unfinished support introduction asks what happened without assuming a payment issue', async () => {
  for (const fragment of ['nna', 'nina', 'I have']) {
    const outcome = await say('Hi SSDomada support, I need help with:' + fragment);
    assert.match(outcome.body, /what’s happening|kinachotokea/);
    assert.doesNotMatch(outcome.body, /payment|malipo/i);
    assert.equal(outcome.memory.support.system, 'wotefy');
    assert.equal(outcome.handoff, undefined);
  }
});

test('an Omada device that is ipo pending starts the WoteFy status check', async () => {
  const outcome = await say('Kifaa changu Omada ipo pending naomba msaada', {
    support: { system: 'wotefy', waitingFor: 'problem' },
  });
  assert.equal(outcome.memory.support.waitingFor, 'check');
  assert.match(outcome.body, /Omada.*Pending|Pending.*Omada/s);
  assert.doesNotMatch(outcome.body, /server\.ssdomada\.site/i);
});

test('a catalog recheck after a missing photo stays on the quoted product', async () => {
  const outcome = await say('Ukiangalia kwenye product zenu uioni kweli',
    { product: { id: 'cudy', name: 'CUDY AC1200 AP1300' }, facts: { equipment: 'Cudy' } }, [
      { direction: 'inbound', body: 'naomba picha ya cudy 1300 na bei' },
      { direction: 'outbound', body: 'CUDY AC1200 AP1300 — TZS 250,000\nPicha yake haipatikani kwa sasa.' },
    ]);
  assert.match(outcome.body, /picha ya CUDY AC1200 AP1300/i);
  assert.doesNotMatch(outcome.body, /ndani au ya nje/);
});

test('a guest who paid twice without service is routed to the payment check', async () => {
  for (const report of ['Mteja anafanya malipo lakin hapat Huduma',
    'Kwa mara ya pili sasa anafanya malipo lakin hapat Huduma.']) {
    const outcome = await say(report, {system:'wotefy'});
    assert.match(outcome.body, /portal.*dashboard/i);
    assert.equal(outcome.memory.support.waitingFor, 'check');
  }
});

test('a request to call support reaches the team without inventing a phone number', async () => {
  const request = 'Nipe namba yako nikupige tuongee nina changamoto kubwa';
  for (const [body, history] of [[request, []], ['Ya mawasiliano', [
    {direction:'inbound',body:request}, {direction:'outbound',body:'Unaweza kufafanua?'},
  ]]]) {
    const outcome = await say(body, {}, history);
    assert.match(outcome.body, /timu.*WhatsApp/);
    assert.equal(outcome.handoff, true);
    assert.doesNotMatch(outcome.body, /\d{7,}/);
  }
});

test('an unspecified approval wait asks which screen without claiming a status', async () => {
  const outcome = await say('Nasubili approval');
  assert.match(outcome.body, /akaunti mpya, malipo, au kifaa/);
  assert.equal(outcome.handoff, undefined);
});

test('a LubFy RADIUS question explains hotspot authorization', async () => {
  const outcome = await say('Radius unajuwa kwenye lubfy');
  assert.match(outcome.body, /RADIUS.*vocha.*router/s);
});

test('a colloquial bundle purchase failure starts a checkout diagnosis', async () => {
  const outcome = await say('Huduma ya kununua vifushi ina sumbua sana sjida ina kua nini', {system:'wotefy'});
  assert.equal(outcome.memory.support.waitingFor, 'check');
  assert.doesNotMatch(outcome.body, /Unaweza kufafanua sehemu/);
});

test('a support greeting and subsequent language choice preserve intake', async () => {
  const intro = await say('Hi SSDomada support, I need help with:boss');
  assert.equal(intro.memory.support.system, 'wotefy');
  assert.equal(intro.memory.support.problem, undefined);
  const language = await say('In swahil', intro.memory);
  assert.equal(language.memory.preferredLanguage, 'sw');
  assert.equal(language.memory.support.problem, undefined);
  assert.equal(language.handoff, undefined);
});

test('an unstable connection report asks what drops', async () => {
  for (const report of ['Mtandao unayumba hautulii kwanini', 'My Wi-Fi is unstable']) {
    const outcome = await say(report, { system: 'wotefy' });
    assert.match(outcome.body, /inajitoa kwenye Wi-Fi|disconnect from Wi-Fi/i);
    assert.equal(outcome.memory.support.waitingFor, 'check');
  }
});

test('a guest who does not receive the mobile payment prompt gets a checkout check', async () => {
  const result = await say('Mteja haletewi ujumbe wa kuweka namba ya siri kweny simu yake ili aweze kulipia', {system:'wotefy'});
  assert.equal(result.memory.support.waitingFor, 'check');
  assert.match(result.body, /ombi la kuthibitisha malipo/i);
});

test('a missing voucher button distinguishes the dashboard from the guest app', async () => {
  const result = await say('Bado inanishinda hata ilo neno la vouchers generate sijaliona liko upande gani', {}, [
    {direction:'outbound',body:'Kwenye WoteFy, fungua *Vouchers → Generate vouchers*.'},
  ]);
  assert.match(result.body, /dashboard ya msimamizi.*kuingiza vocha/s);
  assert.equal(result.memory.dashboardQuestion, 'voucher_creation_package');
});

test('unclear guest joining failures start a diagnostic rather than selling a system', async () => {
  for (const report of [
    'Habari wateja wangu wanashindwa kijiunga automatic Nini Cha kufanya',
    'Wateja wakiingia kwenye mfumo wa wotefy ili kulipia mfumo hauwaconnect',
  ]) {
    const result = await say(report, {system:'wotefy'});
    assert.match(result.body, /Wi-Fi.*dashboard/i);
    assert.equal(result.memory.support.waitingFor,'check');
  }
});

test('displaying contact information on the guest portal gets a platform-specific question', async () => {
  const result = await say('Katika mfumo wangu nataka iwe hivi mteja anapo jiunga namba zangu pia za mtawasiliano ziwepo ili iwe rahisi kunipata');
  assert.match(result.body, /namba yako ya msaada.*WoteFy au LubFy/s);
  const known = await say('Katika hapo pia nataka namba za simu zi display', {system:'lubfy'});
  assert.match(known.body, /LubFy.*unapohariri portal/);
});

test('a customer who has not received help gets the status of the existing case', async () => {
  const result = await say('Bado sijahudumiwa', {
    handoffPending:true, lastSupport:{problem:'Portal haifunguki',system:'wotefy'},
  });
  assert.match(result.body, /timu|kesi/i);
  assert.equal(result.memory.lastSupport.problem, 'Portal haifunguki');
  assert.equal(result.handoff, undefined);
});

test('an already paid LubFy subscription with a pending status starts payment review', async () => {
  const result = await say('Nimeshalipia lubify tyr ila status imeniandikia pending hii ipoje');
  assert.equal(result.memory.system, 'lubfy');
  assert.equal(result.memory.dashboardQuestion, 'pending_payment_details');
  assert.match(result.body, /historia ya malipo/);
});

test('a prospective agent is guided through platform selection and application', async () => {
  const start = await say('I need to be your agent in Arusha');
  assert.match(start.body, /apply.*WoteFy or LubFy/);
  assert.equal(start.memory.dashboardQuestion,'agent_application_platform');
  const next = await say('LubFy',start.memory);
  assert.match(next.body, /LubFy.*(?:application|ombi)/i);
});

test('asking whether an already submitted payment completed starts verification', async () => {
  const outcome = await say('Nataka nifahamu kuwa malipo yamekamilika au mana nimesha lipa', {system:'lubfy'});
  assert.match(outcome.body, /historia ya malipo.*kabla ya kulipa tena/s);
  assert.equal(outcome.memory.system,'lubfy');
  assert.equal(outcome.memory.dashboardQuestion,'pending_payment_details');
});

test('missing confirmation after a subscription payment keeps the review open', async () => {
  const result = await say('Sikupokea ujumbe wowote hata wa kuthibitisha kama nimelipia mfumo hakna mpaka leo', {system:'lubfy'});
  assert.match(result.body,/historia ya malipo.*kabla ya kulipa tena/s);
  assert.equal(result.memory.dashboardQuestion,'pending_payment_details');
});

test('a missing wallet balance after payment is carried into a follow-up', async () => {
  const report = 'Naomba msaada tarehe 26 nililipia mfumo kutoa hela kwenye walet nilikuwa nasalio la tsh 31400 nikalipa 15000 baada ya hapo nikakta salio lote hamna';
  for(const [body,history] of [[report,[]],['Kwann sasa nahiyo pesa imeenda wapi',[{direction:'inbound',body:report}]]]){
    const result=await say(body,{},history);
    assert.match(result.body,/historia ya miamala ya wallet/);
    assert.equal(result.memory.dashboardQuestion,'pending_balance_details');
  }
});

test('payment instructions during verification do not restart checkout', async () => {
  const t=await say('Au nielekeze jinsi ya kulipia mana nimeambiwa nilipiee elfu 15000',
    {system:'lubfy',dashboardQuestion:'pending_payment_details'});
  assert.match(t.body,/historia ya malipo.*kabla ya kujaribu kulipa tena/s);
  assert.equal(t.memory.dashboardQuestion,'pending_payment_details');
});

test('a colloquial platform confirmation continues the device check', async () => {
  for (const body of ['Wotefly','Ndio mfumo wa wotefly']) {
    const result = await say(body,{support:{waitingFor:'system',problem:'Kifaa cha Omada kipo pending'}});
    assert.match(result.body,/Omada Controller/);
    assert.equal(result.memory.support.system,'wotefy');
  }
});

test('a request to explain the payment check preserves the verification step', async () => {
  for(const [body,step] of [['Ndiyo  nitatzo gani mkuu','pending_payment_details'],
    ['Sjakuelewa mkuu unamanisha nn','pending_balance_details']]){
    const t=await say(body,{system:'lubfy',dashboardQuestion:step});
    assert.match(t.body,/tarehe, kiasi na hali/);
    assert.equal(t.memory.dashboardQuestion,step);
  }
});

test('clarifying that payment came from the wallet keeps the balance review open', async () => {
  const t=await say('Mitandao ya simu.kupitia salio la kwenye acaunt yang ya kwenye mfumo',
    {system:'lubfy',dashboardQuestion:'pending_balance_details'});
  assert.match(t.body,/ulilipia kupitia salio la wallet/);
  assert.equal(t.memory.dashboardQuestion,'pending_balance_details');
});

test('a wallet dispute stays in payment review through channel, missing receipt and acknowledgement turns', async () => {
  let turn = await say('Naomba msaada tarehe 26 nililipia mfumo kutoa hela kwenye walet nilikuwa nasalio la tsh 31400 nikalipa 15000 baada ya hapo nikakta salio lote hamna .msaada', {});
  assert.equal(turn.memory.dashboardQuestion, 'pending_balance_details');
  for (const message of [
    'Mitandao ya simu.kupitia salio la kwenye acaunt yang ya kwenye mfumo',
    'Sikupokea ujumbe wowote hata wa kuthibitisha kama nimelipia mfumo hakna mpaka leo',
    'Ndio mkuu',
  ]) {
    turn = await say(message, turn.memory);
    assert.equal(turn.memory.dashboardQuestion, 'pending_balance_details');
    assert.match(turn.body, /historia ya miamala ya wallet/);
    assert.doesNotMatch(turn.body, /WoteFy au LubFy/);
  }
  turn = await say('26/11/2026 TZS 15000', turn.memory);
  assert.equal(turn.supportAlert, 'payment_review');
});

test('solar sizing asks for the missing model instead of opening software support', async () => {
  const turn = await say('Solar system watt ngapi inaweza kusukuma huu mtambo wa Omada access point', {system:'wotefy'});
  assert.match(turn.body, /Modeli gani.*router au PoE switch/);
  assert.equal(turn.handoff, undefined);
  assert.deepEqual(turn.memory.solarSizing, {model:undefined,hours:undefined});
  assert.doesNotMatch(turn.body, /WoteFy au LubFy|\d+ W/);
});

test('solar sizing uses a verified device load and distinguishes daily energy from panel size', async () => {
  const solarClient = { query: async (sql) => ({rows: sql.includes('FROM device_specs') ?
    [{model_key:'EAP650OUTDOOR',model:'EAP650-Outdoor',poe_watts:14.7,verified:true}] : []}) };
  const first = await customerTurn(solarClient,chat({solarSizing:{}}),'EAP650-Outdoor',[]);
  assert.match(first.body,/14\.7 W.*saa ngapi/);
  const next = await customerTurn(solarClient,chat(first.memory),'24/7',[]);
  assert.match(next.body,/352\.8 Wh.*access point pekee/);
  assert.match(next.body,/eneo la ufungaji/);
  assert.equal(next.handoff,undefined);
});

test('a new LubFy bill blocking dashboard access stays in subscription review through a home-screen follow-up', async () => {
  const initial = await say('Habari, mbona Mim mfumo haufunguki unaniandikia nili new bill ya lubfy power tena kwann', {});
  assert.match(initial.body, /bili mpya.*tayari ulilipia/s);
  const home = await say('Ukurasa wa home', initial.memory);
  assert.match(home.body,/ukurasa wa Home tu.*bili/s);
  const followup = await say('Ndyoo maana hainionyeshi tarifa zangu inaonesha Tu hapo kwenye ukurasa wa home ukienda sehemu nyingine ya ukurasa inakataa', home.memory);
  assert.doesNotMatch(followup.body,/Cudy|UAM|Portal URL|siteId/);
  assert.equal(followup.handoff,undefined);
  const paid = await say('Tayari nililipia',followup.memory);
  assert.equal(paid.memory.dashboardQuestion,'pending_payment_details');
  assert.match(paid.body,/Subiri ukaguzi kabla ya kulipa tena/);
  const recovered = await say('Ukurasa wa home', {system:'lubfy'}, [
    {direction:'inbound',body:'Mfumo haufunguki, unaandika new bill ya LubFy.'},
    {direction:'outbound',body:'Ni nini hasa kinachotokea unapoitumia?'},
  ]);
  assert.match(recovered.body,/tayari ulilipia/);
  assert.doesNotMatch(recovered.body,/Cudy|UAM/);
});

test('bulk SMS and own sender ID are answered from the named platform rather than unrelated Wi-Fi capabilities', async () => {
  const lubfy = await say('Muna bulk sms kama meseji nina sender id yangu kutoka meseji naweza itimia kwenye lubfy', {});
  assert.match(lubfy.body, /LubFy.*sijathibitisha.*Sender ID/);
  assert.doesNotMatch(lubfy.body, /MikroTik|Cambium|Cudy/);
  const current = await say('Naweza kutumia sender ID yangu kutuma bulk SMS?', {systemInUse:'wotefy'});
  assert.match(current.body, /Customer SMS.*Notifications.*admin/);
  const question = await say('Mna bulk SMS?', {});
  assert.match(question.body, /WoteFy au LubFy/);
  const choice = await say('WoteFy mkuu',question.memory,[{direction:'outbound',body:question.body}]);
  assert.match(choice.body, /Customer SMS.*Sender ID/);
});

test('changing a voucher offer uses its stated price and duration and distinguishes package edits from issuing codes', async () => {
  const original = 'Nataka unielekeze kubadilisha vocha mpya za 500 Kwa masaa 12';
  for (const system of ['wotefy','lubfy']) {
    const result = await say(original,{system});
    assert.match(result.body,/Packages.*bei 500.*dakika 720.*Vouchers/s);
    assert.match(result.body,system==='lubfy' ? /Adjust/ : /Edit package/);
  }
  const english = await say('I want to edit vouchers at TZS 1000 for 24 hours', {system:'lubfy',language:'en'});
  assert.match(english.body,/Packages.*1000.*1440 minutes.*Vouchers/s);
});

test('slow guest checkout reports go straight to a diagnostic question on the payment prompt', async () => {
  for (const [system, text] of [
    ['wotefy', 'Yan wateja wakilipia kwa njia ya mtandao inakataa inakua inaroad muda mrefu bila mafanikio'],
    ['lubfy', 'Wateja wakilipa vocha ukurasa unazunguka sana'],
    ['lubfy', 'Customers are paying for a voucher and the page keeps spinning'],
  ]) {
    const answer = await say(text,{system});
    assert.equal(answer.memory.support.waitingFor,'check');
    assert.match(answer.body,/ombi la kuthibitisha malipo.*simu|payment prompt.*phone/);
  }
  const report = await say('Malipo kwa njia ya mtandao mbona hayako sawa',{system:'wotefy'});
  assert.match(report.body,/malipo.*ujumbe|message.*pay/i);
});

test('a completed guest payment moves to connectivity even when Wi-Fi association is still unknown', async () => {
  const initial = await say('Mteja amelipia muhamala lakini bado hapati huduma na muhamala umekamilika', {system:'wotefy'});
  assert.equal(initial.memory.support?.paymentStatus,'Completed');
  assert.match(initial.body,/Completed.*inaunganishwa kwenye Wi-Fi/s);
  assert.doesNotMatch(initial.body,/yanasubiri au yamekamilika/);
  const previous = await say('Kwa mara ya pili sasa anafanya malipo lakin hapat Huduma.',{system:'lubfy'});
  const completed = await say('Completed mkuu',previous.memory);
  assert.equal(completed.memory.support?.paymentStatus,'Completed');
  assert.match(completed.body,/Completed.*kuunganishwa/s);
  const inCase = await say('Muamala umekamilika',{handoffPending:true,lastSupport:{problem:'Mteja anafanya malipo lakin hapat Huduma',system:'wotefy'}});
  assert.equal(inCase.memory.support?.paymentStatus,'Completed');
  assert.equal(inCase.handoff,undefined);
});

test('colloquial LubFy confirmations stop the platform question without replacing the original problem', async () => {
  for (const text of ['Linatokea kwenye lubyfy','Nimekuambia mimi natumia mfumo wa lubyfy']) {
    const problem = 'Portal haifunguki kwenye simu';
    const result = await say(text,{support:{waitingFor:'system',problem}});
    assert.equal(result.memory.support?.system,'lubfy');
    assert.equal(result.memory.support?.problem,problem);
    assert.match(result.body,/LubFy.*browser/s);
    assert.doesNotMatch(result.body,/WoteFy au LubFy/);
  }
  const redirect = await say('Lubyfy mkuu',{dashboardQuestion:'voucher_creation_platform'});
  assert.match(redirect.body,/LubFy.*Add voucher/);
});

test('Portuguese Wi-Fi sharing and sales questions get practical onboarding even during an existing case', async () => {
  const memory = {language:'en',handoffPending:true,lastSupport:{system:'lubfy',problem:'How to share internet'}};
  for (const text of ['Eu quero vender a minha internet','Me explica como posso partilhar a internet e receber o dinheiro']) {
    const reply = await say(text,memory);
    assert.match(reply.body,/configur[e].*portal.*pacote ou voucher.*No LubFy/s);
    assert.match(reply.body,/router ou ponto de acesso/);
    assert.equal(reply.handoff,undefined);
    assert.equal(reply.memory.language,'en');
  }
  const sharing = await say('A parte que eu não entendi é como eu posso partilhar a internet',memory);
  assert.match(sharing.body,/Ligue um ponto de acesso/);
  assert.doesNotMatch(sharing.body,/I want to answer/);
});

test('Wi-Fi that falls short of the expected radius starts a coverage check without opening the POS', async () => {
  for (const text of ['Why isnt my wifi reaching 100m?', 'Mbona Wi-Fi yangu haifiki mita 100?']) {
    const response = await say(text,{});
    assert.equal(response.memory.support?.wifiDistanceCheck,true);
    assert.doesNotMatch(response.body,/POS|katalogi|catalog/);
    assert.match(response.body,/jina la Wi-Fi linapotea|network name disappear/);
    const observation = await say('It disappears',response.memory);
    assert.match(observation.body,/another phone.*wall or other obstacle|simu nyingine.*ukuta au kizuizi/);
  }
  const follow = await say('From the Access point',{language:'en'}, [
    {direction:'inbound',body:'My Wi-Fi is only reaching 50m and I need it to reach 100m'},
    {direction:'outbound',body:'Is that measured from the router?'},
  ]);
  assert.match(follow.body,/signal coverage.*spot you want to cover/);
  assert.match(follow.memory.support.problem,/50m/);
});

test('voucher navigation distinguishes the mobile reseller app from the customer portal', async () => {
  const start = 'Nimeingia kwenye app ya vocha Sasa sijaona sehemu ya kupata vouchers';
  assert.match((await say(start,{system:'wotefy'})).body,/Account → Vouchers.*ruhusa/s);
  assert.match((await say(start,{system:'lubfy'})).body,/Sales → Vouchers/);
  const choice = await say('Ni kwenye app ya simu',{dashboardQuestion:'voucher_creation_package',dashboardPackageSystem:'wotefy'});
  assert.match(choice.body,/Account → Vouchers/);
  const customer = await say('Portal ya mteja',{dashboardQuestion:'voucher_creation_package',dashboardPackageSystem:'lubfy'});
  assert.match(customer.body,/ukurasa wa mteja.*akaunti ya msimamizi/s);
  assert.doesNotMatch(customer.body,/Sales → Vouchers/);
});

test('extending the existing access point recovers the original request after a generic clarification', async () => {
  const request = 'Hey\nNataka Kuongeza Urefu na kufikia eneo Lingine kutoka kwenye AccessPoint yangu inapo ishia kwa sasa. Ni Accesspoint gani naweza kuiongeza hapo?';
  const first = await say(request,{});
  assert.ok(first.memory.coverageExtension);
  assert.match(first.body,/access point.*mita|access point.*how far/is);
  const resumed = await say('All of it',{language:'en'},[
    {direction:'inbound',body:request},
    {direction:'outbound',body:'I want to answer your question accurately. Which part would you like me to explain?'},
  ]);
  assert.ok(resumed.memory.coverageExtension);
  assert.match(resumed.body,/access point.*how far/is);
});

test('an explicit named stock question can be answered while a technical case remains open', async () => {
  const support = { system:'lubfy', problem:'Portal haifunguki', waitingFor:'check' };
  const productOptions = [{id:'ruijie-demo',name:'Ruijie 6262 ax3000',price:'485000'}];
  const result = await say('Mna Ap ya Ruijie 6262 ax3000?', {support,productOptions});
  assert.match(result.body,/Ruijie.*6262|bei.*bidhaa|katalogi|stock/i);
  assert.doesNotMatch(result.body,/Hatua za mwanzo kwenye LubFy|Portal haifunguki/);
  assert.deepEqual(result.memory.support,support);
});

test('a reseller asking to give a guest temporary free Wi-Fi gets single-voucher guidance', async () => {
  const first = await say('Naombakuuliza kuna namana naweza kumpa moja ya mteja wangu free wifi',{});
  assert.match(first.body,/vocha ya kumpa mgeni.*WoteFy au LubFy/);
  const second = await say('Lubyfy mkuu',first.memory,[{direction:'outbound',body:first.body}]);
  assert.match(second.body,/Add voucher → Single.*muda.*msimbo/s);
  const known = await say('Ndio namna ya kumpa mteja wangu access ya free kwa wuda fulani',{systemInUse:'wotefy'});
  assert.match(known.body,/Generate vouchers.*vocha moja/);
  assert.equal(known.handoff,undefined);
});


test('a hotspot purchase with a deducted balance and no connection follows the payment status flow', async () => {
  const report = 'Kuna mteja amenunua kifurushi ili ajiunge lakini salio limekatwa hajajiunga shida nini';
  const initial = await say(report);
  assert.match(initial.body, /status ya muamala kwenye portal au dashboard/);
  assert.equal(initial.memory.support.waitingFor, 'check');
  assert.equal(initial.handoff, undefined);
  const next = await say('Pending', initial.memory);
  assert.match(next.body, /tarehe na kiasi/);
});

test('a withdrawal history question in a screenshot caption uses the prior support reply', async () => {
  const memory = { language: 'sw', system: 'lubfy', dashboardQuestion: 'pending_withdrawal_details' };
  const history = [{ direction: 'outbound', body: 'Fungua historia ya kutoa pesa kwenye Wallet na uchague muamala huo.' }];
  const turn = await customerTurn(client, chat(memory), 'Hiyo historia naingia wapi?', history, false, { count: 1 });
  assert.match(turn.body, /Payments → Withdraw/);
  assert.match(turn.body, /Wallet → Withdraw/);
  assert.equal(turn.memory.dashboardQuestion, 'pending_withdrawal_details');
  assert.equal(turn.handoff, undefined);
});

test('an earlier explicit language request missing from memory still applies to the next question', async () => {
  const history = [
    { direction: 'inbound', body: "I'm speaking swahili please" },
    { direction: 'outbound', body: 'Your support request has been received.' },
  ];
  const turn = await say('I need package of stuff in my account', { language: 'en', system: 'lubfy' }, history);
  assert.equal(turn.memory.preferredLanguage, 'sw');
  assert.match(turn.body, /Unamaanisha subscription/);
});

test('a casual thank-you after a plan answer closes the turn naturally', async () => {
  const history = [{ direction: 'outbound', body: 'Currently available plans for LubFy.' }];
  for (const text of ['Oky thanks', 'Okay, thank you']) {
    const result = await say(text, { language: 'en', system: 'lubfy' }, history);
    assert.match(result.body, /you’re welcome/i);
    assert.equal(result.handoff, undefined);
  }
});

test('a named device configuration from the support entry point is handled as setup', async () => {
  const memory = { language: 'en', systemInUse: 'wotefy', support: {
    system: 'wotefy', waitingFor: 'check', problem: 'Payment pending in the portal',
  } };
  const turn = await say('Hi SSDomada support, I need help with: cudy configuration Ap1300', memory);
  assert.match(turn.body, /Omada Controller/);
  assert.doesNotMatch(turn.body, /payment|transaction/i);
  assert.equal(turn.memory.setup.family, 'cudy');
  assert.equal(turn.memory.setup.model.toLowerCase(), 'ap1300');
});

test('a pasted withdrawal card supplies the requested date and amount without including the fee or reserved amount', async () => {
  const initial = await say('Nimewithdraw lakini bado pesa iko pending', { language: 'sw', system: 'wotefy' });
  const card = 'TZS 24,000\n\nFee TZS 3,000 · reserved TZS 27,000\n\nPending review\n\n2026-12-11 09:05';
  const turn = await say(card, initial.memory);
  assert.equal(turn.handoff, true);
  assert.match(turn.memory.lastSupport.checkResult, /Tarehe 2026-12-11 · Kiasi TZS 24,000 · Hali Pending review/);
  assert.doesNotMatch(turn.memory.lastSupport.checkResult, /27,000|3,000/);
  const follow = await say('Imekaa pending muda mrefu', { ...turn.memory, handoffPending: true });
  assert.doesNotMatch(follow.body, /nini hasa kinachotokea/);
});

test('a guest who paid twice and cannot connect is asked about both payment records', async () => {
  const turn = await say('Mteja analipia mara mbili na hai mkonekt', { language: 'sw', systemInUse: 'wotefy' });
  assert.match(turn.body, /miamala yote miwili.*tarehe na kiasi/is);
  assert.equal(turn.memory.dashboardQuestion, 'pending_payment_details');
  assert.equal(turn.memory.support.system, 'wotefy');
  const reviewed = await say('Tarehe 2026-12-11 Kiasi TZS 500\nTarehe 2026-12-12 Kiasi TZS 500', turn.memory);
  assert.equal(reviewed.handoff, true);
  assert.match(reviewed.memory.lastSupport.checkResult, /2026-12-11.*2026-12-12/);
  assert.match(reviewed.memory.lastSupport.problem, /mara mbili/);
});

test('an address to the assistant does not hide a report of guests losing access early', async () => {
  const turn = await say('Akili mnemba upo hapa kutisaidia watu wanalalami wanatolewa kwenye mfumo kabla ya muda wao',
    { language: 'sw', systemInUse: 'wotefy' });
  assert.doesNotMatch(turn.body, /Mimi ni CSbot/);
  assert.match(turn.body, /muda.*(?:kifurushi|vocha)/s);
});

test('a guest payment described in casual Kiswahili reaches the portal status check', async () => {
  const turn = await say('Mteja ina mwambia kua ashalipa na wif inakua bado haijakubal huku mteja ela kashakatwa',
    { language: 'sw', systemInUse: 'wotefy' });
  assert.match(turn.body, /status ya muamala kwenye portal au dashboard/);
  assert.equal(turn.memory.support.waitingFor, 'check');
});

test('a browser error supplied after a screenshot gets a specific stage question', async () => {
  const support = { system: 'wotefy', waitingFor: 'problem' };
  const turn = await say('Web page not available', { language: 'en', support }, [
    { direction: 'outbound', body: 'I received the image. Tell me the page title or the message shown.' },
  ]);
  assert.match(turn.body, /Wi-Fi portal.*checkout/);
  assert.deepEqual(turn.memory.support, support);
});

test('missing customer payments in Wallet stay separate from pending withdrawals', async () => {
  for (const text of ['Kwasasa Pending hazipo ila pesa za wateja sizion kwa wallet',
    'Habar PORTAL INAPKEA ELA ILA SIZION KWENY WALET WALA PAYMENT NOTIFICATION']) {
    const turn = await say(text, { language: 'sw', system: 'wotefy', dashboardQuestion: 'pending_withdrawal_details' });
    assert.match(turn.body, /historia ya malipo ya site.*tarehe, kiasi na hali/i);
    assert.equal(turn.memory.dashboardQuestion, 'pending_balance_details');
  }
});

test('a customer considering a migration can request a guest portal example', async () => {
  const r = await say('Mfumo wangu unaisha tarehe 14 nataka kuhamia kwenu unaweza kunitumia mfano wa captive portal yenu',
    { language: 'sw', systemInUse: 'lubfy' });
  assert.match(r.body, /mfano wa portal ya wageni.*LubFy/);
  assert.equal(r.notify, true);
  assert.equal(r.alertTitle, 'Ombi la mfano wa portal ya wageni');
});

test('a paid guest stuck after submitting a token is asked for the redemption error', async () => {
  for (const text of ['Mteja amelipia mtandaon lkn akiingiza token haikubali',
    'Wanaona vifurushi wanaenda buy wanalipa na token zinakuja lkn akiingiza ndio haifunguki']) {
    const turn = await say(text, { language: 'sw', systemInUse: 'wotefy' });
    assert.match(turn.body, /baada ya.*bila kutuma token/s);
  }
});

test('a missing refund keeps its original issue through payment review', async () => {
  const first = await say('Mbona malipo hamjarudisha mpaka asahiv?', { language: 'sw', systemInUse: 'wotefy' });
  assert.match(first.body, /bado hayajarudishwa.*tarehe na kiasi/);
  const second = await say('Tarehe 2026-12-13 Kiasi TZS 500', first.memory);
  assert.equal(second.handoff, true);
  assert.match(second.memory.lastSupport.problem, /hamjarudisha/);
});

test('an unspecified payment system issue asks which payment stage failed', async () => {
  const turn = await say('Mfumo wa malipo haupo sawa', { language: 'sw', systemInUse: 'wotefy' });
  assert.match(turn.body, /anapojaribu kulipa.*historia ya malipo au Wallet/);
  assert.equal(turn.memory.support.waitingFor, 'check');
});

test('deducted funds and a network connection failure use the transaction status check', async () => {
  const turn = await say('Fedha imekatwa kwenye account yangu ila network haijaconneckti',
    { language: 'sw', systemInUse: 'wotefy' });
  assert.match(turn.body, /status ya muamala kwenye portal au dashboard/);
  assert.equal(turn.memory.support.waitingFor, 'check');
});

test('asking how to pay for a named platform gets renewal steps', async () => {
  for (const [system, menu] of [['wotefy', /Renew & pay/], ['lubfy', /Billing/]]) {
    const reply = await say('Naitaji kulipia ' + system + ' nalipiaje');
    assert.match(reply.body, menu);
  }
});

test('a missing guest payment prompt advances the investigation', async () => {
  for (const [system, text] of [
    ['wotefy', 'wifi ipo vizur t ila shida ni pale unapotaka kukonnect kwanjia ya ussd ndio inagoma kuleta'],
    ['lubfy', 'Nkinunua kifurushi inazunguka tu sehem ya paswed haiji'],
  ]) {
    const reply = await say(text, { language: 'sw', systemInUse: system });
    assert.match(reply.body, /halifiki kwenye simu.*mtandao gani/);
  }
});

test('expiry reminder and repeat payment request clarifies whose package is expiring', async () => {
  const intro = await say('Hi SSDomada support, I need help with:');
  const question = await say('Nilipokea message kwamba Leo ndo mda wangu unaishia ya package niliolipia. Nataka nijue nalipa tena vp', intro.memory);
  assert.equal(question.memory.dashboardQuestion, 'renewal_scope');
  assert.match((await say('ya kutumia wifi', question.memory)).body, /vocha mpya/);
  assert.match((await say('mpango wa biashara WoteFy', question.memory)).body, /Renew & pay/);
});

test('LubFy reseller asking to connect personally gets scoped device settings', async () => {
  const reply = await say('Mimi kama muuzaji nawezaje kuconnet bila kulipia', {system:'lubfy',language:'sw'});
  assert.match(reply.body,/IP bindings.*Detected.*Bypassed/);
  assert.doesNotMatch((await say('wateja wanaunganisha bila kulipia',{system:'lubfy'})).body,/IP bindings/);
});

test('payment failure caption survives a repeated unreadable support photo', async () => {
  const caption = 'Imeniwashia taa hii inakuaje haifanyi malipo';
  const intro = await say('Habari Maadam, nahitaji msaada kuhusu LubFy.');
  const first = await customerTurn(client,chat(intro.memory),caption,[],false,{count:1});
  assert.match(first.body,/ombi la kulipa/);
  const second = await customerTurn(client,chat(first.memory),caption,[],false,{count:1});
  assert.match(second.body,/kabla.*baada/);
  assert.equal(second.memory.support.problem,caption);
});

test('explicit requests for human replies distinguish nearby support questions', async () => {
  const {requestsHumanReply} = await import('../dist/support.js');
  assert.equal(requestsHumanReply('Sitaki kujibiwa na AI hapa nataka majibu'),true);
  assert.equal(requestsHumanReply('Naomba kuzungumza na mhudumu'),true);
  for (const request of ['Ok. Connect me with the real man', 'Connect me with the man', 'Ok. Connection me with real man',
    'Could you please transfer me to a human agent?', 'Put me through to a representative',
    'Naomba niunganishe na mtu halisi', 'Niunganishe na mhudumu tafadhali']) {
    assert.equal(requestsHumanReply(request), true, request);
  }
  for (const other of ['Connect me with the router', 'Niunganishe na WiFi', 'Do not transfer me to a human',
    'Are you a real person?', 'Connect me with the management portal', 'Niunganishe na mtu mwingine kwenye hotspot']) {
    assert.equal(requestsHumanReply(other), false, other);
  }
  assert.equal(requestsHumanReply('Nataka kutoa fedha'),false);
});

test('refund outcome question retains the open case and avoids a ledger verdict', async () => {
  const memory = {language:'sw',handoffPending:true,lastSupport:{system:'wotefy',problem:'Malipo hayaonekani'}};
  const response = await say('Naomba kuuliza hivi pesa zangu zitarudi au ndio nisahau',memory);
  assert.match(response.body,/kuhakiki muamala/);
  assert.deepEqual(response.memory.lastSupport,memory.lastSupport);
  assert.equal(response.notify,true);
});

test('returning package price question keeps the price and clarifies availability scope', async () => {
  for (const text of ['Parkage ya 200 imerudi tena ?', 'Nimeuliza kama parkage ya kuanzia 200 imerudi tena']) {
    assert.match((await say(text)).body,/200.*portal.*bei hiyo/);
  }
});

test('unanswered requests retain the original question for a human', async () => {
  const history = [
    { direction: 'inbound', body: 'Nataka mfumo uoneshe namba yangu' },
    { direction: 'outbound', body: 'Nataka nijibu swali lako vizuri. Unaweza kufafanua sehemu unayotaka nieleze?' },
  ];
  const reply = await say('Kila muda niwe nafafanua swali au sio', {}, history);
  assert.equal(reply.handoff, true);
  assert.match(reply.memory.documentSummary, /namba yangu/);
  assert.equal((await say('Connect me with the man')).handoff, true);
});

test('delayed withdrawals in informal Swahili enter payout review without confusing missing SMS', async () => {
  const { pendingWithdrawalTurn } = await import('../dist/payment-help.js');
  for (const question of ['nime withdraw kwenye wallet 10:56 sijapata pesa', 'Nimetoa pesa lakini sijaipata', 'nishatoa pesa lakn haifiki kwenye cm']) {
    assert.equal(pendingWithdrawalTurn(question), 'report');
    assert.doesNotMatch((await say(question)).body, /Nataka nijibu|I want to answer/);
  }
  assert.equal(pendingWithdrawalTurn('Nimetoa pesa lakini sijapata sms'), undefined);
});

test('operator questions distinguish connected devices from paid sessions and voucher creation', async () => {
  assert.match((await say('Elezea kwenye connected clients')).body, /haithibitishi malipo/);
  assert.match((await say('Nitajuaje kama mtu hajalipia')).body, /rekodi ya malipo/);
  assert.match((await say('Natengenezaje vouchers')).body, /WoteFy|LubFy/);
});

test('a short platform selection continues the connected clients question', async () => {
  const question = 'Elezea kwenye connected clients';
  const first = await say(question);
  const history = [{ direction: 'inbound', body: question }, { direction: 'outbound', body: first.body }];
  for (const [answer, page] of [['LubFy', /\*Clients\*/], ['Natumia WoteFy mkuu', /Live clients/]]) {
    const next = await say(answer, { ...first.memory }, history);
    assert.match(next.body, page);
    assert.equal(next.memory.dashboardQuestion, undefined);
  }
});

test('backup power enquiry clarifies the load and follows a short Wi-Fi reply', async () => {
  const first = await say('Nataka pawabenk');
  assert.match(first.body, /simu au.*Wi-Fi/);
  const next = await say('Kwa wifi', first.memory, [
    {direction:'inbound', body:'Nataka pawabenk'}, {direction:'outbound', body:first.body},
  ]);
  assert.match(next.body, /modeli.*saa ngapi/);
  assert.match((await say('Nataka betri ya kutumia kwenye wifi umeme ukikatika niendelee kufanya kazi')).body, /saa ngapi/);
});

test('backup equipment and runtime do not become a new product search', async () => {
  const question = 'Nataka betri ya kutumia kwenye wifi umeme ukikatika';
  const first = await say(question);
  const history = [{ direction: 'inbound', body: question }, { direction: 'outbound', body: first.body }];
  const reply = await say('EAP 650 na router saa 4', first.memory, history);
  assert.match(reply.body, /saa 4.*lebo/);
  assert.equal(reply.handoff, undefined);
  assert.match((await say('saa 6', first.memory, history)).body, /saa 6.*modeli/);
});

test('LubFy setup on an existing Cudy stays in setup after an account update', async () => {
  const question = 'Nahitaji kuwekewa mfumo kwenye Access point ya Cudy';
  const history = [{direction:'inbound',body:'Nataka kuwekewa Biling system ya lubfy'}];
  const first = await say(question, {}, history);
  assert.match(first.body, /firmware/);
  history.push({direction:'inbound', body:question}, {direction:'outbound', body:first.body});
  const next = await say('Tyr account nimesajili na nimelipia', first.memory, history);
  assert.match(next.body, /umesajili.*Cudy/);
  assert.doesNotMatch(next.body, /TZS/);
});

test('waiting for support for days does not reattach a recent receipt', async () => {
  const { referencesImageContext } = await import('../dist/product-photo.js');
  const question = 'Naomba msaaada Tafadhali siku ya tatu hii';
  assert.equal(referencesImageContext(question), false);
  assert.equal(referencesImageContext('siku ya tatu hii, picha hii ina maana gani?'), true);
  const reply = await say(question, {handoffPending:true,lastSupport:{system:'wotefy',problem:'Internet baada ya malipo'}});
  assert.equal(reply.notify, true);
  assert.doesNotMatch(reply.body, /risiti/);
});

test('standalone links ask for context without echoing private URL parameters', async () => {
  const { standaloneLinkPrompt } = await import('../dist/reply-policy.js');
  const url = 'https://example.test/page?private=123';
  assert.match(standaloneLinkPrompt(url), /kiungo/);
  assert.doesNotMatch(standaloneLinkPrompt(url, 'en'), /private|123/);
  assert.equal(standaloneLinkPrompt('Portal haifunguki ' + url), undefined);
});

test('a short voucher clarification completes the system enquiry without escalating', async () => {
  const first = await say('Mfumo');
  assert.match(first.body, /kujiunga/);
  const reply = await say('Wa vocha', first.memory, [
    { direction: 'inbound', body: 'Mfumo' }, { direction: 'outbound', body: first.body },
  ]);
  assert.match(reply.body, /WoteFy na LubFy.*vocha/);
  assert.equal(reply.handoff, undefined);
  assert.match((await say('Mfumo wa,vocha')).body, /WoteFy na LubFy/);
});

test('voucher enquiries carry equipment answers into the billing choice flow', async () => {
  const first = await say('Mfumo wa vocha');
  const history = [{direction:'inbound', body:'Mfumo wa vocha'}, {direction:'outbound', body:first.body}];
  const empty = await say('Sina vifaa', {...first.memory}, history);
  assert.equal(empty.memory.survey?.waitingFor, 'site');
  const existing = await say('Ninavyo', {...first.memory}, history);
  assert.match(existing.body, /modeli/);
  assert.equal(existing.memory.billingChoicePending, true);
  const brand = await say('Nina Cudy', {...first.memory}, history);
  assert.match(brand.body, /LubFy|firmware|modeli/);
});

test('a voucher prospect without equipment is not asked about owning a router again', async () => {
  let memory = {};
  const history = [];
  for (const body of ['Mfumo', 'Wa vocha', 'Sina vifaa', 'Hostel', 'watu 30']) {
    const reply = await say(body, memory, history);
    memory = reply.memory;
    history.push({direction:'inbound', body}, {direction:'outbound', body:reply.body});
  }
  assert.match(history.at(-1).body, /30.*hostel.*intaneti/i);
  assert.doesNotMatch(history.at(-1).body, /una router/i);
  assert.equal(memory.requirements.users, 30);
});

test('internet speed after the site survey stays in network planning', async () => {
  const survey = {waitingFor:'internet_speed', site:'Hostel', needsEquipment:true};
  for (const [body, rate] of [['Fiber 50 Mbps', 50], ['0.1 Gbps', 100]]) {
    const reply = await say(body, {survey:{...survey}, requirements:{users:30}});
    assert.equal(reply.memory.requirements.internetMbps, rate);
    assert.match(reply.body, /Hostel.*30.*access point/);
    assert.equal(reply.handoff, undefined);
  }
});

test('site layout follows bandwidth without consuming a new shopping question', async () => {
  for (const [answer, expected] of [['sehemu moja wazi','open'], ['hakuna kuta','open'], ['kuna kuta nyingi','obstructed'], ['vyumba tofauti','obstructed'], ['Hamna kifaa kingine?',undefined]]) {
    const speed = await say('Fiber 50 Mbps', {survey:{waitingFor:'internet_speed', site:'Hostel'}, requirements:{users:30}});
    const result = await say(answer, speed.memory, [{direction:'outbound',body:speed.body}]);
    assert.equal(result.memory.requirements.obstacles, expected);
    assert.equal(result.memory.requirements.internetMbps, 50);
    assert.equal(result.memory.survey, undefined);
    if (expected) assert.match(result.body, /30.*Hostel.*access point/i);
    else assert.doesNotMatch(result.body, /Hostel/);
  }
});

test('missing internet reports ask for scope without assuming payment or successful association', async () => {
  for (const body of ['Wateja hawapat internet','Wateja waliogiunga hawakupata internent','Mteja hawezi kuunganisha internet','Ha2pati internet na devise inahama','Wateja hawapati intaneti']) {
    const r = await say(body, {system:'wotefy'});
    assert.match(r.body, /simu moja.*wateja wote/i, body);
    for (const [answer, step] of [['simu moja', /portal/i], ['wateja wote', /WAN/]]) {
      const next = await say(answer, structuredClone(r.memory));
      assert.match(next.body, step);
      assert.equal(next.memory.support.system, 'wotefy');
    }
  }
});

test('WoteFy AP replacement after shopping keeps the new device separate from the old quote', async () => {
  const first = await say('Je kama account ya wotefy nnayo nataka nitoe acces point niweke nyingine',
    {product:{name:'Cudy AP 3000',id:'old'}}, [{direction:'inbound',body:'Vifaa na nunua kwenu'}]);
  assert.match(first.body,/akaunti.*WoteFy.*modeli gani/);
  assert.doesNotMatch(first.body,/TZS|Packages/);
  const next = await say('EAP650',structuredClone(first.memory));
  assert.match(next.body,/Devices.*Adopt.*portal/);
  const other = await say('Cudy AP3000',structuredClone(first.memory));
  assert.match(other.body,/si cha Omada/);
  assert.doesNotMatch(other.body,/Adopt/);
  const english = await say('Can I replace my AP on WoteFy?', {language:'en'});
  assert.match(english.body,/replacement AP.*Which model/);
});

test('a debit with missing credit asks which transaction before following the withdrawal', async () => {
  const first = await say('Ela nmekatwa ijaingia kwenye acount', {system:'wotefy'});
  assert.match(first.body,/unatoa pesa.*malipo/);
  const again = await say('Iyo bada ijaingia',structuredClone(first.memory));
  assert.match(again.body,/salio la mfumo/);
  for (const text of ['Nkmetoa ela kwenye mfumo naimesha toka bado ijafika kwenye acont namba yangu','Kwenye salio la mfumo','kutoa pesa']) {
    const payout = await say(text,structuredClone(again.memory));
    assert.equal(payout.memory.dashboardQuestion,'pending_withdrawal_details',text);
    assert.equal(payout.memory.missingCreditKindPending,undefined);
    assert.match(payout.body,/Withdraw/);
    const missing = await say('Completed lakini bado ijaingia',payout.memory);
    assert.equal(missing.memory.withdrawalReportedStatus,'CompletedNotReceived');
  }
  const checkout = await say('malipo',first.memory);
  assert.equal(checkout.memory.dashboardQuestion,'pending_payment_details');
  assert.doesNotMatch(checkout.body,/withdraw/i);
  const {pendingWithdrawalTurn} = await import('../dist/payment-help.js');
  assert.equal(pendingWithdrawalTurn('Nmetoa pesa ila SMS ijaingia'),undefined);
});

test('contact display keeps the owner portal issue through short location and platform replies', async () => {
  const first = await say('Nahitaji mfumo uoneshe namba ya simu');
  assert.match(first.body,/portal.*dashboard/);
  const dashboard = await say('Dashboard',structuredClone(first.memory));
  assert.match(dashboard.body,/rekodi ya malipo/);
  const portal = await say('Portal ioneshe su iwe na simu ya mhusika?',first.memory);
  assert.match(portal.body,/namba yako ya msaada.*WoteFy au LubFy/);
  const missing = await say('Kwenye marekebisho yenu mmiliki hauoni portal',portal.memory);
  assert.match(missing.body,/Mmiliki.*Portal.*namba/);
  const field = await say('Namba tu',structuredClone(missing.memory));
  assert.match(field.body,/Portal ipo/);
  const which = await say('Portal',missing.memory);
  for (const platform of ['WoteFy','LubFy']) {
    const answer = await say(platform,structuredClone(which.memory));
    assert.match(answer.body,new RegExp(platform+'.*mmiliki.*menyu'));
    assert.equal(answer.handoff,undefined);
  }
});

test('system list follow-ups distinguish equipment ownership from unrelated confirmations', async () => {
  for (const [query,language,yes,no] of [['Mifumo ipi','sw','Ndio','Hapana'],['Which systems do you offer?','en','Yes','Not yet']]) {
    const opening = language === 'sw' ? 'Unauza mifumo' : 'Do you offer billing systems?';
    const offer = await say(opening,{language});
    assert.match(offer.body,/WoteFy.*LubFy/);
    const list = await say(query,offer.memory,[{direction:'inbound',body:opening},{direction:'outbound',body:offer.body}]);
    assert.match(list.body,/WoteFy.*LubFy.*router/i);
    const history = [{direction:'inbound',body:query},{direction:'outbound',body:list.body}];
    const owns = await say(yes,structuredClone(list.memory),history);
    assert.match(owns.body,/model/i);
    const starts = await say(no,structuredClone(list.memory),history);
    assert.equal(starts.memory.survey?.needsEquipment,true);
    const unrelated = await say(yes,structuredClone(list.memory),[{direction:'outbound',body:'Nikueleze zaidi?'}]);
    assert.doesNotMatch(unrelated.body,/chapa na modeli|brands and models/i);
  }
});

test('operator contact requests and unclassified questions take different review paths', async () => {
  for (const text of ['Nataka niweke namba yangu kama ya mtoa huduma','Mfano mteja akiwa na changamoto anitafute kwa namba yangu']) {
    const reply = await say(text);
    assert.match(reply.body,/namba yako ya msaada.*WoteFy au LubFy/);
    assert.equal(reply.unresolvedQuestion,undefined);
  }
  const unknown = await say('Kipengele xyzabc hakieleweki kwangu');
  assert.equal(unknown.unresolvedQuestion,true);
});

test('restating why customers need a phone number does not repeat the platform prompt', async () => {
  const one = await say('Nataka niweke namba yangu kama ya mtoa huduma');
  const two = await say('Mfano mteja akiwa na changamoto anitafute kwa namba yangu',one.memory);
  assert.notEqual(one.body,two.body);
  assert.match(two.body,/dashboard/);
  assert.match((await say('LubFy',two.memory)).body,/LubFy.*kuhariri|LubFy.*unapohariri/);
});

test('backup sizing retains full-site context across brand, runtime and total power in either order', async () => {
  for (const lines of [['Wif mfumo mzima wa vocha Ruiji','saa 4','Jumla 60W'],['Total load 60 W','4 hours'],['Jumla 60 W kwa saa 4']]) {
    let reply = await say('Nataka betri ya kutumia kwenye wifi umeme ukikatika');
    for (const line of lines) {
      reply = await say(line,reply.memory);
      assert.equal(reply.handoff,undefined);
      assert.doesNotMatch(reply.body,/TZS|Katalogi/);
    }
    assert.match(reply.body,/240 Wh/);
    assert.equal(reply.memory.backupSizing,undefined);
  }
  const single = await say('12 W',{backupSizing:{hours:4,equipment:true}});
  assert.match(single.body,/kifaa kimoja/);
  assert.doesNotMatch(single.body,/48 Wh/);
  const changed = await say('Mfumo wa vocha',single.memory);
  assert.equal(changed.memory.backupSizing,undefined);
});

test('promotional vouchers stay separate from paid sales across the reseller conversation', async () => {
  const first = await say('Hi SSDomada support, I need help with: naomba nionyeshe namna ya kutengeneza free vocha bila kuingia kwenye mahesabu');
  assert.match(first.body,/WoteFy.*Packages.*Staff.*Generate vouchers.*mauzo/);
  const next = await say('vocha za bure',first.memory);
  assert.match(next.body,/msimbo mmoja kwa kila mtu.*mauzo/);
  const check = await say('yani kuna watu nataka niwape offer ya vocha za bure kwanza',next.memory);
  assert.match(check.body,/Unaona.*Staff/);
  assert.equal(check.handoff,undefined);
  const ask = await say('Vocha za bure');
  assert.match(ask.body,/WoteFy au LubFy/);
  const answer = await say('LubFy',ask.memory);
  assert.match(answer.body,/LubFy.*Staff.*Add voucher/);
});

test('guest payment checks progress across language changes without assuming nonpayment', async () => {
  let memory = {};
  const history = [];
  for (const [body,expected] of [
    ['I disable the client',/restore.*paid/],
    ['Pls , how can I know if a person has not paid on time',/does not prove payment/],
    ['Nawezaje kujua kama mtu amejiunganisha bila malipo',/vocha.*jaribio/],
    ['Inakuwa ngumu kujua mtu hajalipia . Nisaidie nitajuaje kama mtu hajalipia',/Live clients.*LubFy.*Trial/s],
    ['WoteFy',/Devices.*Live clients.*MAC/],
  ]) {
    const reply = await say(body,memory,history);
    assert.match(reply.body,expected);
    assert.equal(reply.handoff,undefined);
    memory = reply.memory;
    history.push({direction:'inbound',body},{direction:'outbound',body:reply.body});
  }
});

test('a voucher business purchase keeps the seller access concern separate from buying a pass', async () => {
  const first = await say('Nimechukua wifi kwa mt inafaa');
  assert.match(first.body,/vocha.*mfumo mzima/);
  const pass = await say('vocha tu',structuredClone(first.memory));
  assert.match(pass.body,/portal/);
  const concern = await say('Kuna jamaa kuniuzia ile wifi yakuza vourcher hawezi kuniletea utapeli wowote',first.memory);
  assert.match(concern.body,/umiliki.*akaunti/);
  const answer = await say('Yeah yaani manisha huo mfumo anauwezo wa kwingiliya kutumia ile account yake ya zmn',concern.memory);
  assert.match(answer.body,/ikiwa.*ruhusa.*Siwezi kuona/);
  for (const system of ['WoteFy','LubFy']) {
    const guidance = await say(system, structuredClone(answer.memory));
    assert.match(guidance.body,system==='LubFy'?/Staff/:/Omada Controller/);
    assert.match(guidance.body,/Usitume.*OTP/);
  }
  assert.match((await say('Can the previous owner still sign in?',{language:'en'})).body,/if their account retains access/);
  const {sellerAccessHelp} = await import('../dist/support.js');
  assert.equal(sellerAccessHelp('Muuzaji wa access point anapatikana wapi?',undefined,sw=>sw),undefined);
});

test('LubFy scope errors retain Swahili despite the pasted English error', async () => {
  const error = 'resource was not found or is outside the current';
  const one = await say('Inandika '+error);
  assert.match(one.body,/rekodi.*ruhusa/);
  const two = await say('Nikiwasha lubfy kuangalia vocha na mauzo ndio inaniandikia hivii.'+error,one.memory);
  assert.match(two.body,/LubFy.*site sahihi/);
  assert.equal(two.memory.support.system,'lubfy');
  assert.equal(two.memory.language,'sw');
  assert.match((await say('site moja',two.memory)).body,/mmiliki.*ruhusa/);
  const code = await say('LubFy HOTSPOT_RESOURCE_NOT_FOUND',{language:'en'});
  assert.match(code.body,/LubFy.*record/);
});

test('a repeated short range report moves to distance instead of repeating the symptom prompt', async () => {
  const one = await say('Wifi yangu haifiki mbali naomba msaada wako');
  const two = await say('Ndio wifi haifiki mbali nifanyeje',one.memory);
  assert.match(two.body,/mita ngapi/);
  const explain = await say('Distance',two.memory);
  assert.match(explain.body,/makadirio/);
  const three = await say('mita 70',explain.memory);
  assert.match(three.body,/70.*ukuta/);
  assert.equal(three.memory.requirements.coverageMeters,70);
  const clear = await say('Hakuna ukuta',three.memory);
  assert.match(clear.body,/70.*simu mbili/);
});

test('requests for more detail progress beyond the previous answer', async () => {
  for (const [questions, expected] of [
    [['Nielezee hao wawili ambao wameandikwa connected clients','Elezea kwenye connected clients'],/simu na laptop/],
    [['Mambo vp nime withdraw kwenye wallet 10:56 sijapata pesa mpaka mda huu','nime withdraw kwenye wallet 10:56 sijapata pesa mpaka mda huu'],/Pending.*Completed.*OTP/],
    [['Nahitaji kuseti namba yangu kama mtoa huduma','Nataka niweke namba yangu kama ya mtoa huduma','Mfano mteja akiwa na changamoto anitafute kwa namba yangu'],/picha ya menyu/],
  ]) {
    let memory = {};
    const history = [];
    for (const body of questions) {
      const reply = await say(body,memory,history);
      assert.notEqual(reply.body,history.at(-1)?.body);
      assert.equal(reply.handoff,undefined);
      memory = reply.memory;
      history.push({direction:'inbound',body},{direction:'outbound',body:reply.body});
    }
    assert.match(history.at(-1).body,expected);
  }
  assert.match((await say('Unauza nn')).body,/router.*WoteFy.*LubFy/);
  assert.match((await say('Haifinguki ili wateja walipis')).body,/ukurasa.*ombi la malipo/);
  assert.equal((await say('Nisaidie kutoa hiyo ela imekaa hap mda mrefu sana')).memory.dashboardQuestion,'pending_withdrawal_details');
});

test('voucher prompt captions take priority over device selection in an album', async () => {
  const request = 'Kuna simu kama hii aquas hainletei sehemu ya kusign in ili niweke code nafanyaje?';
  const album = {count:2,images:[{mediaId:'31',base64:''},{mediaId:'32',base64:''}]};
  const start = await customerTurn(client,chat(),[request,request].join('\n'),[],false,album);
  assert.match(start.body,/vocha.*WoteFy au LubFy/);
  assert.equal(start.memory.support.problem, request);
  assert.equal(start.memory.support.evidenceMediaId,'31');
  const ref = await customerTurn(client,chat(start.memory),'Hii hapa',[],false,album);
  assert.match(ref.body,/Sign in to network/);
  assert.doesNotMatch(ref.body,/kifaa kipi|modeli/);
  for (const [name,expected] of [['WoteFy',/Profile.*Guest WiFi link/],['LubFy',/Portal.*Open live portal/]]) {
    const step = await say(name,structuredClone(ref.memory));
    assert.match(step.body,expected);
    assert.equal(step.memory.support.evidenceMediaId,'31');
    assert.equal(step.handoff,undefined);
  }
  const {missingGuestSignIn} = await import('../dist/customer-text.js');
  assert.equal(missingGuestSignIn('My phone does not show the admin sign in to enter the OTP code'),false);
  assert.equal(missingGuestSignIn('My phone won’t show sign in to enter the voucher'),true);
});

test('AP failure and pointing back to the customer report stay out of product search', async () => {
  for (const body of ['Ap yangu haiunganishi wateja','Mfumo unagoma kuunganisha wateja']) {
    const reply = await say(body);
    assert.match(reply.body,/kujiunga.*vocha/);
    assert.doesNotMatch(reply.body,/POS|TZS/);
    const next = await say('☝️',reply.memory,[{direction:'inbound',body},{direction:'outbound',body:reply.body}]);
    assert.match(next.body,/Jina la mtandao/);
    assert.equal(next.memory.support.problem,body);
  }
});

test('a missed answer complaint preserves the device topic until the customer switches subjects', async () => {
  const history = [];
  let memory = {};
  for (const text of ['Elezea kwenye connected clients', 'Mbona hujibu?']) {
    const reply = await say(text, memory, history);
    memory = reply.memory;
    history.push({ direction: 'inbound', body: text }, { direction: 'outbound', body: reply.body });
    if (text.startsWith('Mbona')) assert.match(reply.body, /MAC/);
  }
  assert.match((await say('Nikiblock Nini kitatokea', memory, history)).body, /hakiki anwani/i);
  history.push({ direction: 'inbound', body: 'Nataka kubadili password ya akaunti' });
  assert.doesNotMatch((await say('Nikiblock nini kitatokea', memory, history)).body, /Connected Clients/i);
});

test('thanks alone do not approve an order', async () => {
  const reply = await say('🙏🏽 🙏', { awaitingService: true });
  assert.match(reply.body, /Karibu/);
  assert.equal(reply.memory.awaitingService, true);
});

test('carrier examples clarify the failed step without assuming an unpaid voucher', async () => {
  let memory = {};
  const history = [];
  for (const [q, expected] of [
    ['Nilinunua asespoint hapo asa inichagua baaz ya line kuunga', /router/],
    ['Kama jana vodaa na tigoo ilikua inagoma', /kulipia/],
    ['Hujaerewa swali', /inaungana na Wi-Fi/],
    ['Ndio', /ukurasa/],
    ['Mgandao unasumbua', /data ya simu/],
    ['Unauza nn', /Tunauza/]
  ]) {
    const r = await say(q, memory, history);
    assert.match(r.body, expected);
    assert.ok(!r.handoff);
    memory = r.memory;
    history.push({direction:'inbound',body:q}, {direction:'outbound',body:r.body});
  }
  assert.equal(memory.lineDiagnosis, undefined);
});

test('router SIM clarification and a new price request diverge', async () => {
  const r = await say('WiFi inagoma kwa baadhi ya laini');
  assert.equal(r.memory.lineDiagnosis, 'stage');
  assert.match((await say('kwenye router', r.memory)).body, /itambua SIM/);
  assert.doesNotMatch((await say('Bei ya EAP650?', r.memory)).body, /laini|SIM/);
});

test('a support greeting followed by a withdrawal how-to gets instructions, not a ticket', async () => {
  for (const system of ['LubFy','WoteFy']) {
    const greeting = 'Hi Maadam, I need help with ' + system + '.';
    const first = await say(greeting);
    const history = [{direction:'inbound',body:greeting},{direction:'outbound',body:first.body}];
    const r = await say('I want to withdraw my money how I can do', first.memory, history);
    assert.match(r.body, system === 'LubFy' ? /Payments → Withdraw.*Wallet/ : /Withdrawals → Request payout/);
    assert.ok(!r.handoff && !r.memory.lastSupport && !r.memory.support);
    assert.equal(r.memory.paymentHelp.kind,'withdrawal');
  }
  assert.match((await say('Nataka kutoa pesa kwenye LubFy')).body,/Payments → Withdraw/);
  assert.match((await say('How I can withdraw from LubFy?')).body,/Payments → Withdraw/);
  for (const text of ['I want to withdraw but my last payout is pending', 'I want to withdraw my money but it failed', 'I want to withdraw, how can I cancel my request?']) {
    assert.doesNotMatch((await say(text, {system:'lubfy',language:'en'})).body,/Enter the amount|Ingiza kiasi/);
  }
});

test('unrecognized fragments prompt once and preserve the power enquiry for the real reply', async () => {
  const history = [];
  let memory = {};
  const turn = async text => {
    const r = await say(text, memory, history);
    memory = r.memory;
    history.push({direction:'inbound',body:text});
    if (r.body) history.push({direction:'outbound',body:r.body});
    return r;
  };
  const first = await turn('Nataka pawabenk');
  assert.notEqual((await turn('Nataka pawabenk')).body,first.body);
  assert.match((await turn('Uu')).body,/sentensi/);
  for (const fragment of ['Jj','Y','S','L','H']) {
    const r = await turn(fragment);
    assert.equal(r.body,'');
    assert.ok(!r.unresolvedQuestion && !r.handoff);
  }
  assert.match((await turn('ya router kwa saa 4')).body,/jumla/);
  assert.match((await turn('jumla 30W')).body,/120 Wh/);
  assert.equal(memory.fragmentPromptAt,undefined);
  assert.match((await say('Jj',{fragmentPromptAt:Date.now()-95000})).body,/sentensi/);
});

test('a voucher payment prompt gets a check before the platform is known and a distinct next step', async () => {
  const q = 'Mfumo wa vocha siuelewi mtu anapoingiza mala muda mfupi inamdai Tena kulipia tatizo Nini?';
  const first = await say(q);
  assert.match(first.body,/kuanza na kuisha/);
  const next = await say('Inakuwaje Sasa?', first.memory, [{direction:'inbound', body:q},{direction:'outbound',body:first.body}]);
  assert.match(next.body,/Active.*Expired/);
  assert.notEqual(next.body,first.body);
  const active = await say('Bado ipo Active',structuredClone(next.memory));
  assert.equal(active.handoff,true);
  assert.match(active.memory.lastSupport.problem,/vocha/);
  assert.match(active.memory.lastSupport.checkResult,/Active/);
  const expired = await say('Expired',structuredClone(next.memory));
  assert.match(expired.body,/ilifanya kazi/);
  assert.ok(!expired.handoff);
  assert.match((await say('LubFy',next.memory)).body,/LubFy.*vocha/);
  assert.match((await say('After entering a voucher the portal asks me to pay again')).body,/expiry/i);
  assert.doesNotMatch((await say('Vocha inakata mapema')).body,/alipe tena/);
});

test('a late platform selection enriches the pending case once and preserves voucher evidence', async () => {
  const {pendingCasePlatform} = await import('../dist/support.js');
  const original = {problem:'Vocha inamdai tena kulipia',checkResult:'Bado ipo Active',evidenceMediaId:'proof'};
  for (const [text, system] of [['LubFy','lubfy'],['Natumia WoteFy','wotefy']]) {
    const memory = {handoffPending:true,lastSupport:{...original}};
    const reply = await say(text,memory);
    assert.equal(reply.notify,true);
    assert.equal(reply.supportAlert,'handoff');
    assert.ok(!reply.handoff);
    assert.deepEqual(reply.memory.lastSupport,{...original,system});
    assert.equal(pendingCasePlatform(text,{...memory,supportUpdate:{status:'details'}}),system);
    const repeated = await say(text,reply.memory);
    assert.ok(!repeated.notify);
    assert.doesNotMatch(repeated.body,/kujiunga/);
    const resolved = await say(text,{...memory,supportUpdate:{status:'resolved'}});
    assert.ok(!resolved.notify);
    assert.equal(resolved.memory.lastSupport?.system,undefined);
  }
  assert.ok(!pendingCasePlatform('LubFy',{handoffPending:true,lastSupport:{...original,system:'wotefy'}}));
  assert.ok(!pendingCasePlatform('Bei ya LubFy?',{handoffPending:true,lastSupport:original}));
});

test('a payment provider setup question survives a vague opening and a platform-only answer', async () => {
  const previous = await say('BOLT');
  const text = 'yes kwenye kuunga Azam pay kwenye account yangu';
  const reply = await say(text,previous.memory,[{direction:'inbound',body:'BOLT'},{direction:'outbound',body:previous.body}]);
  assert.match(reply.body,/AzamPay.*WoteFy au LubFy/);
  assert.ok(!reply.handoff);
  for (const system of ['LubFy','WoteFy']) {
    const r = await say(system,structuredClone(reply.memory));
    assert.match(r.body,new RegExp(system+'.*Payment gateways.*AzamPay.*Callback URL.*Test'));
    assert.match(r.body,/Usitume/);
    assert.equal(r.memory.gatewaySetup,undefined);
  }
  const english = await say('How do I connect ZenoPay to LubFy?',{language:'en'});
  assert.match(english.body,/LubFy.*Payment gateways.*ZenoPay/);
  assert.doesNotMatch(english.body,/AzamPay|Client Secret/);
  const changed = await say('Nataka kujua bei ya EAP650',reply.memory);
  assert.equal(changed.memory.gatewaySetup,undefined);
  const issue = await say('Mteja amelipa AzamPay lakini hawezi kuunga WiFi');
  assert.doesNotMatch(issue.body,/Payment gateways/);
});

test('early disconnection is separate from an earlier missing dashboard payment', async () => {
  const initial = {handoffPending:true,lastSupport:{system:'wotefy',problem:'Mteja kalipia na hajaunganishwa',checkResult:'Hela haijasoma kwenye dashboard'}};
  const q = 'Pia Kuna changamoto wateja wanakuwa disconnected kabla ya mda wao kuisha';
  const first = await say(q, initial);
  assert.match(first.body,/kikomo cha data.*Active.*Expired/);
  assert.equal(first.memory.lastSupport.checkResult,initial.lastSupport.checkResult);
  assert.equal(first.memory.support.system,'wotefy');
  const example = 'Kuna mteja alifanya malipo Tarehe 17/12/2026 ya combo ya week mbili Leo amekuwa disconnected';
  const next = await say(example,structuredClone(first.memory));
  assert.equal(next.handoff,true);
  assert.equal(next.memory.lastSupport.checkResult,example);
  assert.match(next.memory.lastSupport.problem,/kabla ya mda/);
  assert.doesNotMatch(next.body,/haijasoma|ufafanue/);
  const active = await say('Bado ipo Active',structuredClone(first.memory));
  assert.equal(active.handoff,true);
  assert.match(active.body,/asilipe tena/);
  assert.match((await say('Expired',first.memory)).body,/muda gani/);
});

test('late business and site names enrich an open case without replacing the original evidence', async () => {
  const {supportAdminMessage,pendingCaseName} = await import('../dist/support.js');
  const original = {system:'wotefy',problem:'Kifurushi kimekatika',checkResult:'Combo ya wiki mbili',email:'owner@example.test'};
  const memory = {handoffPending:true,lastSupport:original};
  const brand = await say("Brend name Mji S' Internet Service",memory);
  assert.equal(brand.notify,true);
  assert.equal(brand.memory.lastSupport.brandName,"Mji S' Internet Service");
  const repeat = await say("Brand name Mji S' internet Service",brand.memory);
  assert.ok(!repeat.notify && !repeat.handoff);
  assert.match(repeat.body,/tayari/);
  const site = await say('Jina la site ni Kituo 2',repeat.memory);
  assert.equal(site.memory.lastSupport.siteName,'Kituo 2');
  const alert = supportAdminMessage(chat(site.memory),site.memory.lastSupport,site.supportAlert,false);
  for (const fragment of ['Jina la biashara','Kituo 2','Combo ya wiki mbili','owner@example.test','WoteFy']) assert.ok(alert.includes(fragment),fragment);
  const requested = pendingCaseName('Site name: Main Hall',{...memory,supportUpdate:{status:'details'}});
  assert.equal(requested.details.checkResult,original.checkResult);
  assert.equal(requested.details.siteName,'Main Hall');
  for (const text of ['Brand name gani','Brand name PIN 1234','Site name: 0712345678','Jina la site ni nini?', 'Site name: https://example.test']) assert.ok(!pendingCaseName(text,memory));
  assert.ok(!pendingCaseName('Brand name ABC',{...memory,supportUpdate:{status:'resolved'}}));
  assert.ok(!pendingCaseName('Brand name ABC',{lastSupport:original}));
});

test('guest expiry notifications use the support greeting platform without assuming SMS delivery', async () => {
  const first = await say('Hi Boke, I need help with LubFy.');
  const q = 'I want to know if clients connected to my WI-FI get notified when the session ends';
  const r = await say(q,first.memory);
  assert.match(r.body,/LubFy.*remaining time.*can’t confirm/);
  assert.ok(!r.handoff && !r.memory.support);
  const ask = await say('Je wateja wanapata SMS muda wa kifurushi ukiisha?');
  assert.match(ask.body,/WoteFy au LubFy/);
  assert.match((await say('WoteFy',ask.memory)).body,/kabla.*Customer SMS/);
});

test('expiry comparison switches the topic platform without changing the account in use', async () => {
  const first = await say('Do clients get notified when the session ends?',{systemInUse:'lubfy',language:'en'});
  const other = await say('What about WoteFy?',first.memory);
  assert.match(other.body,/WoteFy.*SMS/);
  assert.equal(other.memory.systemInUse,'lubfy');
  for (const q of ['How do I enable it?','Naiwashaje?']) {
    const next = await say(q,structuredClone(other.memory));
    assert.match(next.body,/Automations.*Package ending soon.*Save SMS settings/);
    assert.ok(!next.handoff);
  }
  const back = await say('Na LubFy je?',other.memory);
  assert.doesNotMatch((await say('Naiwashaje?',back.memory)).body,/Package ending soon/);
  const changed = await say('Nataka kujua bei ya EAP650',other.memory);
  assert.equal(changed.memory.expiryTopic,undefined);
});

test('a misspelled answer to the platform question continues the existing support case', async () => {
  const problem = 'Portal haifunguki kwenye simu';
  const ask = text => say(text, {support:{waitingFor:'system',problem}});
  for (const [text,system] of [['lubft','lubfy'],['kwenye luby','lubfy'],['Lufby',''],['Watefy','wotefy'],['natumia wotfy mkuu','wotefy'],['sio lubft',''],['wote',''],['lubft au watefy','']]) {
    const r = await ask(text);
    assert.equal(r.memory.support?.system ?? '',system,text);
    if (system) {
      assert.equal(r.memory.support.problem,problem);
      assert.doesNotMatch(r.body,/WoteFy au LubFy/);
    }
  }
  assert.equal((await say('luby')).memory.support?.system,undefined);
});

test('prefilled support greetings preserve subscription price and payment instructions',async()=>{
  for(const [q,menu] of [
    ['Hi SSDomada support, I need help with how much to pay for subscription na how to pay??', /Renew & pay/],
    ['Hello LubFy support: I need help with how to pay my subscription and how much it costs', /Billing/]
  ]){
    const r=await say(q);
    assert.match(r.body,menu);
    assert.match(r.body,/depends on your plan|current plans/);
    assert.ok(!r.handoff);
  }
  const paid=await say('Hi SSDomada support, I need help with my subscription. I already paid but it is pending');
  assert.doesNotMatch(paid.body,/Renew & pay/);
});

test('additional WoteFy account distinguishes a new login from another site',async()=>{
  const r=await say('Hi SSDomada support, I need help with:I want to add another account');
  assert.match(r.body,/separate WoteFy login.*another site/);
  assert.match((await say('a new account',structuredClone(r.memory))).body,/ssdomada.site\/register/);
  assert.match((await say('another site',structuredClone(r.memory))).body,/site limit/);
  assert.match((await say('Nataka kuongeza akaunti nyingine',{system:'wotefy',language:'sw'})).body,/akaunti tofauti/);
  for(const q of ['I cannot add another account','LubFy add another account','My bank says add another account'])
    assert.doesNotMatch((await say(q,{system:'wotefy'})).body,/separate WoteFy login/);
});

test('voucher reconciliation compares entries with payments, preserving time evidence on handoff',async()=>{
  const q='Mimi niko mbali kuna jamaa nilimuachia vocha\n\nLeo Mimi nineona kauza vocha za elfu tano mbili, lakini yeye anasema kauza moja, hapo kuna changamoto gani?';
  const r=await say(q,{support:{waitingFor:'problem',system:'lubfy'}});
  assert.match(r.body,/Rekodi ya vocha.*malipo.*ripoti ya mauzo/);
  const detail='Hizo za saa 4 na saa 5,mimi naona mbili ila yeye anasema moja';
  const next=await say(detail,r.memory);
  assert.equal(next.handoff,true);
  assert.equal(next.memory.lastSupport.system,'lubfy');
  assert.match(next.memory.lastSupport.problem,/elfu tano/);
  assert.equal(next.memory.lastSupport.checkResult,detail);
  assert.match(next.body,/tofauti ya mauzo/);
  const {voucherSalesMismatch}=await import('../dist/support.js');
  assert.equal(voucherSalesMismatch('The dashboard shows two voucher sales but the seller says one'),true);
  assert.equal(voucherSalesMismatch('Nataka kuuza vocha mbili lakini sijui bei'),false);
});

test('a support greeting does not lock the language or turn a withdrawal into a guest payment',async()=>{
  let memory={language:'sw',support:{waitingFor:'system',problem:'Malipo yanakwama'}};
  const history=[];
  const ask=async text=>{
    const r=await say(text,memory,history);
    memory=r.memory;
    history.push({direction:'inbound',body:text},{direction:'outbound',body:r.body});
    return r.body;
  };
  await ask('Hi SSDomada support, I need help with:');
  assert.match(await ask('Najaribu kutoa pesa inakataa'),/historia ya kutoa pesa.*linakataliwa/);
  assert.equal(memory.language,'sw');
  assert.equal(memory.system,'wotefy');
  assert.match(await ask('Nimetoa pesa Jana mpka sasa hajafika'),/Withdrawals.*Tarehe.*Kiasi/);
  assert.equal(memory.dashboardQuestion,'pending_withdrawal_details');
  assert.match(await ask('Nauliza kwani mteja akijihudumia mwenyewe kwenye kifurushi Cha 500 kinaakataa shida nini'),/WoteFy.*malipo/);
  assert.notEqual(memory.dashboardQuestion,'pending_withdrawal_details');
});

test('withdrawal failures distinguish unsent requests from missing payouts and preserve explicit language',async()=>{
  const {pendingWithdrawalTurn}=await import('../dist/payment-help.js');
  const {messageLanguage}=await import('../dist/customer-text.js');
  assert.equal(messageLanguage('Hi LubFy support, I need help with: Ninajaribu kutoa hela inagoma'),'sw');
  assert.equal(pendingWithdrawalTurn('Nilitoa fedha hazijafika'),'report');
  assert.equal(pendingWithdrawalTurn('Nimetoa pesa lakini SMS haijafika'),undefined);
  assert.equal(pendingWithdrawalTurn('Mteja ananunua vocha inakataa'),undefined);
  const r=await say('Nashindwa kutoa hela',{preferredLanguage:'en',system:'lubfy'});
  assert.match(r.body,/withdrawal history.*rejected/);
  assert.doesNotMatch(r.body,/Pending/);
});

test('saved equipment cannot override a guest payment issue after approval',async()=>{
  const memory={language:'sw',facts:{equipment:'TP-Link Omada'},handoffPending:true,lastSupport:{system:'wotefy',problem:'Wateja hawapati huduma'}};
  const first=await say('Mfumo hausaport mteja anapofanya malipo akiingiza pin ya Mix by ya au Airtel Money muamala haukatwi kwake',memory);
  assert.match(first.body,/historia ya malipo.*Pending.*Failed/);
  assert.match(first.memory.support.problem,/Mixx.*Airtel/);
  assert.equal(first.memory.support.system,'wotefy');
  const second=await say('Ya nje Ya Tplink ya Omada',structuredClone(first.memory));
  assert.match(second.body,/malipo ya mteja/);
  const third=await say('Sijakuelewa Mimi natumia Rauter ya yas na mfumo wa vocha wa tip link Omada kupitia app yenu ya omada',second.memory);
  assert.match(third.body,/simu ya mteja.*kukataliwa/);
  const status=await say('Failed',structuredClone(first.memory));
  assert.match(status.body,/tarehe.*kiasi/i);
  assert.equal(status.memory.support.paymentStatus,'Failed');
  const feedback=await say('Hivi we mtoa huduma unaelewa unachojibu?',third.memory);
  assert.equal(feedback.memory.lastSupport.checkResult,undefined);
  assert.match(feedback.memory.lastSupport.problem,/Mixx.*Airtel/);
  assert.equal(feedback.handoff,true);
  for(const r of [first,second,third,status,feedback]) assert.doesNotMatch(r.body,/hotspot ya ndani|WoteFy ina captive/);
});

test('guest payment diagnosis avoids storing PINs and ignores unrelated sales and payout questions',async()=>{
  const {guestDebitTurn}=await import('../dist/payment-help.js');
  const en=(_,english)=>english;
  const memory={system:'lubfy'};
  assert.match(guestDebitTurn('The customer entered PIN 4321 but was not charged',memory,en),/payment history/);
  assert.doesNotMatch(JSON.stringify(memory),/4321/);
  for (const text of ['Customer entered PIN but withdrawal was not debited','The guest entered a PIN and was charged','How much is a TP-Link router?'])
    assert.equal(guestDebitTurn(text,memory,en),undefined);
});

test('guest package failure progresses from loading to a captioned authorization issue and a late platform answer',async()=>{
  let memory={language:'sw',facts:{equipment:'Omada'}};
  const history=[];
  const ask=async(text,photo)=>{
    const r=await customerTurn(client,chat(memory),text,history,false,photo);
    assert.ok(!r.handoff);
    assert.doesNotMatch(r.body,/subscription ya mfumo|bundle ya vifaa|jina la ukurasa/);
    history.push({direction:'inbound',body:text},{direction:'outbound',body:r.body});
    memory=r.memory;
    return r.body;
  };
  assert.match(await ask('Kuna changamoto ya malipo ya huduma mbona wateja wangu wanakwama kulipia vifurushi?'),/ombi la kuthibitisha/);
  assert.match(await ask('Kifurushi cha mteja yaani mteja anapolipia Kifurushi mfumo Hau Comfam inaishia kulod tu'),/kupakia.*kabla.*baada/);
  const caption='Inaishia hapo tu mteja akiingiza pini Hela haikatwi kwake wala hapati intaneti mimi sielewe shida ni mtandao au maananikiuuza Vocha inaconect ila automatic ndo inakataa';
  const {symptomOf}=await import('../dist/customer-text.js');
  assert.equal(symptomOf(caption),'guest_checkout_failure');
  assert.equal(symptomOf('Vocha inakataa'),'voucher_redemption');
  assert.equal(symptomOf('Mteja akiingiza vocha inakataa'),'voucher_redemption');
  assert.match(await ask(caption,{count:1,images:[{mediaId:'77'}]}),/vocha inafanya kazi.*Pending.*Failed/);
  await ask('Hakuna ujumbe naouona zaidi ya hivyo');
  assert.match(await ask('Kwenye WoteFy'),/WoteFy.*historia ya malipo/);
  assert.equal(memory.support.evidenceMediaId,'77');
  assert.equal(memory.support.system,'wotefy');
  assert.match(memory.support.problem,/haijakatwa/);
  assert.equal(memory.dashboardQuestion,'pending_payment_details');
});

test('client list caption wins over device identification and an acknowledgement keeps its context',async()=>{
  let memory={language:'sw',deviceIdentification:{purpose:'help',model:'EAP110-OUTDOOR'},handoffPending:true,lastSupport:{system:'wotefy',problem:'Siwezi kuingia kwenye akaunti'}};
  const history=[];
  const ask=async(text,photo)=>{
    const r=await customerTurn(client,chat(memory),text,history,false,photo);
    assert.doesNotMatch(r.body,/Modeli uliyoonyesha|stika|Unaweza kufafanua/);
    memory=r.memory;
    history.push({direction:'inbound',body:text},{direction:'outbound',body:r.body});
    return r.body;
  };
  assert.match(await ask('Hii ni kitu gani inaonyesha wapo online lakini sikuwaunga mimi',{count:1}),/halithibitishi kuwa ina intaneti/);
  assert.equal(memory.deviceIdentification,undefined);
  assert.match(await ask('Nataka. Kujua hiyo connected clients ni nini'),/Live clients/);
  assert.match(await ask('Ndio'),/MAC/);
  assert.match(await ask('Nielezee hao wawili ambao wameandikwa connected clients'),/simu na laptop/);
  assert.match(await ask('Elezea kwenye connected clients'),/Live clients/);
  assert.match(await ask('Mbona hujibu'),/MAC/);
});

test('an ambiguous yes does not select the client platform or restart device identification',async()=>{
  const first=await say('What does connected clients mean?',{language:'en'});
  const ack=await say('Yes', first.memory,[{direction:'outbound',body:first.body}]);
  assert.match(ack.body,/WoteFy or LubFy/);
  assert.equal(ack.memory.dashboardQuestion,'connected_clients_platform');
  assert.match((await say('LubFy',ack.memory)).body,/\*Clients\*/);
});

test('gateway changes confirm uncertain names and keep direction through short answers',async()=>{
  const context={language:'sw',handoffPending:true,lastSupport:{system:'lubfy',problem:'mteja aungi'}};
  const pending=await say('inasoma sana pendeng muda mrefu',context);
  assert.match(pending.body,/malipo ya mteja.*kifaa/);
  assert.match((await say('kifaa',structuredClone(pending.memory))).body,/LubFy.*modeli/);
  assert.match((await say('malipo ya mteja',structuredClone(pending.memory))).body,/historia ya malipo/);
  assert.match((await say('kutoa pesa',structuredClone(pending.memory))).body,/Wallet/);
  const change=await say('ndio nataka  nibadilishiwe baada ya famipay mpaka snep',pending.memory);
  assert.match(change.body,/FimiPay kwenda Snippe\?/);
  assert.doesNotMatch(change.body,/Packages|Test/);
  const guide=await say('nielekeze',change.memory);
  assert.match(guide.body,/Payment gateways.*FimiPay kwenda Snippe/);
  const yes=await say('Ndio mkuu',guide.memory);
  assert.match(yes.body,/LubFy.*Snippe.*Test.*FimiPay/);
  assert.match((await say('haipo',structuredClone(yes.memory))).body,/Acha FimiPay/);
  assert.match((await say('naiona',structuredClone(yes.memory))).body,/Chagua Snippe/);
  const other=await say('Natengenezaje vocha kwenye WoteFy?',guide.memory);
  assert.equal(other.memory.gatewaySwitch,undefined);
  assert.doesNotMatch(other.body,/Snippe/);
});

test('gateway switch distinguishes source, target, and platform from changes to packages',async()=>{
  const first=await say('How can I switch from ZenoPay to AzamPay?',{language:'en'});
  assert.match(first.body,/ZenoPay to AzamPay.*WoteFy or LubFy/);
  assert.match((await say('WoteFy',first.memory)).body,/WoteFy.*AzamPay.*Test.*ZenoPay/);
  assert.match((await say('Nataka kubadili nitumie Snippe badala ya FimiPay kwenye LubFy')).body,/LubFy.*Snippe.*Test.*FimiPay/);
  const other=await say('Nataka kubadili kifurushi kutoka FimiPay kwenda Snippe');
  assert.equal(other.memory.gatewaySwitch,undefined);
});

test('short guest join failures keep the platform and avoid assuming a payment issue',async()=>{
  const intro=await say('Hi Maadam, I need help with LubFy.');
  const issue=await say('nina shida',intro.memory);
  for(const q of ['mteja aungi','mteja wangu hajiungi','wateja hawaungi']) {
    const r=await say(q,structuredClone(issue.memory));
    assert.match(r.body,/Wi-Fi.*ukurasa/);
    assert.equal(r.memory.support.system,'lubfy');
    assert.ok(!r.handoff);
  }
  const {symptomOf}=await import('../dist/customer-text.js');
  assert.notEqual(symptomOf('Mteja amelipa lakini hajiungi'),'wifi_join');
  assert.notEqual(symptomOf('Mteja haungi bluetooth'),'wifi_join');
});

test('a connection warning is localized before investigating the sign-in page',async()=>{
  const intro=await say('Hi SSDomada support, I need help with:');
  const r=await say("Some phones of mkopo can't connect or rander hard to get connection portal",intro.memory);
  assert.match(r.body,/Wi-Fi.*sign-in page/);
  const observed=await say('Connected not secure',r.memory);
  assert.match(observed.body,/Wi-Fi settings.*browser/);
  const ack=await say('Okay I will',observed.memory);
  assert.ok(!ack.handoff);
  assert.equal(ack.memory.support.system,'wotefy');
  const comparison=await say('Ukitaka kuunga sim za mkopo zinagoma na zikikubali ni kwa mbinde sana',structuredClone(ack.memory));
  assert.match(comparison.body,/Tulinganishe.*Not secure/);
  assert.match((await say('in the browser',structuredClone(ack.memory))).body,/Do not enter/);
  assert.match((await say('Wi-Fi settings',structuredClone(ack.memory))).body,/sign-in page/);
});

test('withdrawal date ranges keep manual confirmation and model feedback in the same case',async()=>{
  const history=[];
  let memory={};
  const ask=async text=>{
    const r=await say(text,memory,history);
    history.push({direction:'inbound',body:text},{direction:'outbound',body:r.body});
    memory={...r.memory,...(r.handoff?{handoffPending:true}:{})};
    return r;
  };
  await ask('Hi Maadam, I need help with LubFy.');
  await ask('Pending withdrawal');
  const detail=await ask('Since December 24 up to day December 25.  Amount is 42000');
  assert.equal(detail.supportAlert,'payment_review');
  assert.equal(memory.lastSupport.paymentKind,'withdrawal');
  assert.equal(memory.lastSupport.system,'lubfy');
  assert.match(memory.lastSupport.checkResult,/December 24.*December 25.*42000/);
  assert.doesNotMatch(memory.lastSupport.checkResult,/TZS|2026/);
  for(const text of ['Is this transaction require mannual confirmation?', 'I think this question is over your memory ability so tell the team to train your model more']){
    const r=await ask(text);
    assert.match(r.body,/manual approval.*already has/);
    assert.doesNotMatch(r.body,/other models|router|clarify|send the date/i);
    assert.ok(!r.handoff);
  }
});

test('manual approval context is scoped to withdrawals and reported periods exclude invalid dates',async()=>{
  const {paymentDetailsForReview,asksManualApproval}=await import('../dist/payment-help.js');
  const check=q=>paymentDetailsForReview(q,'pending_withdrawal_details');
  assert.match(check('From Jan 3, 2026 until January 5, 2026 amount: TZS 40,000'),/Jan 3.*January 5.*TZS 40,000/);
  assert.equal(check('From Feb 30 to March 1 amount is 5000'),undefined);
  assert.equal(check('From May 2 to May 3 amount is 1000 PIN 1234'),undefined);
  assert.equal(asksManualApproval('Does a guest payment need manual approval?'),false);
  assert.equal(asksManualApproval('Je lazima ithibitishwe na admin?'),true);
  const r=await say('Does it need manual approval?',{language:'en',dashboardQuestion:'pending_withdrawal_details'});
  assert.match(r.body,/Send the date and amount/);
  assert.equal(r.memory.dashboardQuestion,'pending_withdrawal_details');
});

test('backup load choice survives a repeated enquiry and keeps a known duration', async () => {
  const first = await say('Nataka pawabenk');
  const repeat = await say('Nataka pawabenk', first.memory, [
    {direction:'inbound',body:'Nataka pawabenk'}, {direction:'outbound',body:first.body},
  ]);
  const wifi = await say('Kwa wifi', repeat.memory, [
    {direction:'inbound',body:'Nataka pawabenk'}, {direction:'outbound',body:repeat.body},
  ]);
  assert.match(wifi.body,/modeli.*saa ngapi/);
  const duration = await say('saa 4',wifi.memory);
  const load = await say('vifaa vya Wi-Fi',duration.memory);
  assert.match(load.body,/saa 4.*modeli/);
  assert.match((await say('jumla 30W',load.memory)).body,/120 Wh/);
  assert.doesNotMatch((await say('Kwa wifi')).body,/vitakavyotumia betri/);
});

test('frustration about an open portal case preserves evidence and flags work impact once', async () => {
  const original = {system:'wotefy',problem:'Mteja katika simu yake portal ya Malipo haifunguki ili mteja alipe',checkResult:'Hazifunguki'};
  let memory = {language:'sw',handoffPending:true,lastSupport:original};
  const history = [];
  for (const [body,expected,notify] of [
    ['Huuu mfumo wenu unachangamoto',/portal/,false],
    ['Nashindwa kufanya Kazi,',/kazi/,true],
    ['Nashindwa kufanya kazi',/kazi/,false],
    ['Kila muda niwe nafafanua swali au sio',/Huhitaji kurudia/,false],
  ]) {
    const r = await say(body,memory,history);
    assert.match(r.body,expected);
    assert.ok(!r.handoff);
    assert.equal(Boolean(r.notify),notify);
    assert.deepEqual(r.memory.lastSupport,original);
    memory = r.memory;
    history.push({direction:'inbound',body},{direction:'outbound',body:r.body});
  }
  const resolved = await say('Nashindwa kufanya kazi',{...memory,supportUpdate:{status:'resolved'}});
  assert.doesNotMatch(resolved.body,/bado liko wazi/);
});

test('returning shorthand greetings and help requests do not escalate stale clarification',async()=>{
  const history = [
    {direction:'inbound',body:'Nisaidie wateja wanasunbua'},
    {direction:'outbound',body:'Nataka nijibu swali lako vizuri. Unaweza kufafanua sehemu unayotaka nieleze?',occurred_at:new Date(Date.now()-11*86400000)},
  ];
  const hello = await say('Vp kiongoz',{},history);
  assert.ok(!hello.handoff);
  assert.match(hello.body,/poa|karibu|nikusaidie/i);
  for (const text of ['Naitaj msada','Nahitaji msaada','Naomba msada mkuu']) {
    const r = await say(text,hello.memory,[...history,{direction:'inbound',body:'Vp kiongoz'},{direction:'outbound',body:hello.body}]);
    assert.ok(!r.handoff);
    assert.match(r.body,/kinachotokea/);
  }
  assert.ok(!(await say('Hii hapa',{},history)).handoff);
  const agent = await say('Naomba mhudumu',{},history);
  assert.ok(agent.handoff);
  assert.doesNotMatch(agent.memory.documentSummary ?? '',/wanasunbua/);
});

test('a phone stuck obtaining IP before voucher checkout needs Wi-Fi support, not a sale',async()=>{
  for(const text of ['I bought a voucher for 500 for 6 hours and my time finished. Now I want to buy again, but my phone is stuck on "Obtaining IP address" then shows "Saved". I tried to forget the network and reconnect. Please help me, I want to pay again.',
    'Nataka kulipa tena lakini simu inakwama kwenye obtaining IP address','My WiFi shows IP configuration failure']) {
    const r = await say(text,{systemInUse:'lubfy'});
    assert.match(r.body,/IP/);
    assert.match(r.body,/simu nyingine|another phone/);
    assert.equal(r.memory.support?.system,'lubfy');
    assert.ok(!r.handoff && r.stage!=='ready_to_pay');
  }
});

test('IP diagnostic replies advance to the right check instead of forwarding a bare answer',async()=>{
  const initial = await say('My phone is stuck on obtaining IP address. I want to pay again.',{systemInUse:'lubfy',language:'en'});
  for (const text of ['Yes','Other phones connect fine','Simu nyingine zinakubali']) {
    const r = await say(text,structuredClone(initial.memory));
    assert.match(r.body,/DHCP/);
    assert.ok(!r.handoff);
    assert.equal(r.memory.support.system,'lubfy');
    assert.doesNotMatch((await say('Yes',r.memory)).body,/does it show Automatic/);
  }
  for (const text of ['No','Simu zote zinagoma','Other phones fail too']) {
    const r = await say(text,structuredClone(initial.memory));
    assert.match(r.body,/also stuck|pia inakwama/);
    assert.ok(!r.handoff);
  }
});

test('new package assistance keeps the request across short replies and forwards terms once', async () => {
  const first = await say('Naitaj kuundiwa pakeji ya vifurush');
  assert.ok(first.handoff);
  assert.match(first.body,/bei gani.*muda gani/);
  assert.doesNotMatch(first.body,/Adjust/);
  let memory = {...first.memory,handoffPending:true};
  for (const text of ['Siwez','Mimi siwez kuunda kiongoz']) {
    const next = await say(text,memory);
    assert.match(next.body,text === 'Siwez' ? /Huhitaji kukiunda mwenyewe/ : /Tuanze na kifurushi/);
    assert.ok(!next.handoff && !next.notify);
    memory = next.memory;
  }
  const system = await say('LubFy',memory);
  assert.ok(system.notify && !system.handoff);
  const terms = await say('500 kwa saa 6',system.memory);
  assert.ok(terms.notify && !terms.handoff);
  assert.equal(terms.memory.lastSupport.system,'lubfy');
  assert.equal(terms.memory.lastSupport.checkResult,'500 kwa saa 6');
  assert.equal(terms.supportAlert,'handoff');
  assert.equal(terms.memory.packageSetup,undefined);
});

test('self-service package creation is separate from editing and unrelated questions', async () => {
  const first = await say('How do I create a package on WoteFy?',{language:'en'});
  assert.match(first.body,/Packages.*add a new package/);
  assert.ok(!first.handoff);
  assert.ok((await say('I cannot',structuredClone(first.memory))).handoff);
  const change = await say('Natengenezaje vocha kwenye WoteFy?',first.memory);
  assert.match(change.body,/Generate vouchers/);
  assert.equal(change.memory.packageSetup,undefined);
});

test('short requests for the next step follow the actual case state without a second handoff',async()=>{
  const lastSupport={problem:'Portal ya malipo haifunguki',system:'wotefy'};
  const memory={handoffPending:true,lastSupport,language:'sw'};
  for(const [question,match] of [['Natakiwa kufanya nn',/subiri jibu/],['Nasubir timu inipe majibu',/foleni/],['Bado nasubiri majibu ya timu mkuu',/foleni/],['I am waiting for the team to respond',/queue/]]) {
    const result=await say(question,structuredClone(memory));
    assert.match(result.body,match);
    assert.ok(!result.handoff && !result.notify);
    assert.deepEqual(result.memory.lastSupport,lastSupport);
  }
  for(const [status,match] of [['progress',/inaendelea/],['details',/taarifa za ziada/],['resolved',/imefungwa/],['awaiting_confirmation',/inafanya kazi/]]) {
    const r=await say('Natakiwa kufanya nini sasa?',{...memory,supportUpdate:{status}});
    assert.match(r.body,match);
  }
  assert.doesNotMatch((await say('Natakiwa kufanya nn')).body,/subiri jibu|foleni/);
});

test('binding question uses the confirmed platform and reads the package state separately',async()=>{
  const {bindingHelp}=await import('../dist/dashboard-help.js');
  const text='Hii option ya binding ni nini';
  const first=await say(text,{support:{system:'wotefy',waitingFor:'problem'},language:'en'});
  assert.match(first.body,/WoteFy.*MAC.*Bypass.*Normal.*Block/);
  assert.ok(!first.handoff);
  assert.match((await say(text)).body,/WoteFy.*LubFy.*router/);
  assert.doesNotMatch((await say('What is IP binding on my router?',{systemInUse:'wotefy'})).body,/Bypass/);
  assert.match(bindingHelp(sw=>sw,'Binding Pending BYPASS PACKAGE expired'),/Expired.*kimeisha/);
  assert.doesNotMatch(bindingHelp(sw=>sw,'Binding Pending BYPASS PACKAGE'),/Expired/);
});

test('next steps after the Binding screenshot ask for intent before suggesting any change',async()=>{
  const {bindingHelp}=await import('../dist/dashboard-help.js');
  const body=bindingHelp(sw=>sw,'Binding Pending BYPASS PACKAGE expired');
  const memory={systemInUse:'wotefy',language:'sw'};
  const ask=await say('Natakiwa kufanya nn',memory,[{direction:'outbound',body}]);
  assert.match(ask.body,/Bypass.*Normal/);
  assert.ok(!ask.handoff);
  for(const [choice,expected] of [['Bypass',/kifurushi.*Hifadhi/],['Normal',/Normal.*Hifadhi/]]){
    const r=await say(choice,structuredClone(ask.memory),[{direction:'outbound',body:ask.body}]);
    assert.match(r.body,expected);
    assert.ok(!r.handoff);
  }
  const old=await say('Natakiwa kufanya nn',memory,[{direction:'outbound',body,occurred_at:new Date(0)}]);
  assert.doesNotMatch(old.body,/Bypass/);
});

test('a refund request survives repetition and routes payment details to review once', async () => {
  const start = await say('Habari Maadam, nahitaji msaada kuhusu LubFy.');
  const first = await say('Nirudishie pesa yangu kama hamtaki kutoa huduma',start.memory);
  assert.match(first.body,/kurejeshewa pesa/);
  const repeat = await say('Nataka pesa yangu',first.memory);
  assert.match(repeat.body,/tarehe na kiasi/);
  const done = await say('Nililipa jana TZS 25000',repeat.memory);
  assert.equal(done.handoff,true);
  assert.equal(done.supportAlert,'payment_review');
  assert.equal(done.memory.lastSupport.system,'lubfy');
  assert.match(done.memory.lastSupport.checkResult,/jana.*25000/);
  const again = await say('Nataka pesa yangu',{...done.memory,handoffPending:true});
  assert.match(again.body,/Timu imepokea/);
  assert.ok(!again.handoff);
});

test('refund details can arrive in either order without taking over unrelated messages',async()=>{
  for(const [a,b] of [['TZS 15000','2026-12-22'],['2026-12-22','TZS 15000']]){
    const start=await say('I want a refund',{systemInUse:'wotefy',language:'en'});
    const partial=await say(a,start.memory);
    assert.ok(!partial.handoff);
    const done=await say(b,partial.memory);
    assert.equal(done.supportAlert,'payment_review');
    assert.match(done.memory.lastSupport.checkResult,/2026-12-22.*15000/);
  }
  for(const q of ['Nataka pesa yangu','I do not want a refund','Sitaki kurudishiwa pesa']){
    assert.notEqual((await say(q)).memory.support?.problem,'Ombi la kurejeshewa pesa');
  }
});

test('links alone cannot become a troubleshooting result or close the pending check',async()=>{
  const first=await say('Mtandao unayumba hautulii kwanini',{language:'sw',systemInUse:'wotefy'});
  const before=structuredClone(first.memory);
  assert.equal(before.support.waitingFor,'check');
  for(const link of ['https://example.test/path?private=123','www.example.test/a','https://example.test/a\nhttps://example.test/b']){
    const r=await say(link,first.memory);
    assert.match(r.body,/kiungo/);
    assert.doesNotMatch(r.body,/example|private/);
    assert.deepEqual(r.memory.support,before.support);
    assert.ok(!r.handoff && !r.memory.lastSupport);
  }
  const {standaloneLinkPrompt}=await import('../dist/reply-policy.js');
  assert.equal(standaloneLinkPrompt('https://example.test/a\nPortal haifunguki'),undefined);
});

test('the payer fee question sets the language independently of the support link',async()=>{
  for(const text of ['Hi SSDomada support, I need help with: mteja akifanya malipo huo anakatwa..?',
    'Hello LubFy support, I need help with: Je wateja wanakatwa wakilipa?', 'Akilipia mteja hukatwa kiasi gani?']){
    const r=await say(text,{language:'en'});
    assert.match(r.body,/bei ya kifurushi.*jumla/);
    assert.equal(r.memory.language,'sw');
    assert.ok(!r.handoff);
  }
  const en=await say('Does the customer pay a fee at checkout?');
  assert.match(en.body,/package price/);
  const {asksGuestCheckoutFee}=await import('../dist/customer-text.js');
  for(const q of ['Mteja anakatwa mara mbili akilipa?', 'Mteja akilipa anakatwa lakini hajapata vocha?', 'Was the guest charged twice?']){
    assert.equal(asksGuestCheckoutFee(q),false);
  }
});

test('short fee comparison replies stay scoped to the immediately preceding question',async()=>{
  const q='Hi SSDomada support, I need help with: mteja akifanya malipo huo anakatwa..?';
  const first=await say(q);
  const history=[{direction:'inbound',body:q},{direction:'outbound',body:first.body}];
  assert.match((await say('Ndio mkuu',first.memory,history)).body,/tofauti kati ya bei/);
  assert.match((await say('Hapana',first.memory,history)).body,/hakuna ada ya ziada inayoonekana/);
  const unrelated=await say('Ndio',first.memory,[history[0],{direction:'outbound',body:'Unahitaji msaada?'}]);
  assert.doesNotMatch(unrelated.body,/tofauti kati ya bei/);
});

test('controller loss is distinct from a bad password or payment failure',async()=>{
  const {controllerLossAdvice}=await import('../dist/product-photo.js');
  const raw='Authentication failed because the connection to Omada\n\nController has been lost.';
  assert.match(controllerLossAdvice(raw,false),/mawasiliano.*Online au Offline/);
  assert.equal(controllerLossAdvice('Authentication failed. Incorrect password',false),undefined);
  assert.equal(controllerLossAdvice('Omada Controller offline, now back online',true),undefined);
  const r=await say('Connection to Omada Controller has been lost.',{preferredLanguage:'en'});
  assert.match(r.body,/Online or Offline/);
  assert.equal(r.handoff,undefined);
});

test('connection screenshot retains the controller symptom and evidence', {skip:spawnSync('tesseract',['--version']).status!==0}, async()=>{
  const bytes=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="240"><rect width="1300" height="240" fill="white"/><g font-family="sans-serif" font-size="39"><text x="20" y="80">Authentication failed because the connection to Omada</text><text x="20" y="150">Controller has been lost.</text></g></svg>')).png().toBuffer();
  const r=await customerTurn(client,chat({}),'Hi SSDomada support, I need help with: Najaribu kumuunganisha mteja inaniletea majibu hayo',[],false,{base64:bytes.toString('base64'),mimetype:'image/png',mediaId:'99'});
  assert.match(r.body,/mawasiliano na Omada Controller/);
  assert.equal(r.memory.support.evidenceMediaId,'99');
  assert.equal(r.memory.support.system,'wotefy');
});

test('controller status replies use the pending diagnostic once',async()=>{
  const r=await say('Lost connection to Omada Controller',{preferredLanguage:'sw'});
  for(const [answer,expected] of [['Online',/simu nyingine/],['Inaonyesha Offline',/umeme.*waya/]]){
    const next=await say(answer,structuredClone(r.memory));
    assert.match(next.body,expected);
    assert.ok(!next.handoff);
  }
});

test('system payment steps and monthly follow-ups stay separate from installation and guest payments',async()=>{
  for(const [q,menu,platform] of [
    ['Naomba kujuwa mfumo wa WoteFy unalipiwaje',/Renew & pay/,'wotefy'],
    ['Mfumo wa LubFy unalipiwa vipi?',/Billing/,'lubfy']
  ]){
    const first=await say(q);
    assert.match(first.body,menu);
    assert.equal(first.memory.system,platform);
    const history=[{direction:'inbound',body:q},{direction:'outbound',body:first.body}];
    const next=await say('Nataka kujua inamalipo ya kila mwezi?',first.memory,history);
    assert.match(next.body,/ada ya mwezi|mipango ya kila mwezi/);
    assert.match(next.body,platform==='wotefy'?/WoteFy/:/LubFy/);
    assert.doesNotMatch(next.body,/uplink|installation|fafanua/);
    const guest=await say('Mteja akilipa vocha kila mwezi kuna ada?',first.memory,history);
    assert.doesNotMatch(guest.body,/ada ya mwezi ya|mipango ya kila mwezi/);
  }
});

test('poor service, handshake and a language switch retain the LubFy troubleshooting step',async()=>{
  const start=await say('Hi Maadam, I need help with LubFy.');
  const first=await say('Less power internet to my clients',start.memory);
  assert.match(first.body,/signal weak.*load slowly/);
  assert.ok(!first.handoff);
  const ack=await say('🤝',first.memory);
  assert.match(ack.body,/Okay/);
  const clarify=await say('Can we use mother language please 🤣',ack.memory);
  assert.match(clarify.body,/Kiswahili au English/);
  assert.equal(clarify.memory.preferredLanguage,undefined);
  const sw=await say('Kiswahili 🤣',clarify.memory);
  assert.equal(sw.memory.support.system,'lubfy');
  assert.match(sw.body,/mawimbi.*taratibu/);
  assert.equal(sw.memory.preferredLanguage,'sw');
  const speed=await say('Kasi',sw.memory);
  assert.match(speed.body,/wateja wote/);
  assert.match((await say('Wateja wote',speed.memory)).body,/waya/);
  assert.match((await say('Baadhi tu',speed.memory)).body,/Mbps/);
  assert.match((await say('Mawimbi',sw.memory)).body,/mbali tu/);
});

test('an unnamed language is clarified without escalating an existing support handoff',async()=>{
  const memory={language:'en',handoffPending:true,lastSupport:{system:'lubfy',problem:'Slow service'}};
  for(const q of ['Can we use mother language please 🤣','Could we speak in our mother tongue?']){
    const r=await say(q,memory);
    assert.match(r.body,/Kiswahili/);
    assert.deepEqual(r.memory.lastSupport,memory.lastSupport);
    assert.ok(!r.handoff);
  }
  assert.equal((await say('Can we use Swahili please 🤣',memory)).memory.preferredLanguage,'sw');
});

test('a balance drop without a withdrawal is investigated without asserting fraud',async()=>{
  const q='Leo kwenyeakaunt yangu kulitokea upunguaji wapesa';
  const first=await say(q);
  assert.match(first.body,/WoteFy au LubFy/);
  const second=await say('Leo sijatoa pesa ila pesa ilipunguzwa kwenye akaunt sasa sierew ilikuwa vp',first.memory);
  assert.notEqual(first.body,second.body);
  assert.doesNotMatch(second.body,/hakuidhinisha|fafanua|mhudumu/);
  const next=await say('LubFy',second.memory);
  assert.match(next.body,/Transactions/);
  const en=await say('My account balance dropped today',{systemInUse:'wotefy',language:'en'});
  assert.match(en.body,/Withdrawals/);
});

test('a labeled withdrawal without currency keeps the delay question and frustration on one case', async()=>{
  const intro=await say('Hi SSDomada support, I need help with:');
  const first=await say('I have withdrawn money but it is Pending, why?',intro.memory);
  const review=await say('Amount withdrawn- 100,000 \nDate 29/12/2026\nBut it is pending',first.memory);
  assert.equal(review.supportAlert,'payment_review');
  assert.equal(review.memory.lastSupport.paymentKind,'withdrawal');
  assert.equal(review.memory.lastSupport.checkResult,'Tarehe 29/12/2026 · Kiasi 100,000 · Hali Pending');
  const why=await say('Why is it pending?',{...review.memory,handoffPending:true});
  assert.match(why.body,/cause of the delay/);
  const reply=await say('Are you serious?',why.memory);
  assert.match(reply.body,/already has your withdrawal details/);
  assert.ok(!reply.handoff);
});

test('withdrawal field parsing rejects ambiguous rows and respects the pending workflow',async()=>{
  const {paymentDetailsForReview:parse}=await import('../dist/payment-help.js');
  const type='pending_withdrawal_details';
  assert.match(parse('Tarehe 12/12/2026\nKiasi nilichotoa: 40000\nBado pending',type),/40000.*Pending/);
  for(const q of ['Date 31/02/2026\nAmount withdrawn- 100,000','Date 12/12/2026\nAmount 500\nAmount 600','Amount 1234\nDate 12/12/2026\nPIN 0000','Amount 10,00\nDate 12/12/2026']) assert.equal(parse(q,type),undefined);
  assert.equal(parse('Date 12/12/2026\nAmount 500','pending_payment_details'),undefined);
});

test('guest access restoration follows accidental blocking across platform selection and voucher rejection',async()=>{
  const first=await say('Kuna device 2 nimezi block asa nataka ni zi unblock je nifanyeje ili niweze kufanya kazi?');
  assert.match(first.body,/WoteFy au LubFy/);
  for(const platform of ['WoteFy','LubFy']){
    const next=await say(platform,first.memory);
    assert.match(next.body,/Clients → Blocked/);
    assert.ok(next.body.includes(platform));
    for(const text of ['Yaani Kuna wateja nili wa Brock Kwa bahati mbaya hawawezi kupata huduma hivyo nilitaka niwa unblock','Wateja nikiwawekea vocher inakataa kisa niliwa Brock mwanzo mw bahati mbaya.']){
      const result=await say(text,next.memory);
      assert.match(result.body,/Unblock/);
      if(text.includes('vocher')) assert.match(result.body,/Vocha/);
    }
  }
});

test('No service on a system page narrows the issue without asserting an outage',async()=>{
  const history=[];
  for (const [body,expected] of [
    ['Ninamtambo wenu huku wavocha inaandika no service shida nini',/alama ya mtandao/],
    ['Kwenye ukurasa wamfumo',/wa wateja au dashibodi/],
    ['wa wateja',/kabla ya kuingiza vocha/],
    ['Nikitaka kuongea nanyinyi moja kwamoja mawasiliano',/mhudumu kwa simu/],
    ['Naomba kuongea nasokuchat yani nipige niongee nawatoa huduma',/mhudumu kwa simu/],
  ]){
    const result=await say(body,{preferredLanguage:'sw'},history);
    assert.match(result.body,expected);
    history.push({direction:'inbound',body},{direction:'outbound',body:result.body});
  }
});

test('repeat page clarification changes diagnostic approach',async()=>{
  const history=[];
  const answers=new Set();
  for(const body of ['ukiingia kwenye mfumo inaandika no service','Kwenye ukurasa wamumo','Kwenye ukurasa wamfumo ndo inaandika no service']){
    const r=await say(body,{preferredLanguage:'sw'},history);
    answers.add(r.body);
    history.push({direction:'inbound',body},{direction:'outbound',body:r.body});
  }
  assert.equal(answers.size,3);
  assert.match(history.at(-1).body,/picha/);
});

test('rejected check-in summary looks back to the reseller issue, not the complaint',async()=>{
  const history=[
    {direction:'inbound',body:'Wateja nikiwawekea vocher inakataa kisa niliwa Brock mwanzo mw bahati mbaya.'},
    {direction:'outbound',body:'Habari, ulipata msaada kwa swali lako?'},
    {direction:'inbound',body:'Bado cjapata msaaada'},
    {direction:'outbound',body:'Ni nini hasa kinachotokea?'},
  ];
  for(const text of ['Mbona nimeshaeleza tokea mwanzo?','Hayo cyo maelezo yangu']){
    const r=await say(text,{system:'wotefy'},history);
    assert.match(r.body,/Clients → Blocked/);
    assert.equal(r.handoff,undefined);
  }
});

test('delayed funds without a transaction type asks which side first',async()=>{
  for(const text of ['Mbon ela inachelewa kutoka','Pesa zimechelewa sana kufika']){
    const r=await say(text,{language:'en'});
    assert.match(r.body,/unatoa pesa.*malipo/);
    const next=await say('Natoa pesa',r.memory);
    assert.equal(next.memory.dashboardQuestion,'pending_withdrawal_details');
  }
});

test('traffic warning risks stay tied to the screenshot across a missed clarification',async()=>{
  const history=[{direction:'outbound',body:'Arifa ya *Heavy data use* kwenye WoteFy. Fungua *Live clients*.'}];
  const first='Je kunamadhara bila kumzuia?';
  assert.match((await say(first,{},history)).body,/kupunguza kasi/);
  history.push({direction:'inbound',body:first},{direction:'outbound',body:'Unaweza kufafanua?'});
  const next=await say('Kulingana na hiyo picha kuna madhara yoyote?',{},history);
  assert.match(next.body,/Live clients/);
  assert.doesNotMatch(next.body,/POS/);
});

test('a power cut pauses the network scope check until the reseller can try again',async()=>{
  const issue='Microtik yangu leo haishiki internet kabsa toka asubuhi nikifungua simu inaandika connection failure';
  const first=await say(issue);
  assert.match(first.body,/simu moja/);
  const paused=await say('Umeme umekatika, ngoja tusubiri ukirudi ntaingia nione',first.memory,[{direction:'inbound',body:issue},{direction:'outbound',body:first.body}]);
  assert.match(paused.body,/umeme urudi/);
  assert.equal(paused.memory.support.internetAccessCheck,true);
  assert.match((await say('wote',paused.memory)).body,/WAN/);
});

test('online guests are not payment events and repeating the count advances the check',async()=>{
  const text='Leo nimefunga Mfumo wangu,na ninaona mtu mmoja kalipia kifurushi cha sh 500 lakini nikiangalia watu walioko online wako 9 hapo imekaaje?';
  const first=await say(text,{system:'lubfy'});
  assert.match(first.body,/online.*Clients.*Trial/);
  assert.equal(first.handoff,undefined);
  const follow=await say('Watu wako online kwenye mfumo lakini hakuna hela waliyolipia',first.memory,[{direction:'inbound',body:text},{direction:'outbound',body:first.body}]);
  assert.match(follow.body,/tovuti/);
  const {onlinePaymentMismatch}=await import('../dist/dashboard-help.js');
  assert.equal(onlinePaymentMismatch('Customer paid but cannot get online'),false);
  assert.equal(onlinePaymentMismatch('Wateja wamelipa lakini hawapati internet'),false);
});

test('reported payment minimum is answered even while an older case awaits platform selection',async()=>{
  const memory={support:{problem:'simu moja haifungui portal',waitingFor:'system'}};
  const answer=await say('Boss  mbona yass wanasema kiwango cha chini ni 1000',memory);
  assert.match(answer.body,/TZS 1,000.*njia nyingine/);
  assert.doesNotMatch(answer.body,/WoteFy au LubFy/);
  assert.deepEqual(answer.memory.support,memory.support);
  const {reportedCheckoutLimit}=await import('../dist/dashboard-help.js');
  for(const text of ['Yas wanasema kiwango cha chini ni 1000 nikitoa','Yas wanasema kiwango cha chini ni 10000000','Yas minimum ni ngapi?'])
    assert.equal(reportedCheckoutLimit(text,sw=>sw),undefined);
});

test('balance reports retain the reseller platform across informal amount and time phrasing',async()=>{
  const start=await say('Kuna salio limepungua kwenye akaunti yangu limeenda wapi kama 4000 hivi');
  const selected=await say('Lubfy',start.memory);
  const detail=await say('Nilikuwa na 5600 asubuhi ya leo lakini naona imebaki 1600 wakati sijatoa.',selected.memory);
  assert.match(detail.body,/5,600.*1,600.*4,000/);
  assert.equal(detail.memory.lastSupport.system,'lubfy');
  assert.equal(detail.supportAlert,'payment_review');
  const repeat=await say('Awali 5600 sasa 1600',detail.memory);
  assert.equal(repeat.handoff,undefined);
  for(const text of ['Mbona sielew jana akaut yangu iliku na 10000 leo ipo 6000','Jana walet yangu ilikuwana sh 10000 leo ipo 6000 nyingine imeendq wap']){
    const reply=await say(text);
    assert.match(reply.body,/10,000.*6,000.*4,000/);
    assert.match(reply.body,/WoteFy au LubFy/);
    assert.equal(reply.handoff,undefined);
  }
  const {reportedBalanceComparison}=await import('../dist/payment-help.js');
  for(const text of ['Jana nilikuwa na 5000 leo 1000','Jana salio 5000 leo 1000 na 2500','Nilikuwa na vifaa 10 sasa 2','Jana salio 1 GB leo 300 MB']){
    assert.equal(reportedBalanceComparison(text),undefined);
  }
});

test('reseller training carries the chosen topic and platform across short follow-ups',async()=>{
  let memory={system:'wotefy',preferredLanguage:'sw'};
  const history=[];
  for(const [body,expected] of [
    ['Naitaji kupata mafunzo hata kidogo kuhusu huu mfumo iLi nisiwe na hofu',/WoteFy.*vocha.*Wallet/],
    ['Sawa nikipata hata tutoriaL itapendeza',/Vouchers.*Wallet/],
    ['KipengeLe cha waLLet na kadhaLika',/Withdrawals.*\n.*\n.*Available/],
  ]){
    const r=await say(body,memory,history);
    assert.match(r.body,expected);
    assert.equal(r.handoff,undefined);
    history.push({direction:'inbound',body},{direction:'outbound',body:r.body});
    memory=r.memory;
  }
  const first=await say('Naomba mafunzo ya wallet');
  assert.match(first.body,/WoteFy au LubFy/);
  const next=await say('LubFy',first.memory,[{direction:'inbound',body:'Naomba mafunzo ya wallet'},{direction:'outbound',body:first.body}]);
  assert.match(next.body,/LubFy.*Pending/);
  assert.doesNotMatch(next.body,/Lifetime earnings/);
  const {dashboardLesson}=await import('../dist/dashboard-help.js');
  for(const text of ['Wallet imepungua','Nahitaji mafunzo ya router','Naomba invoice','Jana salio 5000 leo 2000','Naomba admin anipe mafunzo ya mfumo'])
    assert.equal(dashboardLesson(text,history,'wotefy',sw=>sw),undefined);
  assert.equal(dashboardLesson('wallet',[{direction:'inbound',body:'mafunzo ya mfumo',occurred_at:new Date(0)}],'lubfy',sw=>sw),undefined);
});

test('an informal silence complaint follows actual support state without creating a second case',async()=>{
  const memory={handoffPending:true,lastSupport:{system:'lubfy',problem:'Tofauti ya salio'}};
  for(const text of ['Mbona kmya','Mbn mko kimya mkuu?', 'Kwa nini mmekaa kimya sana?']){
    const r=await say(text,memory);
    assert.match(r.body,/foleni ya timu/);
    assert.deepEqual(r.memory.lastSupport,memory.lastSupport);
    assert.equal(r.handoff,undefined);
  }
  const progress=await say('Mbona kimya?',{...memory,supportUpdate:{status:'progress'}});
  assert.match(progress.body,/inaendelea kushughulikia/);
  assert.doesNotMatch((await say('Mbona kmya')).body,/foleni ya timu/);
});

test('deferring a purchase retains the price context without confirming or escalating',async()=>{
  const memory={product:{name:'TP LINK EAP 650'},lastQuote:'EAP 650 — TZS 450,000'};
  for(const text of ['Nitakwambia','Sawa, nitakujulisha kesho','Ntakujibu baadaye mkuu','I’ll let you know later']){
    const r=await say(text,memory);
    assert.match(r.body,/ukiwa tayari|when you’re ready/);
    assert.deepEqual(r.memory.product,memory.product);
    assert.equal(r.memory.lastQuote,memory.lastQuote);
    assert.equal(r.handoff,undefined);
    assert.equal(r.stage,undefined);
  }
  const {conversationalReaction}=await import('../dist/customer-text.js');
  for(const text of ['Nitakwambia lakini bei gani?', 'Nitakujulisha nikilipa, nipe invoice','Mbona kimya kuhusu oda?'])
    assert.notEqual(conversationalReaction(text),'deferred');
});

test('pasting the most recent support receipt checks the existing case rather than nesting reports',async()=>{
  const {supportReceipt,repeatsSupportReceipt}=await import('../dist/support.js');
  const memory={handoffPending:true,lastSupport:{system:'wotefy',problem:'Mteja amelipia lakini portal inaomba malipo tena',checkResult:'Sign in required'}};
  const body=supportReceipt(memory.lastSupport,sw=>sw);
  const history=[{direction:'outbound',actor:'bot',body},{direction:'inbound',body:'Boss'},{direction:'outbound',body:'Karibu'}];
  const r=await say(body,memory,history);
  assert.match(r.body,/foleni ya timu/);
  assert.deepEqual(r.memory.lastSupport,memory.lastSupport);
  assert.equal(r.handoff,undefined);
  assert.equal(repeatsSupportReceipt(body+'\nKuna tatizo jipya',history),false);
  assert.equal(repeatsSupportReceipt(body,[]),false);
  assert.equal(repeatsSupportReceipt(body,[...history,{direction:'outbound',body:body+' B'}]),false);
});

test('a paid guest with time still running and sign-in prompts is not assumed charged twice',async()=>{
  const text='Mteja amelipia then inamuhtaji Tena alipia lakininpiah inamuonesha yupo online na masaa yanaenda';
  const first=await say(text,{system:'wotefy',language:'sw'});
  assert.match(first.body,/kifurushi cha awali.*Active/);
  const prompt=await say('Sign in required akat amelipia',first.memory);
  assert.match(prompt.body,/ruhusa.*Asilipe tena/);
  assert.equal(prompt.handoff,undefined);
  const repeat=await say('Authorization required',prompt.memory);
  assert.equal(repeat.handoff,true);
  assert.equal(repeat.memory.lastSupport.system,'wotefy');
  assert.match(repeat.memory.lastSupport.checkResult,/haijathibitishwa/);
  assert.equal(repeat.memory.lastSupport.problem,text);
  assert.doesNotMatch((await say('Authorization required',{system:'wotefy'})).body,/Asilipe tena/);
});

test('split kilometre units lead to network design and layout follow-up',async()=>{
  for(const text of ['Habari naitaji mambo wa kl meters 2 pamoja na MikroTik','Mtambo wakilo meters 2 na MikroTik']){
    const r=await say(text,{});
    assert.match(r.body,/kilomita 2.*maeneo mawili.*eneo lote/);
    assert.match((await say('Maeneo mawili',r.memory)).body,/point-to-point/);
  }
});

test('a continuing wallet loss is a new issue after an earlier guest checkout investigation',async()=>{
  for(const [system,text] of [['lubfy','Kwa wallet yangu Hela inapungua na sijatoa unaweza nielekeza kwa nini'],['wotefy','Salio langu linapungua kila siku bila kutoa pesa']]){
    const old={system,waitingFor:'check',problem:'Malipo ya wateja yanakatwa lakini hawapati huduma'};
    const intro=await say('Hi Boke, I need help with '+system+'.',{support:old,systemInUse:system});
    const reply=await say(text,intro.memory);
    assert.match(reply.body,system==='lubfy'?/Transactions/:/Withdrawals/);
    assert.doesNotMatch(reply.body,/Malipo ya wateja|Matokeo ya ukaguzi/);
    assert.equal(reply.memory.paymentHelp?.kind,'balance');
    assert.notEqual(reply.memory.support?.problem,old.problem);
  }
});

test('a failed device and a request to move the existing system do not become catalogue shopping',async()=>{
  const first=await say('Habari nimegundua kimepata hitirafu je ? Naweza kubadilishiwa kwenye kifaa kingine',{systemInUse:'wotefy'});
  assert.match(first.body,/kuhamisha.*dhamana/);
  const history=[{direction:'outbound',body:first.body}];
  const warranty=await say('Dhamana',structuredClone(first.memory),history);
  assert.match(warranty.memory.lastSupport.problem,/dhamana/);
  const short=await say('Ni kuhamisha tu',structuredClone(first.memory),history);
  assert.match(short.memory.lastSupport.problem,/Kuhamisha mfumo/);
  const q='Kifaa kingine ninacho swali ni kama inawezekanakuamishiwa mfumo wangu ulele';
  const next=await say(q,first.memory);
  assert.match(next.body,/WoteFy.*modeli/);
  assert.equal(next.memory.lastSupport.problem,q);
  assert.equal(next.handoff,true);
  const move=await say('Can I transfer my site to a new router?');
  assert.match(move.body,/WoteFy.*LubFy/);
  const confirm=await say('LubFy',move.memory);
  assert.equal(confirm.memory.lastSupport.system,'lubfy');
  assert.match(confirm.memory.lastSupport.problem,/transfer my site/);
  assert.equal(confirm.handoff,true);
  const shop=await say('Nataka kununua kifaa kingine cha WiFi');
  assert.doesNotMatch(shop.body,/kuhamisha|dhamana/);
});

test('unverified access points retain the compatibility question across model and platform corrections',async()=>{
  const a=await say('Habari, Naomba kuuliza huu mfumo wenu unaweza kusapot access point ya tenda (OAP 1200)');
  assert.match(a.body,/OAP1200.*WoteFy.*LubFy/);
  const b=await say('Huu mfumo wa Lubfy, unaweza kufanya kazi kwenye access point ya tenda AOP1200?',a.memory);
  assert.match(b.body,/OAP1200.*AOP1200.*LubFy.*lebo/);
  const ambiguous=await say('Firmware 1.2.3',structuredClone(b.memory));
  assert.equal(ambiguous.handoff,undefined);
  assert.match(ambiguous.body,/OAP1200.*AOP1200/);
  const c=await say('OAP 1200',b.memory);
  assert.match(c.body,/OAP1200.*LubFy.*Firmware/);
  const d=await say('Firmware 1.2.3',c.memory);
  assert.equal(d.handoff,true);
  assert.match(d.memory.lastSupport.problem,/OAP1200.*1\.2\.3/);
  const en=await say('Will my access point ZX-740 work with WoteFy?');
  assert.match(en.body,/WoteFy.*ZX740/i);
  for(const r of [a,b,c,d,en]) assert.doesNotMatch(r.body,/TZS|stock|CAT 6/);
});

test('missing Sales tab and daily voucher revenue override checkout troubleshooting',async()=>{
  const a=await say('Vip mbona sioon sales kwenye account yang ya wotefy');
  assert.match(a.body,/Sales.*Revenue/);
  const b=await say('Sion kipengere cha sales',a.memory);
  assert.notEqual(b.body,a.body);
  const c=await say('Wanaona mimi sasa nataka kuona mapato ya siku kwenye vocha',{...b.memory,dashboardQuestion:'sales_step'});
  assert.match(c.body,/Today.*Voucher.*Revenue.*tarehe/s);
  assert.doesNotMatch(c.body,/portal/);
  const d=await say('Nataka kuona mapato ya vocha kwa siku',c.memory);
  assert.notEqual(d.body,c.body);
  const escalation=await say('Nataka kuona mapato ya vocha kwa siku',d.memory);
  assert.equal(escalation.handoff,true);
  assert.match(escalation.memory.lastSupport.problem,/mapato ya vocha/);
  assert.equal(escalation.memory.lastSupport.system,'wotefy');
  const e=await say('Nataka kuona mapato ya vocha kwa siku');
  assert.match(e.body,/WoteFy au LubFy/);
  const f=await say('LubFy',e.memory);
  assert.match(f.body,/Leo.*Vocha.*binding/);
});

test('withdrawal before or after the amount noun keeps recipient follow-ups away from hardware search',async()=>{
  const intro='Hi SSDomada support, I need help with:';
  const a=await say(intro);
  const first='Kina hera nimetoa naona bado ipo pending';
  const b=await say(first,a.memory,[{direction:'inbound',body:intro},{direction:'outbound',body:a.body}]);
  assert.equal(b.memory.withdrawalReportedStatus,'Pending',b.body);
  assert.equal(b.memory.dashboardQuestion,'pending_withdrawal_details');
  const c=await say('Picha nilio tolea hera naona hera haifiki kwa muhusika',b.memory,
    [{direction:'inbound',body:first},{direction:'outbound',body:b.body}]);
  assert.equal(c.memory.dashboardQuestion,'pending_withdrawal_details',c.body);
  assert.equal(c.memory.withdrawalReportedStatus,'Pending');
  assert.doesNotMatch(c.body,/katalogi|POS|kifaa|stock|Completed/i);
  assert.match(c.body,/Pending.*tarehe na kiasi/);
  assert.notEqual(c.body,b.body);
  const {pendingWithdrawalTurn}=await import('../dist/payment-help.js');
  assert.equal(pendingWithdrawalTurn('Pesa nilizotoa hazijafika kwa mpokeaji'),'report');
  assert.equal(pendingWithdrawalTurn('Fedha zangu nimetoa bado pending'),'report');
  assert.equal(pendingWithdrawalTurn('SMS haifiki kwa mpokeaji','pending_withdrawal_details'),undefined);
  assert.equal(pendingWithdrawalTurn('Hela haifiki kwa muhusika'),undefined);
});

test('seller balance deductions remain distinct from guest voucher checkout across name replies', async()=>{
  const q='Some voucher sellers using the Lubfy system have reported that money has been deducted from their accounts. What is the problem?';
  const r=await say(q);
  assert.match(r.body,/LubFy.*Transactions/);
  assert.doesNotMatch(r.body,/Snippe|voucher was not issued/);
  for(const [memory,history] of [[r.memory,[]],[{language:'en'},[{direction:'inbound',body:q},{direction:'outbound',body:'Can you tell me which seller account this is about?'}]]]){
    const next=await say('EXAMPLE',memory,history);
    assert.equal(next.supportAlert,'payment_review');
    assert.equal(next.memory.lastSupport.system,'lubfy');
    assert.match(next.memory.lastSupport.checkResult,/EXAMPLE/);
    assert.doesNotMatch(next.body,/EXAMPLE/);
  }
  const sw=await say('Wauzaji wa WoteFy wamekatwa pesa kwenye akaunti zao');
  assert.match(sw.body,/Withdrawals/);
  const {sellerReference,sellerBalanceReport}=await import('../dist/payment-help.js');
  for(const t of ['OTP 123456','Asante','WoteFy','Nataka msaada','Hello']) assert.equal(sellerReference(t),undefined);
  assert.equal(sellerBalanceReport('Guest account debited at checkout by a seller'),false);
});

test('portal IP requests point to guest links rather than controller addresses',async()=>{
  const a=await say('Msaada kuna simu inaconnect halafu haileti vifurushi naomba kama kuna IP unitumie');
  assert.match(a.body,/WoteFy au LubFy/);
  const b=await say('IP ya wotefy portal',a.memory);
  assert.match(b.body,/Guest WiFi link/);
  assert.doesNotMatch(b.body,/Inform URL/);
  const c=await say('IP ya LubFy portal');
  assert.match(c.body,/Open live portal/);
});
test('language capability after an English support link is not a ticket',async()=>{
  const intro=await say('Hi SSDomada support, I need help with:');
  const r=await say('Do you know swahili',intro.memory);
  assert.equal(r.memory.preferredLanguage,'sw');
  assert.equal(r.handoff,undefined);
  assert.match((await say('Nataka nilipe plan yangu inaisha tar 3',{systemInUse:'lubfy'})).body,/Billing/);
});

test('payout completion, delays, wrong recipient and response time retain their distinct meanings',async()=>{
  const state={systemInUse:'lubfy'};
  const r=await say('The withdraw money it says complete but I did not receive the money',{...state});
  assert.equal(r.memory.withdrawalReportedStatus,'CompletedNotReceived');
  const inquiry=await say('The transaction it says complete but I did not receive the money',{...state});
  assert.match(inquiry.body,/withdrawal.*customer payment/i);
  for(const text of ['Mbona nikitoa ela zina chukuwa muda kufika','Nikitoa hela inachukuwa muda muamala kufika kwenye laini yangu']){
    assert.equal((await say(text,{...state})).memory.dashboardQuestion,'pending_withdrawal_details');
  }
  const wrong=await say('Habari nimewithdrow money kwa namba isiyo sahihi naomba msiitume huko kwingine',{...state});
  assert.equal(wrong.memory.withdrawalDestinationConcern,true);
  assert.match(wrong.body,/Siwezi kusimamisha/);
  const timing=await say('How long does it take for u to to sort out a pending withdrawal transaction??!',{...state});
  assert.match(timing.body,/Pending.*date and amount/i);
  const eta=await say('When will I get the answers?',{handoffPending:true,lastSupport:{system:'lubfy',problem:'withdrawal'}});
  assert.match(eta.body,/confirmed response time/);
});
