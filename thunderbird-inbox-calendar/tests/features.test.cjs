const test=require('node:test'), assert=require('node:assert/strict');
require('../src/model.js');
const MailSource=require('../src/mail.js');
const Actions=require('../src/actions.js');
test('opening retries by stable header identity when a transient ID fails',async()=>{
  const calls=[];await Actions.perform({messageDisplay:{open:async options=>{calls.push(options);if(options.messageId)throw Error('stale');}}},'open',{id:1,headerMessageId:'stable@example'},[]);
  assert.equal(calls[1].headerMessageId,'stable@example');assert.equal(calls[1].active,true);
});
test('bulk explicit read state does not toggle read mail and reports per-message failures',async()=>{
  const updates=[],success=[];const failures=await Actions.bulk({messages:{update:async(id,change)=>{if(id===2)throw Error('offline');updates.push([id,change]);}}},'read',[{id:1,read:true},{id:2,read:false},{id:3,read:false}],[],(m,c)=>success.push(m.id));
  assert.deepEqual(success,[1,3]);assert.deepEqual(updates,[[1,{read:true}],[3,{read:true}]]);assert.equal(failures[0].id,2);
});
test('progress publishes rows before the scan completes, with account color',async()=>{
  let release;const gate=new Promise(r=>release=r),progress=[];
  const source=new MailSource({messages:{list:async()=>({id:null,messages:[{id:1,date:new Date()},{id:2,date:new Date()}]}),getHeaders:async id=>{if(id===2)await gate;return {};}}});
  let completed=false;
  const pending=source.load([{id:'i',accountId:'account1',accountColor:'#ff0000'}],(n,row)=>{if(row)progress.push(row);},()=>false).then(rows=>{completed=true;return rows;});
  await new Promise(setImmediate);assert.equal(completed,false);assert.equal(progress.length,1);assert.equal(progress[0].accountColor,'#ff0000');
  release();assert.equal((await pending).length,2);
});
test('pause prevents more header reads and cancellation publishes no late rows',async()=>{
  let release;const gate=new Promise(r=>release=r);let reads=0,cancel=false;
  const source=new MailSource({messages:{list:async()=>({id:null,messages:[{id:1,date:new Date()},{id:2,date:new Date()}]}),getHeaders:async()=>{reads++;return {};}}});
  const pending=source.load([{id:'i'}],(n,row)=>{if(row)assert.fail('cancelled scan must not publish');},()=>cancel,()=>gate);
  await new Promise(setImmediate);assert.equal(reads,0);cancel=true;release();assert.deepEqual(await pending,[]);assert.equal(reads,0);
});
test('scans newest stored arrival first across accounts and pagination',async()=>{
  const reads=[];
  const source=new MailSource({messageScanOrder:{getDates:async ids=>ids.map(id=>({messageId:id,date:id*1000}))},messages:{list:async folder=>folder==='a'?{id:'more',messages:[{id:1,date:new Date(9000)}]}:{id:null,messages:[{id:3,date:new Date(1000)}]},continueList:async()=>({id:null,messages:[{id:2,date:new Date(2000)}]}),getHeaders:async id=>{reads.push(id);return {};}}});
  await source.load([{id:'a'},{id:'b'}],()=>{},()=>false);
  assert.deepEqual(reads,[3,2,1]);
});
test('scan order falls back to descending sender dates when stored arrival dates are unavailable',async()=>{
  const reads=[];const source=new MailSource({messages:{list:async()=>({id:null,messages:[{id:1,date:new Date(1000)},{id:2,date:new Date(3000)},{id:3,date:new Date(2000)}]}),getHeaders:async id=>{reads.push(id);return {};}}});
  await source.load([{id:'a'}],()=>{},()=>false);assert.deepEqual(reads,[2,3,1]);assert.match(source.scanWarning,/unavailable/);
});
test('native scan bridge reads the stored received date and falls back to the sender date',async()=>{
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
  const context={ExtensionCommon:{ExtensionAPI:class{}}};vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/experiments/scan-order/api.js'),'utf8'),context);
  const bridge=new context.messageScanOrder();
  const api=bridge.getAPI({extension:{messageManager:{get:id=>id===3?null:{getUint32Property:name=>{assert.equal(name,'dateReceived');return id===1?20:0;},dateInSeconds:10}}}});
  assert.equal(JSON.stringify(await api.messageScanOrder.getDates([1,2,3])),'[{"messageId":1,"date":20000},{"messageId":2,"date":10000},{"messageId":3,"date":0}]');
});
test('account colors follow root folders and invalid values use the default',async()=>{
  const source=new MailSource({accountColors:{getAll:async()=>[{accountId:'a',color:'#f00bad'},{accountId:'b',color:'url(evil)'}]},accounts:{list:async()=>[{id:'a',name:'A',rootFolder:{subFolders:[{id:'i',subFolders:[{id:'child'}]}]}},{id:'b',name:'B',folders:[{id:'j'}]}]}});
  const rows=await source.folders();assert.equal(rows.length,3);assert.equal(rows[1].accountColor,'#f00bad');assert.equal(rows[2].accountColor,'#1373d9');
});
test('mail actions pass message IDs and never permanently delete mail or send',async()=>{
  const calls=[];const api={messages:{update:async(...args)=>calls.push(['update',...args]),archive:async(...args)=>calls.push(['archive',...args]),move:async(...args)=>calls.push(['move',...args])},compose:{beginReply:async(...args)=>calls.push(['reply',...args]),beginForward:async(...args)=>calls.push(['forward',...args])},messageDisplay:{open:async options=>calls.push(['open',options])}};
  const m={id:7,read:false,flagged:true,accountId:'a',folderId:'inbox'},folders=[{id:'wrong',accountId:'b',specialUse:['trash']},{id:'trash',accountId:'a',specialUse:['trash']}];
  assert.deepEqual(await Actions.perform(api,'read',m,folders),{read:true});
  assert.deepEqual(await Actions.perform(api,'star',m,folders),{flagged:false});
  for(const action of ['open','window','reply','replyAll','forward','archive','trash'])await Actions.perform(api,action,m,folders);
  assert.deepEqual(calls.at(-1),['move',[7],'trash']);assert.deepEqual(calls[4],['reply',7,'replyToSender']);
  await assert.rejects(Actions.perform(api,'trash',m,[]),/No Trash/);
  await assert.rejects(Actions.perform(api,'trash',{...m,folderId:'trash'},folders),/already/);
});
test('action failure leaves the caller state untouched',async()=>{
  const m={id:7,read:false};await assert.rejects(Actions.perform({messages:{update:async()=>{throw Error('offline');}}},'read',m,[]),/offline/);assert.equal(m.read,false);
});
test('native bridge returns only account ID and color using the native folder color store',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const imports=[];let invalidated=false;
  const context={ExtensionCommon:{ExtensionAPI:class{}},Services:{obs:{notifyObservers:()=>invalidated=true}},ChromeUtils:{importESModule:path=>{imports.push(path);return path.includes('MailServices')?{MailServices:{accounts:{accounts:[{key:'a',incomingServer:{rootFolder:{URI:'imap://a'}}},{key:'b',incomingServer:{rootFolder:{URI:'imap://b'}}}]}}}:{FolderTreeProperties:{getColor:uri=>uri.endsWith('a')?'#123456':null}};}}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../src/experiments/account-colors/api.js'),'utf8'),context);
  const bridge=new context.accountColors();const rows=await bridge.getAPI().accountColors.getAll();
  assert.equal(JSON.stringify(rows),'[{"accountId":"a","color":"#123456"},{"accountId":"b","color":"#1373d9"}]');
  bridge.onShutdown(false);assert.equal(invalidated,true);assert.equal(imports.length,2);
});
