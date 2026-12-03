const assert = require('node:assert/strict');
const test = require('node:test');
const M = require('../src/model.js');
const MailSource = require('../src/mail.js');
test('month bounds cover leap day; month navigation avoids day overflow', () => {
  const r=M.range(new Date(2024,1,29),'month',true);
  assert.equal(M.key(r.start),'2024-01-29');
  assert.equal(M.key(r.end),'2024-03-11');
  assert.equal(M.key(M.shift(new Date(2024,0,31),'month',1)),'2024-02-01');
});
test('week start and local date arithmetic survive DST boundaries', () => {
  const r=M.range(new Date(2026,2,8),'week',false);
  assert.equal(M.key(r.start),'2026-03-08');assert.equal(M.key(r.end),'2026-03-15');
  assert.equal(M.key(M.startOfWeek(new Date(2026,10,1),true)),'2026-10-26');
});
test('latest valid delivery header overrides sender date and honors timezone', () => {
  const stamp=M.receivedDate({received:['bad header','from x; Tue, 03 Nov 2026 23:30:00 -0300','from y; Mon, 02 Nov 2026 12:00:00 +0000']},new Date(2020,0,1));
  assert.equal(stamp.date.toISOString(),'2026-11-04T02:30:00.000Z');assert.equal(stamp.fallback,false);
  assert.equal(M.receivedDate({},'2026-01-01').fallback,true);
});
test('pagination, per-message failure, caching and old Thunderbird header API', async () => {
  let reads=0,continued=0;
  const api={messages:{list:async()=>({id:'next',messages:[{id:1,date:new Date(2026,0,1)}]}),continueList:async()=>{continued++;return {id:null,messages:[{id:2,date:new Date(2026,0,2)}]};},getFull:async(id)=>{reads++;if(id===2)throw Error('offline');return {headers:{received:['from x; Tue, 03 Nov 2026 12:00:00 +0000']}};}}};
  const source=new MailSource(api), folder=[{id:'inbox',label:'Inbox'}];
  const rows=await source.load(folder,()=>{},()=>false);
  assert.equal(rows.length,2);assert.equal(continued,1);assert.equal(rows.find(m=>m.id===2).headerFailed,true);
  await source.load(folder,()=>{},()=>false);assert.equal(reads,3);
});
test('cancelled pagination is aborted', async()=>{
  let cancelled=false,aborted=false;
  const source=new MailSource({messages:{list:async()=>({id:'pending',messages:[{id:1,date:new Date()}]}),getHeaders:async()=>({}),abortList:async id=>{assert.equal(id,'pending');aborted=true;}}});
  assert.deepEqual(await source.load([{id:'x'}],()=>{cancelled=true;},()=>cancelled),[]);assert.equal(aborted,true);
});
