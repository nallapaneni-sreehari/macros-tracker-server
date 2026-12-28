# Push notifications

Android push through Firebase Cloud Messaging (FCM). The phone registers its token and time zone with the server. Jobs in `../jobs` decide what to send and when.

## Setup (once)

1. In the [Firebase console](https://console.firebase.google.com), create a project (or use an existing one) and add an **Android app** with package name `in.iamsreehari.macrotracker`.
2. Download `google-services.json` and put it in `android/app/`. It is git-ignored. Rebuild the APK. The build then turns push on: it writes `native-config.json` with `{"push": true}`. Without the file the app never calls Firebase, so it cannot crash.
3. In **Project settings → Service accounts → Generate new private key**, download the JSON key. It is a secret: never commit it.
4. Give the key to the server in one of these ways:
   - `FCM_SERVICE_ACCOUNT_JSON=<base64 of the file>` in `.env`. This is the simplest option with docker-compose. On PowerShell, get the value with `[Convert]::ToBase64String([IO.File]::ReadAllBytes("key.json"))`.
   - `FCM_SERVICE_ACCOUNT_FILE=/path/to/key.json` if the file is mounted into the container.
5. `PUSH_SCHEDULER=on` runs the jobs inside the API, every 15 minutes. Turn it on for one server only. It goes in `.env.production` (production-only values that `deploy.ps1` puts on top of `.env`), not in `.env`. Otherwise a server started locally would also send real reminders.
6. Optional: `DEFAULT_TIME_ZONE` (default `Asia/Kolkata`), used when a phone doesn't send a valid time zone.

Without credentials the server still runs, and messages are written to the log (`[push:log] …`) instead of being sent.

## What gets sent

| Job | When | Skipped when |
|---|---|---|
| `missed-meals` | From the user's reminder time (Breakfast 10:30, Lunch 14:30, Dinner 21:30, editable in Settings) for 2 hours | the meal has food, a later meal has food, nothing logged for 14 days (unless the phone is new), or 4 meal reminders were already sent today |
| `water` | Every 1, 1.5, 2 (default) or 3 hours, between 8 AM and 9 PM | the day's water goal is reached, or the user is on pace for it |
| `weekly-report` (email) | Monday 8 AM in the user's time zone, about Monday to Sunday just gone | fewer than 2 days with food that week, or the weekly email is switched off |
| `miss-you` (email) | 6 to 9 PM: up to 4 emails per quiet spell, after 5 quiet days, then 9, 16 and 30 days apart | logged food or water in the last 5 days, the next email's gap not reached, all 4 already sent this spell, or switched off |

The email jobs and everything else about email are described in [../emails/README.md](../emails/README.md).

Each reminder is sent at most once (`dedupeKey` in `push_log`), even if jobs run twice or overlap. A tap opens Today. A meal reminder opens the log bar for that meal on that day.

## Run a job by hand

```
node jobs/run.js --list
node jobs/run.js missed-meals --dry-run                      # what would be sent now
node jobs/run.js water --user someone@example.com --dry-run
node jobs/run.js missed-meals --at 2026-12-28T05:15:00Z      # as if it were that time
```

Cron or a batch system can call `node jobs/run.js <job>` instead of using `PUSH_SCHEDULER`.

## Production: job status and debugging

Production runs in Docker on the VM: the API is `macro-tracker-api` and its database is `macro-tracker-mongo`. Sign in to the VM first. `deploy.ps1` uses the same key and server:

```powershell
ssh -i $env:USERPROFILE\.ssh\id_ed25519_deploy $env:DEPLOY_SERVER
```

Run everything below on the VM.

### Are the jobs running?

```bash
sudo docker logs macro-tracker-api 2>&1 | grep -E '\[jobs\]|\[push\]' | tail -20   # recent
sudo docker logs -f macro-tracker-api 2>&1 | grep -E '\[jobs\]|\[push\]'           # live
```

| Log line | Meaning |
|---|---|
| `[push] FCM ready for project …` | The Firebase key loaded. Notifications really go out. |
| `[push] FCM not configured …` / `FCM credentials unusable …` | No working key: messages are only logged. Check `FCM_SERVICE_ACCOUNT_JSON` in `.env`. |
| `[jobs] water every 15 min, first in 76s` | The scheduler started (printed once at startup). If this line is missing, `PUSH_SCHEDULER` isn't `on`. |
| `[jobs] water: 2 sent, {"on-track":3}` | A run that sent something, with skip counts. **A run that sends nothing writes no line.** |
| `[jobs] water still running, skipping this turn` | The previous run took more than 15 minutes. |
| `[jobs] water failed: …` | The run crashed. The stack trace follows. |
| `[push] someone@…: will retry (…)` | Firebase was unavailable. The next run tries again. |

### What would a job do right now, and why?

A dry run decides everything but sends nothing:

```bash
sudo docker exec -w /app macro-tracker-api node jobs/run.js missed-meals --dry-run
sudo docker exec -w /app macro-tracker-api node jobs/run.js water --dry-run --user someone@example.com
sudo docker exec -w /app macro-tracker-api node jobs/run.js water --dry-run --at 2026-12-28T04:35:00Z   # as if at that time (UTC)
```

The JSON lists every user with a `status`:

| Status | Meaning |
|---|---|
| `dry-run` | It would send now (in a real run: `sent`). |
| `disabled` | The user turned reminders off. |
| `off` | Water reminders are set to Off. |
| `no-devices` | No phone registered for this account. |
| `not-due` | Not the time for any reminder (meal window, water slot or the 8 AM to 9 PM day). |
| `logged` / `moved-on` | The meal has food, or a later meal already does. |
| `goal-met` / `on-track` | Water goal reached, or the user is drinking at the expected pace. |
| `inactive` | Nothing logged for 14 days, and the phone is older than 3 days. |
| `duplicate` | Already sent (same day and meal, or same water slot). |
| `capped` | 4 meal reminders already sent today. |
| `failed` | Firebase refused or was unavailable; `retry: true` means the next run tries again. |

Without `--dry-run` the job really sends. That is safe: anything already sent is skipped as `duplicate`.

### What was sent?

Every notification is stored in `push_log` for 60 days, and phones are in `push_devices`:

```bash
sudo docker exec -it macro-tracker-mongo mongosh macro_tracker
```
```js
// last 10 sent, newest first
db.push_log.find({}, { _id: 0, userId: 1, category: 1, status: 1, title: 1, delivered: 1, error: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(10)
// totals for the last 24 h by kind and outcome
db.push_log.aggregate([{ $match: { createdAt: { $gte: new Date(Date.now() - 864e5) } } }, { $group: { _id: { category: "$category", status: "$status" }, n: { $sum: 1 } } }])
// one user's history
db.push_log.find({ userId: "someone@example.com" }).sort({ createdAt: -1 }).limit(10)
// registered phones (tokens hidden)
db.push_devices.find({}, { token: 0, _id: 0 }).sort({ lastSeenAt: -1 })
```

`status: "sent"` with `delivered: 1` means Firebase accepted the message for the phone. `failed` entries have an `error`.

### "I didn't get a notification"

1. **Is the phone registered?** Check `db.push_devices.find({ userId: "…" }, { token: 0 })`. If nothing is there:
   - The app hasn't been opened since signing in, or the user declined notification permission. Settings → Reminders shows "Blocked" in that case.
   - Or the APK was built without `google-services.json`; Settings then says reminders arrive in the Android app.
   - Opening the app registers the phone again.
2. **Should something have been sent?** Dry-run the job with `--user` (and `--at` for a past time) and read that user's `status`.
3. **Was it sent?** Check that user's `push_log` entries.
   - `sent` + `delivered: 1`: the problem is on the phone. Check whether Android notifications or the "Reminders" channel are off for MacroTracker, or battery saving is on. If the app was open, the message appears as a banner inside the app instead.
   - `failed`: read `error`.
4. **Test the whole chain** from the phone: Settings → Reminders → *Send a test notification*. This ignores the on/off switch and the daily cap.

A phone that Firebase reports as uninstalled (`UNREGISTERED`) is removed from `push_devices` automatically. Reinstalling the app and opening it registers it again.

### Pause reminders

Set `PUSH_SCHEDULER=off` in `.env.production` and run `deploy.ps1`. Registration, the test button and the rest of the app keep working.

## Adding a notification

1. **Words:** add a function to `templates.js` that returns `{ category, title, body, tag, ttlSeconds, data: { type, route, ... } }`.
   Add `imageUrl: miloImage('<mood>')` to show Milo as the notification's picture (`happy`, `hungry`, `thirsty` or `proud`; the PNGs are in `views/brand/`, and `PUBLIC_URL` changes the site address they load from).
2. **Who and when:** add `jobs/<name>.js`. Loop over `ctx.devices.activeUserIds()`, read `ctx.prefs.forUser(id)`, and use `localNow(phone.timeZone)` for the user's local time. Build `{ userId, message, opts: { dedupeKey } }` for each user and pass the list to `ctx.notifier.notifyMany(...)`.
3. **Register it** in `jobs/index.js` with `everyMinutes`.

The notifier applies the shared rules (notifications switched on, no repeats, daily cap per `capCategory`), sends to every phone the user has, and removes phones that were uninstalled. To send from anywhere else (an API route, a one-off script):

```js
const push = createNotifications(db);
await push.notifier.notifyUser(email, push.templates.water({ ... }), { dedupeKey: 'water:2026-12-28:09:00' });
```

## Files

- `time.js`: local date and time in a time zone
- `preferences.js`: a user's choices, read from their app settings (`remindersEnabled`, which is on unless turned off, `mealReminders`, `waterReminderEvery`, which defaults to every 2 h, and `waterGoal`)
- `devices.js`: the `push_devices` collection, one document per phone token
- `delivery-log.js`: the `push_log` collection, used for no-repeat claims and daily counts; entries expire after 60 days
- `templates.js`: the wording of each notification, and which Milo picture it shows
- `fcm.js`: the FCM HTTP v1 sender (service-account JWT, retries, dead-token detection)
- `notifier.js`: the shared rules, applied to each send
- `index.js`: wires everything together; also provides log and memory transports for development and tests
