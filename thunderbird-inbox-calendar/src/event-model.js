(function(root){
  "use strict";
  const localDay=key=>{const [y,m,d]=key.split("-").map(Number);return new Date(y,m-1,d);};
  function bounds(event) {
    const start=event.allDay?localDay(event.startDay):new Date(event.start);
    let end=event.allDay?localDay(event.endDay):new Date(event.end);
    if(end<=start) {end=new Date(start);if(event.allDay)end.setDate(end.getDate()+1);else end=new Date(start.getTime()+1);}
    return {start,end};
  }
  function onDay(event,day) {
    const {start,end}=bounds(event),a=new Date(day.getFullYear(),day.getMonth(),day.getDate()),b=new Date(a);b.setDate(b.getDate()+1);
    return start<b&&end>a;
  }
  function days(event,from,until) {
    const {start,end}=bounds(event),result=[];
    const first=new Date(Math.max(start.getTime(),from.getTime()));
    for(let d=new Date(first.getFullYear(),first.getMonth(),first.getDate());d<until&&d<end;d.setDate(d.getDate()+1))if(onDay(event,d))result.push(new Date(d));
    return result;
  }
  function matches(event,text) {return !text||`${event.title} ${event.calendarName} ${event.location} ${event.description}`.toLowerCase().includes(text.toLowerCase());}
  function isPast(event,now=new Date()){return bounds(event).end.getTime()<=now.getTime();}
  root.EventModel={bounds,onDay,days,matches,isPast};
  if(typeof module!=="undefined")module.exports=root.EventModel;
})(globalThis);
