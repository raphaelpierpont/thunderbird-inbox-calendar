# Inbox Calendar for Thunderbird

Browse received email and calendar events together in a month or week grid inside Thunderbird.

![Week view with synthetic example mail and calendar events](docs/preview.png)

## Features

- Month and week layouts, with Monday or Sunday as the first day. The title and calendar navigation share one compact desktop header.
- A dual-list shuttle selects multiple inboxes/folders across accounts and remembers them.
- A second shuttle selects enabled calendars independently of Thunderbird visibility, including read-only calendars.
- Recurring, all-day and multi-day events, with details and native editor actions.
- Saved Hide past events filter keeps ongoing and today's all-day appointments visible.
- Click a message to open it in a Thunderbird tab.
- Search by sender or subject; filter to unread mail.
- Expand a day to see all its messages, with a compact title/navigation header. Click outside to close it.
- Local processing, light/dark appearance, and saved view preferences.
- Message colors match Thunderbird account colors, with an account legend.
- Newest-first scanning across selected accounts: browse loaded messages immediately, pause/resume or stop.
- Right-click actions: open, reply/reply all, forward, read/unread, star, archive, move to Trash.

## Themes and bulk mail actions

Choose System, Light, Dark, High contrast or Dracula using Theme. The choice persists, and Today is highlighted across its entire cell.

Use checkboxes or Ctrl-click to select several messages. The grid and day-details bulk toolbars provide explicit read/unread, star/unstar, archive and account-specific Trash actions. Select loaded in view includes matching loaded overflow messages; the selection count includes mail across all selected days. Failed operations keep those messages selected and display an error. A new source scan or Refresh clears the selection.

Opening mail is independent of mutation busy state, requests an active tab, and retries by stable Message-ID if the transient ID fails. Calendar redraws are deferred during a mail pointer press so scanning does not discard the click. Server fetch delays may still affect content display.

## Install

Requires **Thunderbird 140 or newer**.

1. Download `inbox-calendar-1.5.0.xpi` from `dist/`.
2. In Thunderbird, open **Add-ons and Themes → Extensions**.
3. Choose **gear menu → Install Add-on From File**, select the XPI, and accept the permissions.
4. Open **Inbox Calendar** in the left Spaces toolbar. A main toolbar button is also available through Customize.

## Choose mail sources and calendar events

Click **Choose inboxes & folders** to open the shuttle. Move folders between Available and Selected with Add/Remove, or use All inboxes and Clear selection. Apply saves the selection and starts scanning; Cancel discards changes. The previous dropdown selection migrates automatically. An empty selection is allowed for calendar-only viewing.

![Folder shuttle with synthetic sources](docs/shuttle-preview.png)

Calendar events are enabled by default. The initial selection follows Thunderbird's visible calendars; **Choose calendars** then lets you select any enabled calendars independently through a second shuttle. Choices persist, including none, and do not change Thunderbird's own visibility settings. The checkbox can hide them. Events use calendar colors, and mail uses account colors. Search includes event titles, calendars, locations and descriptions. Unread mail only affects messages.

Queries cover the visible date range and include recurring occurrences and overlapping all-day/multi-day events, with exclusive all-day end dates. Events load independently of mail scans and refresh on navigation, Refresh, returning to the tab, or once per minute while visible. Thunderbird continues to manage calendar server synchronization. Event details are read-only. Right-click a day to create a timed or all-day appointment. Right-click an event for details, edit or duplicate, or right-click mail to create an appointment from its subject. These actions open Thunderbird's native editor, where the user chooses Save/Save and Send/Cancel. Recurring edits use native occurrence prompts. Duplicate copies one occurrence's title, dates, location and description into a new draft without attendees or recurrence rules. Read-only events can be viewed or duplicated to a writable calendar, but not edited.

New drafts prefer a selected writable calendar, then another enabled writable one; the native editor lets the user change the calendar. Open Thunderbird's Calendar once if the editor functions are not ready. **Hide past events** filters events that have ended, keeping ongoing and today all-day events; it does not filter mail.

## Scan order

The scan first indexes lightweight message summaries from all selected folders, then processes headers newest first across accounts and pages. The order uses Thunderbird's stored received timestamp, falling back to the sender date where absent. Four header reads can run at once, so their completion order may vary. If the stored-date bridge is unavailable, a visible notice explains the sender-date ordering fallback. Calendar placement continues to use parsed Received headers.

The preparation stage reports its indexed-message count; pause/resume/stop work in both stages. In day details, Previous day / Today / Next day preserve filters and keep the calendar on the selected date, including across month and year boundaries.

## How dates work

Messages are placed using the first valid `Received` header timestamp: the latest recorded delivery hop, shown in the computer's local time zone. This may differ from the provider's initial acceptance time or Thunderbird's download time. If headers are missing or unreadable, the sender's date is used and marked **†**.

The first scan reads all messages in selected folders, including old messages, so delayed mail can be placed on its arrival day. Large folders can take time. Thunderbird versions without the headers-only API may fetch full message MIME data to read headers. Parsed dates are cached in memory until the calendar tab closes or **Refresh mail** is clicked.

Results populate during scanning. Pause suspends new reads; already running reads may finish. Stop keeps partial results, and Refresh restarts the scan. Menus also work in full-day lists and support Shift+F10, arrow keys and Escape.

Only messages currently in selected folders appear. To see archived mail, select its folder.

## Privacy

The add-on adds no analytics, external scripts, cloud service, or external network requests. Thunderbird may fetch messages from configured mail servers through its normal APIs. Only view preferences are stored by this add-on.

Permissions:

| Permission | Purpose |
| --- | --- |
| `accountsRead` | List accounts and folders |
| `messagesRead` | Read message headers and open mail |
| `storage` | Save calendar preferences |
| `messagesUpdate` | Mark read/unread and star/unstar |
| `messagesMove` | Archive and move messages to their account's Trash |
| `compose` | Open reply and forward compose windows |

Reading existing account colors requires a small read-only [Experiment API](https://developer.thunderbird.net/add-ons/mailextensions/experiments). Thunderbird displays its **full, unrestricted access to Thunderbird, and your computer** permission prompt for extensions using Experiments. This bridge returns only account IDs and colors from the native folder color store; it does not write settings. Its source is in `src/experiments/account-colors/`. A second read-only bridge in `src/experiments/scan-order/` reads stored message timestamps for scan ordering. `src/experiments/calendar-events/` reads visible calendar occurrences for the current date range. No credentials or direct save/send/delete functions are exposed. The bridge can open native create/edit dialogs for an explicit user action; saving remains under the user's control. Use Refresh mail after changing account colors. If colors cannot be read, a visible notice reports a blue fallback.

Calendar edits use Thunderbird's own editor and transaction flow, including its normal invitation choices. Mail actions use standard Thunderbird APIs. Reply and forward open compose windows; they never send automatically. Move to Trash uses the same account's Trash and never permanently deletes messages. Archive follows Thunderbird's archive settings. Opening mail may mark it read according to Thunderbird's settings.

## Development

The extension is plain JavaScript, HTML, and CSS, with no runtime dependencies.

```sh
node --test
python scripts/build.py
```

The build creates `dist/inbox-calendar-<version>.xpi`. For temporary development loading, open Thunderbird's **Debug Add-ons → Load Temporary Add-on** and select `src/manifest.json`.

## Validation and limitations

Automated model and mocked mail API tests cover calendar boundaries, leap years, date parsing, pagination, caching, cancellation, and header failures. Browser checks using synthetic mail covered calendar switching, opening messages, overflow lists, safe rendering of message text, search, unread filtering, folders, navigation, and dark mode.

Version 1.4 adds calendar selection, native editor routing/recurrence/read-only tests and hide-past coverage. Version 1.3 adds saved multi-folder selection, calendar recurrence/date-span coverage and UI checks for the shuttle and event overlays. Version 1.2 adds cross-account/page ordering and day-navigation coverage, including leap day and month boundaries. Version 1.1 adds tests for incremental results, pause/cancel behavior, native color mapping, menu actions, and correct-account Trash selection. The native bridges, live mail actions and native calendar integration have not been verified against a real Thunderbird account/calendar. The screenshot contains synthetic messages.
