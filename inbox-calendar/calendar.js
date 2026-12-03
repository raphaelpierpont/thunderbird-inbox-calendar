"use strict";
const $ = id => document.getElementById(id), M = CalendarModel, source = new MailSource(messenger);
let anchor = new Date(), view = "month", monday = true, folders = [], messages = [], generation = 0;
let loading = false, loadError = "", scanned = 0, paused = false, pauseWaiters = [], partial = false;
let scanPhase = "indexing", indexed = 0;
let selectedFolderIds=[],draftFolderIds=new Set(),events=[],eventCalendars=[],eventLoading=false,eventWarning="",eventRangeKey="",eventGeneration=0;
let calendars=[],selectedCalendarIds=[],draftCalendarIds=new Set(),calendarListWarning="";
let activeDay = null, renderTimer, refreshTimer, menuTarget = null, busy = false;
let pointerHeld=false;const selectedMail=new Set(),openingMail=new Set();
document.addEventListener("pointerdown",e=>{pointerHeld=Boolean(e.target.closest(".mail-row"));},true);
for(const type of ["pointerup","pointercancel"])document.addEventListener(type,()=>setTimeout(()=>{pointerHeld=false;queueRender();},0),true);
function applyTheme(value){document.documentElement.dataset.theme=value;}
$("theme").onchange=()=>{applyTheme($("theme").value);save();};
const fmt = (date, options) => new Intl.DateTimeFormat(undefined, options).format(date);
function status(text, error = false) { $("status").textContent = text; $("status").classList.toggle("error", error); }
function save() { return messenger.storage.local.set({theme:$("theme").value,view,monday,selectedFolderIds,selectedCalendarIds,unread:$("unread").checked,showEvents:$("showevents").checked,hidePastEvents:$("hidepast").checked}).catch(console.error); }
function resume() { paused = false; pauseWaiters.splice(0).forEach(resolve => resolve()); }
function waitIfPaused() { return paused ? new Promise(resolve => pauseWaiters.push(resolve)) : Promise.resolve(); }
function cancelScan() { ++generation; resume(); loading = false; clearTimeout(renderTimer); clearTimeout(refreshTimer); renderTimer=null; }
function queueRender() { if (!renderTimer) renderTimer = setTimeout(() => { renderTimer = null; render(); }, 180); }
function filtered() { return messages.filter(m => M.matches(m,$("search").value.trim(),$("unread").checked)).sort((a,b) => a.date-b.date); }
function shownEvents(){const now=new Date();return $("showevents").checked?events.filter(e=>selectedCalendarIds.includes(e.calendarId)&&EventModel.matches(e,$("search").value.trim())&&(!$("hidepast").checked||!EventModel.isPast(e,now))).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start-b.start):[];}
function invalidateEvents(){++eventGeneration;eventRangeKey="";events=[];eventWarning="";}
function ensureEvents() {
  if(!$("showevents").checked){$("eventstatus").textContent="";return;}
  const {start,end}=M.range(anchor,view,monday),key=`${start.getTime()}:${end.getTime()}:${JSON.stringify(selectedCalendarIds)}`;
  if(key===eventRangeKey)return;
  eventRangeKey=key;const token=++eventGeneration;events=[];eventCalendars=[];eventLoading=true;eventWarning="";
  $("eventstatus").classList.remove("error");$("eventstatus").textContent="Loading calendar events…";
  Promise.resolve().then(()=>messenger.calendarEvents.getEvents(start.getTime(),end.getTime(),selectedCalendarIds)).then(result=>{
    if(token!==eventGeneration)return;
    events=result.events||[];eventCalendars=result.calendars||[];eventWarning=(result.warnings||[]).join(" ");
  }).catch(e=>{if(token===eventGeneration)eventWarning=`Could not load calendar events: ${e.message}. Click Refresh to retry.`;}).finally(()=>{
    if(token!==eventGeneration)return;eventLoading=false;render();
  });
}
function eventLabel(e){
  if(e.allDay)return "All day";
  return `${fmt(new Date(e.start),{hour:"numeric",minute:"2-digit"})}–${fmt(new Date(e.end),{hour:"numeric",minute:"2-digit"})}`;
}
function eventButton(e,day=new Date(e.start)){
  const button=document.createElement("button");button.className="calendar-event"+(e.status==="CANCELLED"?" cancelled":"");
  button.dataset.eventKey=JSON.stringify([e.calendarId,e.id]);
  button.style.setProperty("--event-color",/^#[0-9a-f]{6}$/i.test(e.color||"")?e.color:"#7c58c2");
  const title=document.createElement("span"),meta=document.createElement("span");title.className="subject";title.textContent=`▦ ${e.title}`;meta.className="meta";meta.textContent=`${eventLabel(e)} · ${e.calendarName}`;
  button.append(title,meta);button.title=`${e.title}\n${eventLabel(e)}\n${e.calendarName}${e.location?`\n${e.location}`:""}`;button.onclick=()=>showEvent(e);
  button.setAttribute("aria-haspopup","menu");button.oncontextmenu=ev=>{ev.preventDefault();ev.stopPropagation();showAppointmentMenu(e,day,button,ev.clientX,ev.clientY);};
  button.onkeydown=ev=>{if(ev.key==="ContextMenu"||(ev.shiftKey&&ev.key==="F10")){ev.preventDefault();ev.stopPropagation();const r=button.getBoundingClientRect();showAppointmentMenu(e,day,button,r.left,r.bottom);}};return button;
}
function showEvent(e){
  $("eventtitle").textContent=e.title;$("eventdetails").replaceChildren();
  let when;
  if(e.allDay){const b=EventModel.bounds(e),last=new Date(b.end);last.setDate(last.getDate()-1);when=`${fmt(b.start,{dateStyle:"full"})}${M.key(last)!==M.key(b.start)?` – ${fmt(last,{dateStyle:"full"})}`:""} · All day`;}
  else when=`${fmt(new Date(e.start),{dateStyle:"medium",timeStyle:"short"})} – ${fmt(new Date(e.end),{dateStyle:"medium",timeStyle:"short"})}`;
  for(const [label,value] of [["When",when],["Calendar",e.calendarName],["Location",e.location],["Status",e.status],["Description",e.description]]){
    if(!value)continue;const term=document.createElement("dt"),detail=document.createElement("dd");term.textContent=label;detail.textContent=value;$("eventdetails").append(term,detail);
  }
  if(!$("eventdialog").open)$("eventdialog").showModal();
}
$("closeevent").onclick=()=>$("eventdialog").close();
function updateStatus(visible) {
  $("pause").hidden = !loading; $("stop").hidden = !loading; $("pause").textContent = paused ? "Resume scan" : "Pause scan";
  const range=M.range(anchor,view,monday);
  const n = visible ?? filtered().filter(m => m.date>=range.start&&m.date<range.end).length;
  const suffix = [source.colorWarning,source.scanWarning].filter(Boolean).map(s=>` · ${s}`).join("");
  if (loadError) { status(loadError,true); return; }
  if (loading && scanPhase === "indexing") status(`${paused ? "Paused" : "Preparing newest-first scan"} · ${indexed.toLocaleString()} messages indexed${suffix}`);
  else if (loading) status(`${paused ? "Paused" : "Scanning newest first"} · ${scanned.toLocaleString()} scanned · ${n} messages in view · Partial results — browse while loading${suffix}`);
  else status(`${n} messages in view · ${scanned.toLocaleString()} scanned${partial ? " · Scan stopped — partial results; Refresh mail to restart" : ""}${suffix}`);
}
function messageButton(m) {
  const b = document.createElement("button"); b.className = "message" + (!m.read ? " unread" : ""); b.dataset.messageId = m.id;
  b.style.setProperty("--account-color",m.accountColor || "#1373d9");b.setAttribute("aria-haspopup","menu");
  const subject = document.createElement("span"); subject.className = "subject"; subject.textContent = `${!m.read ? "● " : ""}${m.flagged ? "★ " : ""}${m.subject || "(No subject)"}`;
  const meta = document.createElement("span"); meta.className = "meta";
  meta.textContent = `${fmt(m.date,{hour:"numeric",minute:"2-digit"})}${m.fallback ? " †" : ""} · ${m.author || "Unknown sender"}`;
  b.title = `${m.subject || "(No subject)"}\n${m.author}\n${m.folderLabel}\n${m.date.toLocaleString()}${m.fallback ? " (sender date fallback)" : " (Received header)"}`;
  b.append(subject,meta);b.onclick = () => runAction("open",m);
  b.oncontextmenu = e => { e.preventDefault(); showMenu(m,b,e.clientX,e.clientY); };
  b.onkeydown = e => { if(e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {e.preventDefault();const r=b.getBoundingClientRect();showMenu(m,b,r.left,r.bottom);} };
  const row=document.createElement("div");row.className="mail-row";
  const check=document.createElement("input");check.type="checkbox";check.className="mail-select";check.checked=selectedMail.has(m.id);check.setAttribute("aria-label",`Select ${m.subject||"message"}`);
  check.onchange=()=>{if(check.checked)selectedMail.add(m.id);else selectedMail.delete(m.id);render();};
  b.onclick=e=>{if(e.ctrlKey||e.metaKey){check.checked=!check.checked;check.onchange();}else runAction("open",m);};
  row.append(check,b);return row;
}
function bulkToolbar(container,rows){
  container.replaceChildren();const text=document.createElement("span");text.textContent=`${selectedMail.size} selected`;container.append(text);
  const add=(label,fn,disabled=false)=>{const b=document.createElement("button");b.textContent=label;b.disabled=disabled;b.onclick=fn;container.append(b);};
  add("Select loaded in view",()=>{rows.forEach(m=>selectedMail.add(m.id));render();},busy||!rows.length);
  add("Clear",()=>{selectedMail.clear();render();},busy||!selectedMail.size);
  for(const [action,label] of [["read","Mark read"],["unread","Mark unread"],["star","Star"],["unstar","Unstar"],["archive","Archive"],["trash","Move to Trash"]])add(label,()=>bulkAction(action),busy||!selectedMail.size);
}
async function bulkAction(action){
  if(busy)return;busy=true;const restart=loading,wasPaused=paused;cancelScan();
  const rows=messages.filter(m=>selectedMail.has(m.id));render();
  try{const failures=await MailActions.bulk(messenger,action,rows,folders,(m,changes)=>{if(changes.removed)messages=messages.filter(row=>row.id!==m.id);else Object.assign(m,changes);selectedMail.delete(m.id);});
    loadError=failures.length?`${failures.length} messages failed and remain selected: ${failures.map(f=>f.error).join("; ")}`:"";
  }finally{busy=false;if(restart&&loadError)partial=true;render();if(restart&&!loadError){load(true);if(wasPaused)paused=true;}}
}
function paintDay() {
  if (!activeDay) return;
  const rows=filtered().filter(m=>M.key(m.date)===M.key(activeDay));
  bulkToolbar($("daybulk"),rows);
  const appointments=shownEvents().filter(e=>EventModel.onDay(e,activeDay));
  const focused=document.activeElement?.closest(".message")?.dataset.messageId;
  const focusedEvent=document.activeElement?.closest(".calendar-event")?.dataset.eventKey;
  $("daytitle").textContent = fmt(activeDay,{weekday:"long",year:"numeric",month:"long",day:"numeric"});
  $("daycount").textContent = `${rows.length} matching ${rows.length === 1 ? "message" : "messages"} · ${appointments.length} calendar events${loading ? " · Scan in progress; more mail may appear" : partial ? " · Partial scan results" : ""}`;
  $("daymessages").replaceChildren();
  if(appointments.length){const heading=document.createElement("h3");heading.textContent="Calendar events";$("daymessages").append(heading,...appointments.map(e=>eventButton(e,activeDay)));}
  if(rows.length){const heading=document.createElement("h3");heading.textContent="Received mail";$("daymessages").append(heading,...rows.map(messageButton));}
  if (!rows.length&&!appointments.length) $("daymessages").textContent = "No matching mail or events on this day.";
  if(focused) $("daymessages").querySelector(`[data-message-id="${Number(focused)}"]`)?.focus();
  if(focusedEvent)[...$("daymessages").querySelectorAll(".calendar-event")].find(b=>b.dataset.eventKey===focusedEvent)?.focus();
}
function showDay(date) { activeDay = date; paintDay(); if (!$("daydialog").open) $("daydialog").showModal(); }
function navigateDay(amount) {
  closeMenu();const date=amount===0?new Date():new Date(activeDay || anchor);
  if(amount)date.setDate(date.getDate()+amount);
  activeDay=new Date(date.getFullYear(),date.getMonth(),date.getDate());anchor=new Date(activeDay);
  $("daydialog").scrollTop=0;render();
}
$("dayprevious").onclick=()=>navigateDay(-1);$("daytoday").onclick=()=>navigateDay(0);$("daynext").onclick=()=>navigateDay(1);
function render() {
  if(pointerHeld){queueRender();return;}
  ensureEvents();
  if (menuTarget) { updateStatus(); return; }
  const focused=document.activeElement?.closest("#calendar .message")?.dataset.messageId;
  const focusedEvent=document.activeElement?.closest("#calendar .calendar-event")?.dataset.eventKey;
  $("month").setAttribute("aria-pressed",String(view === "month")); $("week").setAttribute("aria-pressed",String(view === "week"));
  const {start,end} = M.range(anchor,view,monday),last = new Date(end); last.setDate(last.getDate()-1);
  $("period").textContent = view === "month" ? fmt(anchor,{month:"long",year:"numeric"}) : `${fmt(start,{month:"short",day:"numeric",year:"numeric"})} – ${fmt(last,{month:"short",day:"numeric",year:"numeric"})}`;
  $("weekdays").replaceChildren(); $("calendar").replaceChildren();
  for(let i=0;i<7;i++) { const d=new Date(start); d.setDate(d.getDate()+i); const el=document.createElement("div"); el.textContent=fmt(d,{weekday:"short"}); $("weekdays").append(el); }
  const visible=filtered().filter(m => m.date >= start && m.date < end), groups=new Map();
  bulkToolbar($("bulkmail"),visible);
  const appointmentGroups=new Map();
  for(const e of shownEvents())for(const date of EventModel.days(e,start,end)){const k=M.key(date);if(!appointmentGroups.has(k))appointmentGroups.set(k,[]);appointmentGroups.get(k).push(e);}
  for(const m of visible) { const k=M.key(m.date); if(!groups.has(k)) groups.set(k,[]); groups.get(k).push(m); }
  for(let d=new Date(start);d<end;d.setDate(d.getDate()+1)) {
    const date=new Date(d), k=M.key(d), rows=groups.get(k)||[], appointments=(appointmentGroups.get(k)||[]).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start-b.start), cell=document.createElement("section");
    cell.className="day"+(view==="week"?" week":"")+(d.getMonth()!==anchor.getMonth()&&view==="month"?" other":"")+(k===M.key(new Date())?" today":"");
    cell.setAttribute("aria-label",fmt(date,{dateStyle:"full"}));
    cell.oncontextmenu=e=>{if(e.target.closest(".message,.calendar-event"))return;e.preventDefault();showAppointmentMenu(null,date,cell,e.clientX,e.clientY);};
    cell.onkeydown=e=>{if(e.target.closest(".message,.calendar-event"))return;if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();const r=e.target.getBoundingClientRect();showAppointmentMenu(null,date,e.target,r.left,r.bottom);}};
    const top=document.createElement("div");top.className="day-top";
    const num=document.createElement("button");num.className="day-number";num.textContent=String(d.getDate());num.setAttribute("aria-label",`Show all mail for ${fmt(date,{dateStyle:"full"})}`);num.onclick=()=>showDay(date);
    const count=document.createElement("span");count.className="count";count.textContent=[rows.length?`${rows.length} mail`:"",appointments.length?`${appointments.length} events`:""].filter(Boolean).join(" · ");top.append(num,count);cell.append(top);
    const eventLimit=view==="week"?10:2;
    for(const e of appointments.slice(0,eventLimit))cell.append(eventButton(e,date));
    const limit=view==="week"?20:3;
    for(const m of rows.slice(0,limit)) cell.append(messageButton(m));
    const remaining=Math.max(0,rows.length-limit)+Math.max(0,appointments.length-eventLimit);
    if(remaining) {const more=document.createElement("button");more.className="more";more.textContent=`+${remaining} more`;more.onclick=()=>showDay(date);cell.append(more);}
    $("calendar").append(cell);
  }
  if(focused) $("calendar").querySelector(`[data-message-id="${Number(focused)}"]`)?.focus();
  if(focusedEvent)[...$("calendar").querySelectorAll(".calendar-event")].find(b=>b.dataset.eventKey===focusedEvent)?.focus();
  if($("daydialog").open) paintDay();updateStatus(visible.length);
  if($("showevents").checked){const warning=calendarListWarning||eventWarning;$("eventstatus").classList.toggle("error",Boolean(warning));$("eventstatus").textContent=eventLoading?"Loading calendar events…":warning||(!selectedCalendarIds.length?"No calendars selected. Choose calendars to show events.":`${shownEvents().length} calendar events · ${eventCalendars.map(c=>c.name).join(", ")}`);}
}
function closeMenu(restore = false) {
  const origin=menuTarget?.button; menuTarget=null;
  if($("contextmenu").matches(":popover-open")) $("contextmenu").hidePopover();
  if(restore && origin?.isConnected) origin.focus();queueRender();
}
function showMenu(m,button,x,y) {
  closeMenu(); menuTarget={message:m,button};const menu=$("contextmenu");
  // A modal dialog makes its non-descendants inert, including other popovers.
  (button.closest("dialog") || document.body).append(menu);menu.replaceChildren();menu.setAttribute("aria-label","Message actions");
  const actions=[["open","Open in tab"],["window","Open in window"],["reply","Reply"],["replyAll","Reply all"],["forward","Forward"],["appointment","Create appointment from mail…"],["read",m.read?"Mark unread":"Mark read"],["star",m.flagged?"Remove star":"Star message"],["archive","Archive"],["trash","Move to Trash"]];
  for(const [action,label] of actions) {
    const item=document.createElement("button");item.type="button";item.setAttribute("role","menuitem");item.textContent=label;item.dataset.action=action;
    const trash=folders.find(f=>f.accountId===m.accountId&&(f.specialUse?.includes("trash")||f.type==="trash"));
    if(action==="trash"&&(!trash||trash.id===m.folderId))item.disabled=true;
    if(action==="appointment")item.disabled=!calendars.some(c=>c.writable);
    item.onclick=()=>{closeMenu();if(action==="appointment")openAppointment("new",new Date(m.date),null,false,m);else runAction(action,m);};menu.append(item);
  }
  menu.showPopover();const r=menu.getBoundingClientRect();
  menu.style.left=`${Math.max(4,Math.min(x,innerWidth-r.width-8))}px`;menu.style.top=`${Math.max(4,Math.min(y,innerHeight-r.height-8))}px`;
  menu.querySelector("button:not(:disabled)").focus();
}
async function openAppointment(action,day,event=null,allDay=false,message=null){
  try{
    const writable=calendars.filter(c=>c.writable),target=writable.find(c=>c.id===event?.calendarId)||writable.find(c=>selectedCalendarIds.includes(c.id))||writable[0];
    let options;
    if(action==="new"){
      if(!target)throw new Error("No writable calendar is available. Add or enable one in Thunderbird.");
      const start=new Date(day.getFullYear(),day.getMonth(),day.getDate(),9);
      if(allDay)start.setHours(0,0,0,0);else if(M.key(start)===M.key(new Date()))start.setHours(new Date().getHours()+1,0,0,0);
      const end=new Date(start);if(allDay)end.setDate(end.getDate()+1);else end.setHours(end.getHours()+1);
      options={action,calendarId:target.id,start:start.getTime(),end:end.getTime(),allDay,title:message?.subject||"",description:message?`From: ${message.author}\nReceived: ${message.date.toLocaleString()}\n${message.folderLabel}`:""};
    }else{
      if(!event?.itemId)throw new Error("Refresh the calendar before opening this appointment.");
      if(action==="duplicate"&&!target)throw new Error("Choose a writable calendar for the copy.");
      options={action,calendarId:event.calendarId,itemId:event.itemId,recurrenceId:event.recurrenceId||""};
      if(action==="duplicate")options.targetCalendarId=target.id;
    }
    await messenger.calendarEvents.openEditor(options);eventWarning="";
  }catch(e){eventWarning=`Could not open appointment: ${e.message}`;$("eventstatus").textContent=eventWarning;$("eventstatus").classList.add("error");}
}
function showAppointmentMenu(event,day,button,x,y){
  closeMenu();menuTarget={button};const menu=$("contextmenu");(button.closest("dialog")||document.body).append(menu);menu.replaceChildren();menu.setAttribute("aria-label","Appointment actions");
  const writable=calendars.some(c=>c.writable),entries=[];
  if(event)entries.push(["eventdetails","View appointment details",()=>showEvent(event),false],["editevent","Edit appointment…",()=>openAppointment("edit",day,event),!event.itemId||event.writable===false],["duplicateevent","Duplicate appointment…",()=>openAppointment("duplicate",day,event),!writable||!event.itemId]);
  entries.push(["newappointment","New appointment…",()=>openAppointment("new",day),!writable],["newallday","New all-day appointment…",()=>openAppointment("new",day,null,true),!writable],["pickcalendars","Choose calendars…",openCalendarSources,false]);
  for(const [action,label,callback,disabled] of entries){const item=document.createElement("button");item.setAttribute("role","menuitem");item.dataset.action=action;item.textContent=label;item.disabled=disabled;item.onclick=()=>{closeMenu();callback();};menu.append(item);}
  menu.showPopover();const r=menu.getBoundingClientRect();menu.style.left=`${Math.max(4,Math.min(x,innerWidth-r.width-8))}px`;menu.style.top=`${Math.max(4,Math.min(y,innerHeight-r.height-8))}px`;menu.querySelector("button:not(:disabled)").focus();
}
$("daymessages").oncontextmenu=e=>{if(!activeDay||e.target.closest(".message,.calendar-event"))return;e.preventDefault();showAppointmentMenu(null,activeDay,$("daymessages"),e.clientX,e.clientY);};
$("contextmenu").onkeydown = e => {
  const items=[...$("contextmenu").querySelectorAll("button:not(:disabled)")], i=items.indexOf(document.activeElement);
  if(e.key==="Escape"||e.key==="Tab") {e.preventDefault();closeMenu(true);return;}
  if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {e.preventDefault();const next=e.key==="Home"?0:e.key==="End"?items.length-1:(i+(e.key==="ArrowDown"?1:-1)+items.length)%items.length;items[next].focus();}
};
document.addEventListener("pointerdown",e=>{if(menuTarget&&!$("contextmenu").contains(e.target))closeMenu();});
window.addEventListener("resize",()=>closeMenu());document.addEventListener("scroll",()=>{if(menuTarget)closeMenu();},true);
async function runAction(action,m) {
  if(action==="open"){
    if(openingMail.has(m.id))return;openingMail.add(m.id);loadError="";status("Opening message…");
    try{await MailActions.perform(messenger,action,m,folders);}catch(e){loadError=`Could not open message: ${e.message}. Refresh mail if it moved.`;status(loadError,true);}finally{openingMail.delete(m.id);}return;
  }
  if(busy)return;const mutation=["read","star","archive","trash"].includes(action);busy=true;const restart=mutation&&loading,wasPaused=paused;loadError="";
  if(mutation)cancelScan();
  try {
    const changes=await MailActions.perform(messenger,action,m,folders);
    if(changes?.removed)messages=messages.filter(row=>row.id!==m.id);
    else if(changes) {Object.assign(m,changes);const row=messages.find(row=>row.id===m.id);if(row)Object.assign(row,changes);}
    render();if(mutation)status("Mail action completed.");
  } catch(e) {loadError=`Could not ${action} message: ${e.message}`;status(loadError,true);}
  finally {busy=false;if(restart){load(true);if(wasPaused){paused=true;updateStatus();}}}
}
async function load(preserve = false) {
  cancelScan();closeMenu();const token=generation;loading=true;loadError="";partial=false;scanned=0;indexed=0;scanPhase="indexing";if(!preserve){messages=[];selectedMail.clear();}render();
  try {
    const chosen=folders.filter(f=>selectedFolderIds.includes(f.id));
    if(!chosen.length) {loading=false;render();return;}
    const result=await source.load(chosen,(n,row,progress)=>{
      if(token!==generation)return;scanned=n;scanPhase=progress?.phase || "scanning";indexed=progress?.indexed ?? indexed;
      if(row) {if(preserve) {const i=messages.findIndex(m=>m.id===row.id);if(i<0)messages.push(row);else messages[i]=row;} else messages.push(row);}queueRender();
    },()=>token!==generation,waitIfPaused);
    if(token!==generation)return;messages=result;for(const id of selectedMail)if(!messages.some(m=>m.id===id))selectedMail.delete(id);loading=false;render();
  } catch(e) {if(token===generation){loading=false;partial=true;loadError=`Scan interrupted after ${scanned} messages: ${e.message}. Loaded mail remains available; Refresh mail to retry.`;render();}}
}
$("pause").onclick=()=>{if(paused)resume();else paused=true;updateStatus();};
$("stop").onclick=()=>{cancelScan();partial=true;render();};
$("previous").onclick=()=>{anchor=M.shift(anchor,view,-1);render();};$("next").onclick=()=>{anchor=M.shift(anchor,view,1);render();};$("today").onclick=()=>{anchor=new Date();render();};
for(const v of ["month","week"]) $(v).onclick=()=>{view=v;save();render();};
$("search").oninput=render;$("unread").onchange=()=>{save();render();};
$("weekstart").onchange=()=>{monday=$("weekstart").value==="1";save();render();};
$("showevents").onchange=()=>{invalidateEvents();save();render();};
$("hidepast").onchange=()=>{save();render();};
$("refresh").onclick=()=>{source.clear();invalidateEvents();initialize();};$("close").onclick=()=>$("daydialog").close();
$("daydialog").addEventListener("close",()=>{activeDay=null;closeMenu();});
$("daydialog").addEventListener("cancel",e=>{if(menuTarget){e.preventDefault();closeMenu(true);}});
for(const id of ["daydialog","sourcesdialog","eventdialog","calendarsdialog"]){
  const dialog=$(id);let pointer=null;
  const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
  dialog.addEventListener("pointerdown",e=>{pointer=e.button===0&&outside(e)?e.pointerId:null;});
  dialog.addEventListener("pointerup",e=>{const dismiss=e.pointerId===pointer&&outside(e);pointer=null;if(dismiss)dialog.close();});
  dialog.addEventListener("pointercancel",()=>{pointer=null;});
}
function paintShuttle(){
  const text=$("foldersearch").value.trim().toLowerCase();
  const available=folders.filter(f=>!draftFolderIds.has(f.id)&&(!text||f.label.toLowerCase().includes(text))),selected=folders.filter(f=>draftFolderIds.has(f.id));
  $("availablefolders").replaceChildren(...available.map(f=>new Option(f.label,f.id)));
  $("selectedfolders").replaceChildren(...selected.map(f=>new Option(f.label,f.id)));
  $("availablecount").textContent=`(${available.length})`;$("selectedcount").textContent=`(${selected.length})`;
  updateShuttleButtons();
}
function updateShuttleButtons(){
  $("addfolders").disabled=!$("availablefolders").selectedOptions.length;
  $("removefolders").disabled=!$("selectedfolders").selectedOptions.length;
}
function openSources(){draftFolderIds=new Set(selectedFolderIds);$("foldersearch").value="";paintShuttle();$("sourcesdialog").showModal();}
$("choosefolders").onclick=openSources;
$("foldersearch").oninput=paintShuttle;
$("availablefolders").onchange=updateShuttleButtons;$("selectedfolders").onchange=updateShuttleButtons;
$("addfolders").onclick=()=>{for(const option of $("availablefolders").selectedOptions)draftFolderIds.add(option.value);paintShuttle();};
$("removefolders").onclick=()=>{for(const option of $("selectedfolders").selectedOptions)draftFolderIds.delete(option.value);paintShuttle();};
$("availablefolders").ondblclick=()=>$("addfolders").click();$("selectedfolders").ondblclick=()=>$("removefolders").click();
$("allinboxes").onclick=()=>{draftFolderIds=new Set(FolderSelection.inboxes(folders));paintShuttle();};
$("clearfolders").onclick=()=>{draftFolderIds.clear();paintShuttle();};
for(const id of ["closesources","cancelsources"])$(id).onclick=()=>$("sourcesdialog").close();
$("applysources").onclick=async()=>{
  selectedFolderIds=folders.filter(f=>draftFolderIds.has(f.id)).map(f=>f.id);paintSourceSummary();paintAccounts();$("sourcesdialog").close();await save();load();
};
function paintSourceSummary(){
  $("choosefolders").textContent=`Choose inboxes & folders (${selectedFolderIds.length})`;
  $("choosefolders").title=folders.filter(f=>selectedFolderIds.includes(f.id)).map(f=>f.label).join("\n")||"No mail folders selected — calendar events can still be shown.";
}
function calendarLabel(c){return `${c.name}${c.writable?"":" (read-only)"}`;}
function paintCalendarShuttle(){
  const text=$("calendarsearch").value.trim().toLowerCase(),available=calendars.filter(c=>!draftCalendarIds.has(c.id)&&(!text||c.name.toLowerCase().includes(text))),selected=calendars.filter(c=>draftCalendarIds.has(c.id));
  $("availablecalendars").replaceChildren(...available.map(c=>new Option(calendarLabel(c),c.id)));$("selectedcalendars").replaceChildren(...selected.map(c=>new Option(calendarLabel(c),c.id)));
  $("availablecalendarcount").textContent=`(${available.length})`;$("selectedcalendarcount").textContent=`(${selected.length})`;updateCalendarShuttleButtons();
}
function updateCalendarShuttleButtons(){$("addcalendars").disabled=!$("availablecalendars").selectedOptions.length;$("removecalendars").disabled=!$("selectedcalendars").selectedOptions.length;}
function openCalendarSources(){draftCalendarIds=new Set(selectedCalendarIds);$("calendarsearch").value="";paintCalendarShuttle();$("calendarsdialog").showModal();}
$("choosecalendars").onclick=openCalendarSources;$("calendarsearch").oninput=paintCalendarShuttle;
$("availablecalendars").onchange=updateCalendarShuttleButtons;$("selectedcalendars").onchange=updateCalendarShuttleButtons;
$("addcalendars").onclick=()=>{for(const option of $("availablecalendars").selectedOptions)draftCalendarIds.add(option.value);paintCalendarShuttle();};
$("removecalendars").onclick=()=>{for(const option of $("selectedcalendars").selectedOptions)draftCalendarIds.delete(option.value);paintCalendarShuttle();};
$("availablecalendars").ondblclick=()=>$("addcalendars").click();$("selectedcalendars").ondblclick=()=>$("removecalendars").click();
$("allcalendars").onclick=()=>{draftCalendarIds=new Set(calendars.map(c=>c.id));paintCalendarShuttle();};$("clearcalendars").onclick=()=>{draftCalendarIds.clear();paintCalendarShuttle();};
for(const id of ["closecalendars","cancelcalendars"])$(id).onclick=()=>$("calendarsdialog").close();
$("applycalendars").onclick=async()=>{selectedCalendarIds=calendars.filter(c=>draftCalendarIds.has(c.id)).map(c=>c.id);paintCalendarSummary();$("calendarsdialog").close();invalidateEvents();await save();render();};
function paintCalendarSummary(){$("choosecalendars").textContent=`Choose calendars (${selectedCalendarIds.length})`;$("choosecalendars").title=calendars.filter(c=>selectedCalendarIds.includes(c.id)).map(calendarLabel).join("\n")||"No calendars selected";}
function scheduleRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(busy||paused||loading){scheduleRefresh();return;}load(true);},800);}
for(const name of ["onNewMailReceived","onUpdated","onMoved","onDeleted"]) messenger.messages[name]?.addListener(scheduleRefresh);
function paintAccounts() {
  $("accounts").replaceChildren();const seen=new Set();
  for(const f of folders) {if(!selectedFolderIds.includes(f.id)||seen.has(f.accountId))continue;seen.add(f.accountId);const chip=document.createElement("span"),swatch=document.createElement("span");swatch.className="swatch";swatch.style.backgroundColor=f.accountColor;chip.append(swatch,document.createTextNode(f.accountName || "Account"));$("accounts").append(chip);}
}
async function initialize() {
  cancelScan();const token=generation;
  try {
    const prefs=await messenger.storage.local.get(["theme","view","monday","folder","selectedFolderIds","selectedCalendarIds","unread","showEvents","hidePastEvents"]);
    $("theme").value=["system","light","dark","contrast","dracula"].includes(prefs.theme)?prefs.theme:"system";applyTheme($("theme").value);
    const listed=await source.folders();if(token!==generation)return;folders=listed;
    calendarListWarning="";
    try{calendars=await messenger.calendarEvents.listCalendars();}catch(e){calendars=[];calendarListWarning=`Could not list calendars: ${e.message}. Click Refresh to retry.`;}
    if(token!==generation)return;
    view=prefs.view==="week"?"week":"month";monday=prefs.monday!==false;$("weekstart").value=monday?"1":"0";$("unread").checked=Boolean(prefs.unread);
    selectedFolderIds=FolderSelection.migrate(prefs,folders);$("showevents").checked=prefs.showEvents!==false;
    selectedCalendarIds=CalendarSelection.migrate(prefs,calendars);$("hidepast").checked=Boolean(prefs.hidePastEvents);paintCalendarSummary();
    paintSourceSummary();paintAccounts();await load();
  } catch(e) {if(token===generation)status(`Could not read accounts: ${e.message}`,true);}
}
initialize();
document.addEventListener("visibilitychange",()=>{if(!document.hidden){invalidateEvents();render();}});
window.addEventListener("focus",()=>{if(!document.hidden){invalidateEvents();render();}});
setInterval(()=>{if(!document.hidden&&$("showevents").checked){invalidateEvents();render();}},60000);
