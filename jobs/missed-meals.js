/**
 * Missed-meal reminders. Safe to run as often as you like (every 15 min is the plan):
 * each user gets at most one reminder per meal per day.
 *
 * For every user with a phone and notifications on, in their own time zone:
 *   - a meal is "due" from its reminder time (Settings, e.g. Breakfast 10:30) for WINDOW minutes;
 *     after that the moment has passed and we stay silent
 *   - skip it if the meal has food, or a later main meal has food (they've moved on)
 *   - skip users who stopped using the app (nothing logged in 14 days), unless they
 *     only just installed it
 *   - mention what they usually have at that meal, so logging it is quick
 */

const { localNow, toMinutes, addDays } = require('../notifications/time');

const WINDOW_MINUTES = 120;
const HISTORY_DAYS = 14;
const NEW_DEVICE_DAYS = 3;
const MEAL_ORDER = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const MAIN_MEALS = new Set(['Breakfast', 'Lunch', 'Dinner']);

const hasFood = (meal) => Array.isArray(meal?.items) && meal.items.length > 0;

/** Foods the user most often has at this meal, most frequent first. */
function usualFoods(logs, meal, limit = 2) {
  const counts = new Map();
  logs.forEach((log) => {
    (log?.meals || []).filter((m) => m?.name === meal).forEach((m) => {
      const seen = new Set();
      (m.items || []).forEach((i) => {
        const name = String(i?.name || '').trim();
        const k = name.toLowerCase();
        if (!name || name.length > 32 || seen.has(k)) return;
        seen.add(k);
        const c = counts.get(k) || { name, n: 0 };
        c.n++;
        counts.set(k, c);
      });
    });
  });
  return [...counts.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, limit).map((c) => c.name);
}

/**
 * Which meal (if any) to remind about right now. Pure, for tests.
 * @returns { meal, reason } — meal null when there's nothing to send
 */
function dueMeal({ prefs, today, minutes }) {
  const meals = today?.meals || [];
  const filled = new Set(meals.filter(hasFood).map((m) => m.name));
  const tracked = MEAL_ORDER.filter((m) => prefs.meals.includes(m)).concat(prefs.meals.filter((m) => !MEAL_ORDER.includes(m)));
  const due = tracked
    .map((meal) => ({ meal, at: toMinutes(prefs.mealReminders[meal]) }))
    .filter((x) => x.at !== null && minutes >= x.at && minutes < x.at + WINDOW_MINUTES);
  if (!due.length) return { meal: null, reason: 'not-due' };
  // The latest one that is due; earlier ones had their own window.
  const { meal } = due.sort((a, b) => b.at - a.at)[0];
  if (filled.has(meal)) return { meal: null, reason: 'logged' };
  const later = MEAL_ORDER.slice(MEAL_ORDER.indexOf(meal) + 1).filter((m) => MAIN_MEALS.has(m));
  if (MEAL_ORDER.includes(meal) && later.some((m) => filled.has(m))) return { meal: null, reason: 'moved-on' };
  return { meal, reason: 'due' };
}

/**
 * @param ctx      createNotifications(db)
 * @param now      a Date (tests and --at pass one)
 * @param dryRun   decide but don't send
 * @param onlyUser limit to one email
 * @returns summary { users, sent, skipped: { reason: count }, results }
 */
async function runMissedMeals({ ctx, now = new Date(), dryRun = false, onlyUser, logger = console } = {}) {
  const kv = ctx.db.collection('kv_store');
  const userIds = onlyUser ? [onlyUser] : await ctx.devices.activeUserIds();
  const skipped = {};
  const skip = (userId, reason) => { skipped[reason] = (skipped[reason] || 0) + 1; return { userId, status: reason }; };
  const jobs = [];
  const results = [];

  for (const userId of userIds) {
    const prefs = await ctx.prefs.forUser(userId);
    if (!prefs.enabled) { results.push(skip(userId, 'disabled')); continue; }
    const phones = await ctx.devices.forUser(userId);
    if (!phones.length) { results.push(skip(userId, 'no-devices')); continue; }
    const local = localNow(phones[0].timeZone, now);

    const from = `${userId}:daily_log_${addDays(local.date, -HISTORY_DAYS)}`;
    const to = `${userId}:daily_log_${local.date}`;
    const docs = await kv.find({ key: { $gte: from, $lte: to } }, { projection: { _id: 0, key: 1, value: 1 } }).toArray();
    const today = docs.find((d) => d.key === to)?.value;
    const past = docs.filter((d) => d.key !== to).map((d) => d.value);

    const { meal, reason } = dueMeal({ prefs, today, minutes: local.minutes });
    if (!meal) { results.push(skip(userId, reason)); continue; }

    const activeRecently = past.some((l) => (l?.meals || []).some(hasFood)) || (today?.meals || []).some(hasFood);
    const newest = Math.max(...phones.map((d) => new Date(d.createdAt || 0).getTime()));
    if (!activeRecently && now.getTime() - newest > NEW_DEVICE_DAYS * 86400000) { results.push(skip(userId, 'inactive')); continue; }

    const message = ctx.templates.missedMeal({ meal, name: prefs.name, usual: usualFoods(past, meal), date: local.date, userId });
    jobs.push({ userId, message, opts: { dedupeKey: `missed-meal:${local.date}:${meal}`, capCategory: 'missed-meal', localDate: local.date, prefs, devices: phones, now, dryRun } });
  }

  const sent = await ctx.notifier.notifyMany(jobs);
  sent.forEach((r) => { if (r.status !== 'sent' && r.status !== 'dry-run') skipped[r.status] = (skipped[r.status] || 0) + 1; });
  results.push(...sent.map((r, i) => ({ ...r, meal: jobs[i].message.data.meal })));
  const summary = { job: 'missed-meals', at: now.toISOString(), users: userIds.length, sent: sent.filter((r) => r.status === 'sent').length, dryRun, skipped, results };
  if (summary.sent || dryRun) logger.log(`[jobs] missed-meals: ${summary.sent} sent, ${JSON.stringify(skipped)}`);
  return summary;
}

module.exports = { runMissedMeals, dueMeal, usualFoods, WINDOW_MINUTES };
