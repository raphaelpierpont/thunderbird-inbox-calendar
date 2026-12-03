(function(root){
  "use strict";
  function inboxes(folders){return folders.filter(f=>f.specialUse?.includes("inbox")||f.type==="inbox").map(f=>f.id);}
  function migrate(prefs,folders){
    if(Array.isArray(prefs.selectedFolderIds))return [...new Set(prefs.selectedFolderIds)].filter(id=>folders.some(f=>f.id===id));
    if(prefs.folder&&prefs.folder!=="inboxes"&&folders.some(f=>f.id===prefs.folder))return [prefs.folder];
    return inboxes(folders);
  }
  root.FolderSelection={inboxes,migrate};
  root.CalendarSelection={migrate:(prefs,calendars)=>Array.isArray(prefs.selectedCalendarIds)?[...new Set(prefs.selectedCalendarIds)].filter(id=>calendars.some(c=>c.id===id)):calendars.filter(c=>c.visible!==false).map(c=>c.id)};
  if(typeof module!=="undefined")module.exports=root.FolderSelection;
})(globalThis);
