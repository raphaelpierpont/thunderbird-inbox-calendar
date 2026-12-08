# Inbox Calendar for Thunderbird

Inbox Calendar displays received email in a month or week grid inside Thunderbird. Browse messages by the day they arrived, see appointments alongside them, and manage several messages at once.

![Inbox Calendar preview](inbox-calendar-preview.png)

## Install

**Version 1.5.0 requires Thunderbird 140 or newer.**

1. [Download Inbox Calendar 1.5.0](https://github.com/raphaelpierpont/thunderbird-inbox-calendar/raw/refs/heads/main/inbox-calendar-1.5.0.xpi).
2. In Thunderbird, open **Add-ons and Themes → Extensions**.
3. Open the gear menu, choose **Install Add-on From File**, and select the downloaded `.xpi`.
4. Open **Inbox Calendar** from Thunderbird’s Spaces toolbar.

After updating, close and reopen the Inbox Calendar tab. See [INSTALL.txt](INSTALL.txt) for more details.

## What you can do

- **Browse and filter email.** Switch between Month and Week, choose which mail folders to include, search by sender or subject, and filter for unread messages.
- **Open messages and see a full day’s mail.** Click a message to open it in Thunderbird. Click a date or **+ more** to see all matching messages for that day.
- **Manage messages in bulk.** Select messages across days and mark them read or unread, star or unstar them, archive them, or move them to Trash.
- **View calendars alongside mail.** Choose calendars independently of mail folders, hide past appointments, and open Thunderbird’s appointment editor from a day, event, or email.
- **Choose a theme.** Use System, Light, Dark, High contrast, or Dracula. The add-on remembers your choice.

## How arrival dates work

Inbox Calendar uses the first valid `Received` header timestamp and displays it in your local time zone. When the header is unavailable, it uses the sender’s `Date` header and marks the message with a dagger (†). The initial scan can take time for large folders.

## Privacy and permissions

The add-on uses Thunderbird APIs to read message headers, open mail, and carry out selected mail actions. Calendar integration uses Thunderbird’s full-access permission. Inbox Calendar stores view preferences locally, does not retain email content, and makes no external network requests of its own. Thunderbird may still fetch messages from your configured mail servers.

## Source and updates

The dependency-free source is in [`inbox-calendar/`](inbox-calendar/). To package it, ZIP the contents of that directory with `manifest.json` at the archive root, then give the archive an `.xpi` extension.

See the [1.5.0 update notes](UPDATE-1.5.txt) for bulk actions, themes, and message-opening improvements. The [1.4.0 update notes](UPDATE-1.4.txt) cover calendar selection and appointment actions.

To report a problem, [open an issue](https://github.com/raphaelpierpont/thunderbird-inbox-calendar/issues) with your Thunderbird version, operating system, and steps to reproduce it.
