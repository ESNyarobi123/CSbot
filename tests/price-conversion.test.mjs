import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ??= 'postgres://localhost/test';
delete process.env.DEEPSEEK_API_KEY;
const {customerTurn}=await import('../dist/assistant.js');
const {convertedPrices}=await import('../dist/price-conversion.js');
const list={direction:'outbound',body:'These are the models we stock, each with its price\n1. COMFAST CF-WA 933 — TZS 600,000\n2. TP LINK EAP 110 — TZS 200,000 · hadi mita 100'};
const question='Can you convert the prices to Kenya shillings';
const retry='Give me prices in Kenya shillings';
const say=async(q,history)=>customerTurn({query:async()=>({rows:[]})},{id:'playground',account_id:'a',customer_jid:'a',stage:'inquiry',memory:{language:'en'}},q,history);

test('currency conversion uses only the relevant outbound list, never a stale, reversed or missing rate',async t=>{
  const date=new Date().toISOString().slice(0,10);
  const valid={date,base:'KES',quote:'TZS',rate:20};
  let payload;
  const fetcher=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://api.frankfurter.dev/v2/rate/KES/TZS');
    if (!payload) throw Error('offline');
    return Response.json(payload);
  });
  for(const history of [[{...list,direction:'inbound'}],[list,{direction:'outbound',body:'How can I help?'}],[{...list,body:'Invoice\n'+list.body}]]){
    assert.equal(await convertedPrices(question,history,'en'),undefined);
  }
  assert.equal(await convertedPrices('Pay invoice in KES',[list],'en'),undefined);
  assert.equal(fetcher.mock.callCount(),0);
  for(payload of [undefined,{...valid,date:'2000-01-01'},{...valid,base:'TZS',quote:'KES'},{...valid,rate:0}]){
    assert.match((await say(question,[list])).body,/couldn’t verify/);
  }
  payload=valid;
  for(const result of [await say(question,[list]),await say(retry,[list,{direction:'inbound',body:question},{direction:'outbound',body:'Which part would you like me to explain?'}])]){
    assert.match(result.body,/COMFAST CF-WA 933 — KES 30,000/);
    assert.match(result.body,/TP LINK EAP 110 — KES 10,000/);
    assert.match(result.body,/original TZS prices/);
    assert.ok(!result.handoff);
  }
  assert.match(await convertedPrices('Bei kwa shilingi za Kenya',[list],'sw'),/Makadirio/);
  assert.equal(fetcher.mock.callCount(),5);
});
