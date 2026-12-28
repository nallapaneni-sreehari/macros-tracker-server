/**
 * Water reminders on the user's interval (Settings: every 1 h, 1.5 h, 2 h or 3 h).
 * Run it every 15 min, like the other jobs; each reminder slot sends at most once.
 *
 * In the user's time zone, between 8 AM and 9 PM (WATER_WINDOW):
 *   - slots fall every N minutes after 8 AM: 9:00, 10:00 … for 1 h; 11:00, 14:00 … for 3 h
 *   - a slot is sent within 30 min of its time, never late (a run missed by a restart is skipped)
 *   - skipped when today's goal is reached, or the user is on pace for it
 *     (logged at least goal × share of the day gone): no nagging people who are drinking
 *   - skipped for users who stopped using the app, like meal reminders
 */

const { localNow, toMinutes, addDays } = require('../notifications/time');
const { WATER_WINDOW } = require('../notifications/preferences');

const LATE_MINUTES = 30;
const HISTORY_DAYS = 14;
const NEW_DEVICE_DAYS = 3;

/**
 * Whether a water reminder is due now. Pure, for tests.
 * @returns { slot: 'HH:MM' | null, reason }
 */
function dueWater({ every, minutes, intake, goal }) {
  if (!every) return { slot: null, reason: 'off' };
  const start = toMinutes(WATER_WINDOW.start);
  const end = toMinutes(WATER_WINDOW.end);
  const k = Math.floor((minutes - start) / every);
  const at = start + k * every;
  if (k < 1 || at > end) return { slot: null, reason: 'not-due' };
  if (minutes - at >= LATE_MINUTES) return { slot: null, reason: 'not-due' };
  if (intake >= goal) return { slot: null, reason: 'goal-met' };
  const pace = goal * Math.min(1, (minutes - start) / (end - start));
  if (intake >= pace) return { slot: null, reason: 'on-track' };
  const slot = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
  return { slot, reason: 'due' };
}

async function runWater({ ctx, now = new Date(), dryRun = false, onlyUser, logger = console } = {}) {
  const kv = ctx.db.collection('kv_store');
  const userIds = onlyUser ? [onlyUser] : await ctx.devices.activeUserIds();
  const skipped = {};
  const skip = (userId, reason) => { skipped[reason] = (skipped[reason] || 0) + 1; return { userId, status: reason }; };
  const jobs = [];
  const results = [];

  for (const userId of userIds) {
    const prefs = await ctx.prefs.forUser(userId);
    if (!prefs.enabled) { results.push(skip(userId, 'disabled')); continue; }
    if (!prefs.waterReminderEvery) { results.push(skip(userId, 'off')); continue; }
    const phones = await ctx.devices.forUser(userId);
    if (!phones.length) { results.push(skip(userId, 'no-devices')); continue; }
    const local = localNow(phones[0].timeZone, now);

    // Cheap check first: is a slot due at all right now?
    const pre = dueWater({ every: prefs.waterReminderEvery, minutes: local.minutes, intake: 0, goal: Infinity });
    if (!pre.slot) { results.push(skip(userId, pre.reason)); continue; }

    const from = `${userId}:daily_log_${addDays(local.date, -HISTORY_DAYS)}`;
    const to = `${userId}:daily_log_${local.date}`;
    const docs = await kv.find({ key: { $gte: from, $lte: to } }, { projection: { _id: 0, key: 1, value: 1 } }).toArray();
    const today = docs.find((d) => d.key === to)?.value;
    const intake = Number(today?.waterIntake) || 0;

    const active = docs.some((d) => Number(d.value?.waterIntake) > 0 || (d.value?.meals || []).some((m) => m?.items?.length));
    const newest = Math.max(...phones.map((d) => new Date(d.createdAt || 0).getTime()));
    if (!active && now.getTime() - newest > NEW_DEVICE_DAYS * 86400000) { results.push(skip(userId, 'inactive')); continue; }

    const { slot, reason } = dueWater({ every: prefs.waterReminderEvery, minutes: local.minutes, intake, goal: prefs.waterGoal });
    if (!slot) { results.push(skip(userId, reason)); continue; }

    const message = ctx.templates.water({ intake, goal: prefs.waterGoal, date: local.date, slot, everyMinutes: prefs.waterReminderEvery, userId });
    jobs.push({ userId, message, opts: { dedupeKey: `water:${local.date}:${slot}`, dailyCap: 0, localDate: local.date, prefs, devices: phones, now, dryRun } });
  }

  const sent = await ctx.notifier.notifyMany(jobs);
  sent.forEach((r) => { if (r.status !== 'sent' && r.status !== 'dry-run') skipped[r.status] = (skipped[r.status] || 0) + 1; });
  results.push(...sent);
  const summary = { job: 'water', at: now.toISOString(), users: userIds.length, sent: sent.filter((r) => r.status === 'sent').length, dryRun, skipped, results };
  if (summary.sent || dryRun) logger.log(`[jobs] water: ${summary.sent} sent, ${JSON.stringify(skipped)}`);
  return summary;
}

module.exports = { runWater, dueWater };
