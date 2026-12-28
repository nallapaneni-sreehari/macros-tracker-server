# Push notifications

Android push through Firebase Cloud Messaging (FCM). The phone registers its token and time zone with the server. Jobs in `../jobs` decide what to send and when.

## Setup (once)

1. In the [Firebase console](https://console.firebase.google.com), create a project (or use an existing one) and add an **Android app** with package name `in.iamsreehari.macrotracker`.
2. Download `google-services.json` and put it in `android/app/`. It is git-ignored. Rebuild the APK. The build then turns push on: it writes `native-config.json` with `{"push": true}`. Without the file the app never calls Firebase, so it cannot crash.
3. In **Project settings → Service accounts → Generate new private key**, download the JSON key. It is a secret: never commit it.
4. Give the key to the server in one of these ways:
   - `FCM_SERVICE_ACCOUNT_JSON=<base64 of the file>` in `.env`. This is the simplest option with docker-compose. On PowerShell, get the value with `[Convert]::ToBase64String([IO.File]::ReadAllBytes("key.json"))`.
   - `FCM_SERVICE_ACCOUNT_FILE=/path/to/key.json` if the file is mounted into the container.
5. `PUSH_SCHEDULER=on` in `.env` runs the jobs inside the API, every 15 minutes. Turn it on for one server only.
6. Optional: `DEFAULT_TIME_ZONE` (default `Asia/Kolkata`), used when a phone doesn't send a valid time zone.

Without credentials the server still runs, and messages are written to the log (`[push:log] …`) instead of being sent.

## What gets sent

| Job | When | Skipped when |
|---|---|---|
| `missed-meals` | From the user's reminder time (Breakfast 10:30, Lunch 14:30, Dinner 21:30, editable in Settings) for 2 hours | the meal has food, a later meal has food, nothing logged for 14 days (unless the phone is new), or 4 meal reminders were already sent today |
| `water` | Every 1, 1.5, 2 (default) or 3 hours, between 8 AM and 9 PM | the day's water goal is reached, or the user is on pace for it |

Each reminder is sent at most once (`dedupeKey` in `push_log`), even if jobs run twice or overlap. A tap opens Today. A meal reminder opens the log bar for that meal on that day.

## Run a job by hand

```
node jobs/run.js --list
node jobs/run.js missed-meals --dry-run                      # what would be sent now
node jobs/run.js water --user someone@example.com --dry-run
node jobs/run.js missed-meals --at 2026-12-28T05:15:00Z      # as if it were that time
```

Cron or a batch system can call `node jobs/run.js <job>` instead of using `PUSH_SCHEDULER`.

## Adding a notification

1. **Words:** add a function to `templates.js` that returns `{ category, title, body, tag, ttlSeconds, data: { type, route, ... } }`.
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
- `templates.js`: the wording of each notification
- `fcm.js`: the FCM HTTP v1 sender (service-account JWT, retries, dead-token detection)
- `notifier.js`: the shared rules, applied to each send
- `index.js`: wires everything together; also provides log and memory transports for development and tests
