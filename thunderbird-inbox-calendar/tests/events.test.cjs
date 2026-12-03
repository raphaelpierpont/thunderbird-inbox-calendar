const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../src/event-model.js'),S=require('../src/selection.js');
test('shuttle migrates the old inbox dropdown, remembers multiple selections and allows an empty selection',()=>{
  const folders=[{id:'a',specialUse:['inbox']},{id:'b',specialUse:['inbox']},{id:'c'}];
  assert.deepEqual(S.migrate({},folders),['a','b']);assert.deepEqual(S.migrate({folder:'c'},folders),['c']);
  assert.deepEqual(S.migrate({selectedFolderIds:['b','c','b','missing']},folders),['b','c']);
  assert.deepEqual(S.migrate({selectedFolderIds:[],folder:'inboxes'},folders),[]);
});
test('all-day events use local dates and exclusive end dates across a month boundary',()=>{
  const event={allDay:true,startDay:'2026-11-30',endDay:'2026-12-02'};
  const days=E.days(event,new Date(2026,10,1),new Date(2026,11,10));
  assert.equal(days.length,2);assert.equal(days[0].getDate(),30);assert.equal(days[1].getMonth(),11);
  assert.equal(E.onDay(event,new Date(2026,11,2)),false);
});
test('timed events crossing midnight appear on both days; midnight end and zero-duration events behave correctly',()=>{
  const event={start:new Date(2026,10,29,23).getTime(),end:new Date(2026,10,30,1).getTime()};
  assert.equal(E.onDay(event,new Date(2026,10,29)),true);assert.equal(E.onDay(event,new Date(2026,10,30)),true);
  assert.equal(E.onDay({...event,end:new Date(2026,10,30).getTime()},new Date(2026,10,30)),false);
  assert.equal(E.onDay({...event,end:event.start},new Date(2026,10,29)),true);
});
test('multi-day event display clips to the visible range and search includes event fields',()=>{
  const event={allDay:true,startDay:'2026-10-01',endDay:'2026-12-01',title:'Review',calendarName:'Work',location:'Office',description:'Budget'};
  assert.equal(E.days(event,new Date(2026,10,1),new Date(2026,10,8)).length,7);
  assert.equal(E.matches(event,'budget'),true);assert.equal(E.matches(event,'holiday'),false);
});
test('calendar bridge expands recurrence, skips disabled/hidden calendars and isolates failed calendars',async()=>{
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
  let calls=0;
  const date=(day,isDate=false)=>({year:2026,month:10,day,hour:9,minute:0,second:0,isDate,icalString:`202611${day}T090000Z`,nativeTime:new Date(2026,10,day,9).getTime()*1000});
  const makeCalendar=(id,props={},failure=false)=>({id,name:id,getProperty:name=>props[name],getItemsAsArray:async(flags,count,from,to)=>{
    calls++;assert.equal(flags,65544);assert.equal(count,0);assert.ok(from<to);if(failure)throw Error('offline');
    return [{id:'series',title:'Meeting',startDate:date(29),endDate:date(29),recurrenceId:{icalString:'20261129T090000Z'},getProperty:key=>key==='LOCATION'?'Room':''},{id:'series',title:'Meeting',startDate:date(30,true),endDate:date(31,true),recurrenceId:{icalString:'20261130'},getProperty:()=>''}];
  }});
  const cal={dtz:{jsDateToDateTime:date=>date.getTime(),defaultTimezone:{}},manager:{getCalendars:()=>[makeCalendar('Work',{color:'#123456'}),makeCalendar('Disabled',{disabled:true}),makeCalendar('Hidden',{'calendar-main-in-composite':false}),makeCalendar('Offline',{},true)]}};
  const context={ExtensionCommon:{ExtensionAPI:class{}},Ci:{calICalendar:{ITEM_FILTER_TYPE_EVENT:8,ITEM_FILTER_CLASS_OCCURRENCES:65536}},ChromeUtils:{importESModule:name=>name.includes('Timer')?{setTimeout,clearTimeout}:{cal}}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/experiments/calendar-events/api.js'),'utf8'),context);
  const api=new context.calendarEvents().getAPI().calendarEvents;
  const result=await api.getEvents(new Date(2026,10,1).getTime(),new Date(2026,11,1).getTime());
  assert.equal(calls,2);assert.equal(result.events.length,2);assert.notEqual(result.events[0].id,result.events[1].id);
  assert.equal(result.events[0].calendarName,'Work');assert.equal(result.events[0].location,'Room');assert.equal(result.events[0].color,'#123456');assert.equal(result.events[1].allDay,true);assert.equal(result.warnings.length,1);
  const choices=await api.listCalendars();assert.equal(choices.length,3);assert.equal(choices.find(c=>c.id==='Hidden').visible,false);
  const hidden=await api.getEvents(new Date(2026,10,1).getTime(),new Date(2026,11,1).getTime(),['Hidden']);assert.equal(hidden.calendars[0].id,'Hidden');assert.equal(hidden.events.length,2);
  const empty=await api.getEvents(new Date(2026,10,1).getTime(),new Date(2026,11,1).getTime(),[]);assert.equal(empty.events.length,0);
  await assert.rejects(api.getEvents(1,1),/Invalid/);await assert.rejects(api.getEvents(1,60*86400000),/Invalid/);
});
test('calendar shuttle defaults to visible sources and preserves explicit choices, including none',()=>{
  const C=globalThis.CalendarSelection,calendars=[{id:'a',visible:true},{id:'b',visible:false}];
  assert.deepEqual(C.migrate({},calendars),['a']);assert.deepEqual(C.migrate({selectedCalendarIds:['b','missing','b']},calendars),['b']);assert.deepEqual(C.migrate({selectedCalendarIds:[]},calendars),[]);
});
test('hide past events removes ended appointments but retains ongoing and today all-day events',()=>{
  const now=new Date(2026,10,29,12);
  assert.equal(E.isPast({start:new Date(2026,10,29,9).getTime(),end:new Date(2026,10,29,10).getTime()},now),true);
  assert.equal(E.isPast({start:new Date(2026,10,29,11).getTime(),end:new Date(2026,10,29,13).getTime()},now),false);
  assert.equal(E.isPast({allDay:true,startDay:'2026-11-29',endDay:'2026-11-30'},now),false);
  assert.equal(E.isPast({allDay:true,startDay:'2026-11-28',endDay:'2026-11-29'},now),true);
});
test('native appointment actions open drafts/editors without directly saving, and handle recurrence/read-only calendars',async()=>{
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),calls=[];
  const date=label=>({label,isDate:label.length===8,clone(){return date(label);}});
  const occurrence={title:'One occurrence',startDate:date('start'),endDate:date('end'),getProperty:k=>k==='LOCATION'?'Office':'Notes'};
  const writable={id:'work',name:'Work',readOnly:false,getProperty:()=>null,getItem:async id=>({recurrenceInfo:{getOccurrenceFor:stamp=>{assert.equal(stamp.label,'20261129T090000Z');return occurrence;}}})};
  const readonly={id:'read',name:'Read only',readOnly:true,getProperty:()=>null,getItem:async()=>occurrence};
  class Draft{setProperty(key,value){this[key]=value;}}
  const cal={manager:{getCalendars:()=>[writable,readonly]},createDateTime:date,dtz:{jsDateToDateTime:d=>date(String(d.getTime())),defaultTimezone:{}}};
  const win={createEventWithDialog:(...args)=>calls.push(['new',...args]),modifyEventWithDialog:(...args)=>calls.push(['edit',...args])};
  const context={ExtensionCommon:{ExtensionAPI:class{}},Services:{wm:{getMostRecentWindow:()=>win}},ChromeUtils:{importESModule:name=>name.includes('CalEvent.sys.mjs')?{CalEvent:Draft}:{cal}}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/experiments/calendar-events/api.js'),'utf8'),context);
  const api=new context.calendarEvents().getAPI().calendarEvents;
  await api.openEditor({action:'new',calendarId:'work',start:new Date(2026,10,29).getTime(),end:new Date(2026,10,30).getTime(),allDay:true,title:'New appointment'});
  assert.equal(calls[0][5].title,'New appointment');assert.equal(calls[0][5].startDate.label,'20261129');assert.equal(calls[0][6],true);
  await api.openEditor({action:'edit',calendarId:'work',itemId:'parent',recurrenceId:'20261129T090000Z'});assert.equal(calls[1][1],occurrence);assert.equal(calls[1][2],true);
  await assert.rejects(api.openEditor({action:'edit',calendarId:'read',itemId:'event'}),/read-only/);
  await api.openEditor({action:'duplicate',calendarId:'read',targetCalendarId:'work',itemId:'event'});assert.equal(calls[2][5].calendar.id,'work');assert.equal(calls[2][5].LOCATION,'Office');assert.equal(calls[2][5].id,undefined);
  await assert.rejects(api.openEditor({action:'new',calendarId:'read',start:1,end:2}),/writable/);
  assert.equal(calls.length,3);
});
