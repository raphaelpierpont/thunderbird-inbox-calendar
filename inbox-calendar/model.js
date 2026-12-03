(function (root) {
  "use strict";
  function key(date) {
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
  }
  function startOfWeek(date, monday) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - (d.getDay() - (monday ? 1 : 0) + 7) % 7);
    return d;
  }
  function range(anchor, view, monday) {
    const first = view === "month" ? new Date(anchor.getFullYear(), anchor.getMonth(), 1) : anchor;
    const start = startOfWeek(first, monday);
    const end = new Date(start);
    end.setDate(end.getDate() + (view === "month" ? 42 : 7));
    return {start, end};
  }
  function shift(anchor, view, amount) {
    if (view === "month") return new Date(anchor.getFullYear(), anchor.getMonth()+amount, 1);
    const d = new Date(anchor); d.setDate(d.getDate()+7*amount); return d;
  }
  function receivedDate(headers, fallback) {
    // Received fields are prepended: the first valid one is the latest delivery hop.
    const values = Object.entries(headers || {}).find(([k]) => k.toLowerCase() === "received")?.[1] || [];
    for (const value of values) {
      const i = value.lastIndexOf(";");
      if (i < 0) continue;
      const millis = Date.parse(value.slice(i+1).replace(/\([^)]*\)/g, " ").trim());
      if (Number.isFinite(millis)) return {date: new Date(millis), fallback: false};
    }
    return {date: new Date(fallback), fallback: true};
  }
  function matches(message, text, unread) {
    return (!unread || !message.read) && (!text || `${message.subject} ${message.author}`.toLowerCase().includes(text.toLowerCase()));
  }
  root.CalendarModel = {key, startOfWeek, range, shift, receivedDate, matches};
  if (typeof module !== "undefined") module.exports = root.CalendarModel;
})(globalThis);
