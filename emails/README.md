# Emails

Every email MacroTracker sends, in one look: design E3 "Green hero" (approved 2026-12-28). A deep green header with a white headline and Milo sitting on the edge of a white card.

## What gets sent

| Email | When | Can be switched off |
|---|---|---|
| Sign-in code | Someone asks to sign in (`POST /api/auth/send-otp`). The code is in the subject, so it can be read from the notification. | No |
| Welcome | Once, at an account's very first sign-in (nothing stored for it yet). | No |
| Weekly report | Job `weekly-report`: Monday 8 AM in the user's time zone, about Monday to Sunday just gone. Only if they logged food on at least 2 days. | Yes, `weekly` |
| We miss you | Job `miss-you`: 6 to 9 PM, after 5 days with nothing logged. Only for people who logged at least 3 days, never after 30 quiet days, at most once every 30 days. | Yes, `nudges` |

The time zone comes from the user's phone (push registration); people without the Android app get `DEFAULT_TIME_ZONE` (Asia/Kolkata).

Sender: `"Milo from MacroTracker" <SMTP_FROM>`. Every email has a plain-text copy. The weekly report and We miss you carry one-click unsubscribe (`List-Unsubscribe` and `List-Unsubscribe-Post`, as Gmail and Yahoo require for bulk senders) and "Email settings · Unsubscribe" links in the footer.

## Settings

| Variable | |
|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | The mail server. Without `SMTP_HOST`, emails are written to the log (`[email:log] → ...`) instead of sent, so everything can be tried locally. |
| `PUBLIC_URL` | Site address used in links and pictures (default `https://macrostracker.iamsreehari.in`). |
| `EMAIL_LINK_SECRET` | Signs the email-settings links (optional; falls back to `JWT_SECRET`). Changing it breaks the links in emails already sent. |
| `PUSH_SCHEDULER=on` | Runs the jobs in the server, the same as the push reminders. |

## Who wants what

`<email>:email_prefs` in `kv_store`: `{ weekly, nudges }`, both on when missing. It is kept apart from the app's settings on purpose: the app saves its settings as a whole, so an unsubscribe stored there could be undone by a phone that had the old settings open. The app changes it in Settings → Notifications → Emails (reading the latest value first); the links in emails change it at:

- `GET /email/preferences?t=…`: both switches and Save.
- `GET /email/unsubscribe?t=…&k=weekly|nudges`: asks for one tap first, because link checkers open links on their own.
- `POST /email/unsubscribe?t=…&k=…`: the tap, and Gmail's one-click unsubscribe. Works at once.

`t` is a signed token for one address (`links.js`); it doesn't expire, so old emails keep working.

## Run a job by hand

```bash
node jobs/run.js weekly-report --dry-run --at 2026-12-28T03:00:00Z      # Monday 08:30 in India
node jobs/run.js weekly-report --user someone@example.com --dry-run     # any day: their last full week
node jobs/run.js miss-you --dry-run --at 2026-12-28T13:00:00Z
```

In production, as with the push jobs: `sudo docker exec -w /app macro-tracker-api node jobs/run.js weekly-report --dry-run`.

Skip reasons in the summary: `not-monday` (no time zone is at Monday morning, so nothing was looked at), `not-due`, `not-evening`, `unsubscribed`, `too-few-days`, `active`, `barely-used`, `long-gone`, `sent-recently`, `duplicate`, `demo`, `failed`.

## What was sent?

`email_log` has one document per email (sign-in codes are not kept), with `dedupeKey` unique, so a job that runs twice can't send twice. A failed send removes its entry, and the next run tries again.

```js
db.email_log.find({}, { _id: 0, userId: 1, kind: 1, status: 1, subject: 1, sentAt: 1 }).sort({ sentAt: -1 }).limit(10)
db.email_log.aggregate([{ $match: { sentAt: { $gte: new Date(Date.now() - 7 * 864e5) } } }, { $group: { _id: "$kind", n: { $sum: 1 } } }])
db.kv_store.find({ key: /:email_prefs$/ }, { _id: 0, key: 1, value: 1 })   // who switched what off
```

Deleting an account (Settings → Delete all data) also removes its `email_log` entries.

## Files

- `templates.js`: the look and the words. Tables with styles written inline, 600 px wide and full width on phones; pictures are PNGs (`views/brand/email/`, Gmail doesn't show SVG) and everything important is real text. Apple Mail and iOS get dark colours.
- `weekly.js`: the weekly report's numbers and Milo's one tip (the biggest gap first: protein, a skipped meal, water, going over; otherwise praise).
- `links.js`, `preferences.js`, `pages.js`: links, the user's choices, and the pages behind the links.
- `index.js`: sending, `email_log`, and the SMTP / log / memory transports.
- `../jobs/weekly-report.js`, `../jobs/miss-you.js`, `../jobs/email-helpers.js`: the two jobs.

The email jobs find users from their day logs (so people who only use the web app are included). That scans `kv_store` keys once per run, which is fine at today's size; with many thousands of users, keep a list of active users instead.

## Adding an email

Add a template to `templates.js` that returns `{ subject, preheader, html, text }` through `layout()`, then send it with a `dedupeKey` that names the moment (for example `streak:<email>:7`):

```js
await push.emails.send(email, push.emails.templates.myEmail({ ..., links: push.emails.links(email) }), { kind: 'streak', dedupeKey });
```

If it is not something the user asked for, add a switch to `preferences.js` and the app's Emails sheet, and to `OPTIONAL` in `index.js` for the unsubscribe headers.
