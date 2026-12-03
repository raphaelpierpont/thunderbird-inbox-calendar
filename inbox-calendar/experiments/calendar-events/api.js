/* Calendar reads plus user-initiated native editors; no direct save/send/delete. */
var calendarEvents = class extends ExtensionCommon.ExtensionAPI {
  onShutdown(isAppShutdown) {
    if (!isAppShutdown) Services.obs.notifyObservers(null,"startupcache-invalidate",null);
  }
  getAPI() {
    const getCal=()=>ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs").cal;
    const enabled=cal=>Array.from(cal.manager.getCalendars()).filter(c=>!c.getProperty("disabled"));
    const metadata=c=>({id:String(c.id),name:String(c.name||"Calendar"),color:String(c.getProperty("color")||"#7c58c2"),visible:c.getProperty("calendar-main-in-composite")!==false,writable:!c.readOnly&&c.getProperty("capabilities.events.supported")!==false});
    return {calendarEvents:{
    listCalendars:async()=>enabled(getCal()).map(metadata),
    openEditor:async options=>{
      const cal=getCal(),calendars=enabled(cal),calendar=calendars.find(c=>c.id===options.calendarId);
      if(!calendar)throw new Error("Calendar is unavailable. Refresh the calendar list.");
      const win=Services.wm.getMostRecentWindow("mail:3pane");
      if(!win||typeof win.createEventWithDialog!=="function"||typeof win.modifyEventWithDialog!=="function")throw new Error("Open Thunderbird's Calendar once, then try again.");
      if(!["new","edit","duplicate"].includes(options.action))throw new Error("Unknown appointment action.");
      let item;
      if(options.action!=="new"){
        if(!options.itemId)throw new Error("The event has no editable identity. Refresh and try again.");
        item=await calendar.getItem(options.itemId);
        if(!item)throw new Error("This appointment no longer exists. Refresh the calendar.");
        if(options.recurrenceId){
          item=item.recurrenceInfo?.getOccurrenceFor(cal.createDateTime(options.recurrenceId));
          if(!item)throw new Error("This occurrence no longer exists. Refresh the calendar.");
        }
      }
      if(options.action==="edit"){
        if(!metadata(calendar).writable)throw new Error("This calendar is read-only.");
        win.modifyEventWithDialog(item,true);return true;
      }
      const target=options.action==="duplicate"?calendars.find(c=>c.id===(options.targetCalendarId||calendar.id)):calendar;
      if(!target||!metadata(target).writable)throw new Error("Choose a writable calendar for the appointment.");
      const {CalEvent}=ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs"),draft=new CalEvent();
      draft.calendar=target;
      if(options.action==="duplicate"){
        draft.title=item.title;draft.startDate=item.startDate.clone();draft.endDate=(item.endDate||item.startDate).clone();
        for(const key of ["LOCATION","DESCRIPTION"]){const value=item.getProperty(key);if(value)draft.setProperty(key,value);}
      }else{
        if(!Number.isFinite(options.start)||!Number.isFinite(options.end)||options.end<=options.start)throw new Error("Invalid appointment dates.");
        const dateValue=ms=>{const d=new Date(ms);return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}`;};
        draft.startDate=options.allDay?cal.createDateTime(dateValue(options.start)):cal.dtz.jsDateToDateTime(new Date(options.start),cal.dtz.defaultTimezone);
        draft.endDate=options.allDay?cal.createDateTime(dateValue(options.end)):cal.dtz.jsDateToDateTime(new Date(options.end),cal.dtz.defaultTimezone);
        draft.title=options.title||"";if(options.description)draft.setProperty("DESCRIPTION",options.description);
      }
      win.createEventWithDialog(target,draft.startDate,draft.endDate,draft.title,draft,Boolean(draft.startDate.isDate));return true;
    },
    getEvents:async (start,end,calendarIds)=>{
      if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>50*86400000)throw new Error("Invalid calendar date range.");
      const cal=getCal();
      const {setTimeout,clearTimeout}=ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
      const from=cal.dtz.jsDateToDateTime(new Date(start),cal.dtz.defaultTimezone);
      const until=cal.dtz.jsDateToDateTime(new Date(end),cal.dtz.defaultTimezone);
      const calendars=enabled(cal).filter(c=>calendarIds?calendarIds.includes(c.id):metadata(c).visible);
      const result={calendars:[],events:[],warnings:[]};
      const day=d=>`${d.year}-${String(d.month+1).padStart(2,"0")}-${String(d.day).padStart(2,"0")}`;
      const millis=d=>d.timezone?.isFloating?new Date(d.year,d.month,d.day,d.hour,d.minute,d.second).getTime():d.nativeTime/1000;
      await Promise.all(calendars.map(async calendar=>{
        const meta=metadata(calendar);
        result.calendars.push(meta);let timer;
        try {
          const filter=Ci.calICalendar.ITEM_FILTER_TYPE_EVENT|Ci.calICalendar.ITEM_FILTER_CLASS_OCCURRENCES;
          const items=await Promise.race([
            calendar.getItemsAsArray(filter,0,from,until),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("Calendar timed out")),30000);})
          ]);
          for(const item of items) {
            if(!item.startDate)continue;
            const a=item.startDate,b=item.endDate||a;
            result.events.push({
              id:`${item.id}:${item.recurrenceId?.icalString||a.icalString}`,itemId:String(item.id),recurrenceId:item.recurrenceId?.icalString||"",calendarId:meta.id,calendarName:meta.name,color:meta.color,writable:meta.writable,
              title:String(item.title||"(Untitled event)"),start:millis(a),end:millis(b),allDay:Boolean(a.isDate),
              startDay:day(a),endDay:day(b),location:String(item.getProperty("LOCATION")||""),description:String(item.getProperty("DESCRIPTION")||""),status:String(item.getProperty("STATUS")||"")
            });
          }
        } catch (_) {result.warnings.push(`Could not load events from ${meta.name}. Check the calendar in Thunderbird, then Refresh.`);}
        finally {if(timer)clearTimeout(timer);}
      }));
      return result;
    }}};
  }
};
