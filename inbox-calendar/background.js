async function openCalendar() {
  const url = messenger.runtime.getURL("calendar.html");
  const tabs = await messenger.tabs.query({});
  const existing = tabs.find(tab => tab.url === url);
  if (existing) {
    await messenger.tabs.update(existing.id, {active: true});
    await messenger.windows.update(existing.windowId, {focused: true});
  } else {
    await messenger.tabs.create({url});
  }
}
messenger.browserAction.onClicked.addListener(() => openCalendar().catch(console.error));
if (messenger.spaces) {
  messenger.spaces.create("inbox_calendar", {url: "calendar.html"}, {
    title: "Inbox Calendar", defaultIcons: "icon.svg"
  }).catch(console.error);
}
