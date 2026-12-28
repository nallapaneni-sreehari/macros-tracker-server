/**
 * "We miss you" email: after QUIET_DAYS days with no food logged, in the evening of the
 * user's time zone (18:00–21:00). Gentle and rare:
 *   - only people who really used the app (food on at least MIN_ACTIVE_DAYS days before)
 *   - not after LONG_GONE_DAYS of silence (they've moved on; we stop)
 *   - at most once every GAP_DAYS days, and never twice for the same quiet spell
 *   - not if they switched it off (email_prefs.nudges)
 * Runs every hour.
 */

const { localNow, addDays } = require('../notifications/time');
const { usersWithLogsOn, logsBetween, timeZoneOf, goalsOf, isDemo, hasFood } = require('./email-helpers');

const QUIET_DAYS = 5;
const LONG_GONE_DAYS = 30;
const MIN_ACTIVE_DAYS = 3;
const GAP_DAYS = 30;
const FROM_MINUTES = 18 * 60;
const UNTIL_MINUTES = 21 * 60;

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * Whether to send, from the user's logs (pure, for tests).
 * @returns { send, reason, quietDays, lastLogged }
 */
function missYouDue({ logs, today, lastSentAt, now }) {
  const withFood = Object.keys(logs).filter((d) => d <= today && hasFood(logs[d])).sort();
  if (!withFood.length) return { send: false, reason: 'never-logged' };
  const lastLogged = withFood[withFood.length - 1];
  const quietDays = daysBetween(lastLogged, today);
  if (quietDays < QUIET_DAYS) return { send: false, reason: 'active', quietDays, lastLogged };
  if (quietDays > LONG_GONE_DAYS) return { send: false, reason: 'long-gone', quietDays, lastLogged };
  if (withFood.length < MIN_ACTIVE_DAYS) return { send: false, reason: 'barely-used', quietDays, lastLogged };
  if (lastSentAt && now - new Date(lastSentAt).getTime() < GAP_DAYS * 86400000) return { send: false, reason: 'sent-recently', quietDays, lastLogged };
  return { send: true, reason: 'due', quietDays, lastLogged };
}

async function runMissYou({ ctx, now = new Date(), dryRun = false, onlyUser, logger = console } = {}) {
  const summary = { job: 'miss-you', at: now.toISOString(), users: 0, sent: 0, dryRun, skipped: {}, results: [] };
  const skip = (userId, reason) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; summary.results.push({ userId, status: reason }); };
  const kv = ctx.db.collection('kv_store');

  // People who logged something 5 to 31 days ago (UTC dates, a day wider each side for time zones).
  const utcToday = now.toISOString().slice(0, 10);
  const dates = Array.from({ length: LONG_GONE_DAYS - QUIET_DAYS + 3 }, (_, i) => addDays(utcToday, -(QUIET_DAYS - 1) - i));
  const userIds = onlyUser ? [onlyUser] : [...(await usersWithLogsOn(kv, dates))];
  summary.users = userIds.length;

  for (const userId of userIds) {
    if (isDemo(userId)) { skip(userId, 'demo'); continue; }
    const local = localNow(await timeZoneOf(ctx, userId), now);
    if (!onlyUser && (local.minutes < FROM_MINUTES || local.minutes >= UNTIL_MINUTES)) { skip(userId, 'not-evening'); continue; }
    const wants = await ctx.emails.prefs.forUser(userId);
    if (!wants.nudges) { skip(userId, 'unsubscribed'); continue; }

    const logs = await logsBetween(kv, userId, addDays(local.date, -(LONG_GONE_DAYS + 30)), local.date);
    const due = missYouDue({ logs, today: local.date, lastSentAt: await ctx.emails.lastSent(userId, 'miss-you'), now: now.getTime() });
    if (!due.send) { skip(userId, due.reason); continue; }

    const [goals, prefs] = await Promise.all([goalsOf(kv, userId), ctx.prefs.forUser(userId)]);
    const message = ctx.emails.templates.missYou({ name: prefs.name, days: due.quietDays, goals, links: ctx.emails.links(userId) });
    const res = await ctx.emails.send(userId, message, { kind: 'miss-you', dedupeKey: `miss-you:${userId}:${due.lastLogged}`, dryRun });
    if (res.status === 'sent') summary.sent++;
    else if (res.status !== 'dry-run') summary.skipped[res.status] = (summary.skipped[res.status] || 0) + 1;
    summary.results.push({ userId, status: res.status, quietDays: due.quietDays, subject: message.subject });
  }
  if (summary.sent || dryRun) logger.log(`[jobs] miss-you: ${summary.sent} sent, ${JSON.stringify(summary.skipped)}`);
  return summary;
}

module.exports = { runMissYou, missYouDue, QUIET_DAYS, LONG_GONE_DAYS };
