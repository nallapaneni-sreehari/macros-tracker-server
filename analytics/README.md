# Analytics

A private dashboard at `/admin` that shows how people get from the landing page to logging food,
and who has gone quiet. The rest of the server does not depend on this folder.

## Setup

Set `ADMIN_PASSWORD` in the server's `.env` (`.env.production` for the VM). Without it, `/admin` is off.
`DEMO_EMAIL` (the store reviewers' account) is left out of every number.

`server.js` mounts it with:

```js
const analytics = createAnalytics({ getDb: () => db, jwtSecret: JWT_SECRET });
app.use(analytics.middleware); // before the routes
app.use(analytics.router);
```

The landing page loads `<script src="/analytics/beacon.js" defer>`.

## What is recorded

| Collection | Written by | What |
|---|---|---|
| `analytics_events` | `beacon.js` on the landing page | `visit`, `download` (APK link), `webapp` (web app link), with a random browser id. No cookies, no IP, no email. Kept 400 days. |
| `analytics_users` | `middleware` on `/api/*` | Per signed-in person: first and last seen, app opens (a 30-minute gap starts a new open), sign-ins, platform. |

The dashboard also reads the app's own `kv_store` (day logs), `push_devices` and `email_log`.
These fill in people who signed in before tracking started.

## Files

- `index.js`: routes. The public routes are `/analytics/*`. The private ones are `/admin` and `/admin/api/*`.
- `admin-auth.js`: the password form and the signed session cookie. Sessions last 30 days. 5 wrong tries lock that address for 15 minutes.
- `tracking.js`: records events and app activity.
- `report.js`: builds the totals, the groups (active ≤ 7 days, slipping 8–30, gone 30+, never logged food), the people list, the CSV and the per-person view.
- `public/`: the login page, the dashboard and the beacon.

## Notes

- Downloads cannot be matched to sign-ins, because installs are anonymous. "Downloaded, never signed in" is an estimate.
- Signing out clears the cookie in that browser. To end every session, change `ADMIN_PASSWORD`.
