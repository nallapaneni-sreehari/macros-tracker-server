/**
 * The weekly report email, Monday morning in each user's time zone, about Monday to Sunday
 * just gone. Runs every 15 minutes; a user is due from 08:00 to 12:00 their Monday (later
 * than 8 only if the server was down), and email_log makes sure it goes once per week.
 * Only for users who logged food on at least 2 days that week and kept it switched on.
 */

const { localNow, addDays } = require('../notifications/time');
const { weekReport } = require('../emails/weekly');
const { usersWithLogsOn, logsBetween, timeZoneOf, goalsOf, isDemo } = require('./email-helpers');

const FROM_MINUTES = 8 * 60;
const UNTIL_MINUTES = 12 * 60;

/** Is it Monday 08:00–12:00 anywhere (UTC+14 to UTC−12)? = Sunday 18:00 to Tuesday 00:00 UTC. */
function mondayMorningSomewhere(now) {
  const day = now.getUTCDay();
  const h = now.getUTCHours();
  return (day === 0 && h >= 18) || day === 1;
}

async function runWeeklyReport({ ctx, now = new Date(), dryRun = false, onlyUser, logger = console } = {}) {
  const summary = { job: 'weekly-report', at: now.toISOString(), users: 0, sent: 0, dryRun, skipped: {}, results: [] };
  const skip = (userId, reason) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; summary.results.push({ userId, status: reason }); };
  if (!onlyUser && !mondayMorningSomewhere(now)) { summary.skipped['not-monday'] = 1; return summary; }

  const kv = ctx.db.collection('kv_store');
  // The week just gone, in any time zone: the 9 UTC dates before today cover it.
  const utcToday = now.toISOString().slice(0, 10);
  const dates = Array.from({ length: 9 }, (_, i) => addDays(utcToday, -1 - i));
  const userIds = onlyUser ? [onlyUser] : [...(await usersWithLogsOn(kv, dates))];
  summary.users = userIds.length;

  for (const userId of userIds) {
    if (isDemo(userId)) { skip(userId, 'demo'); continue; }
    const local = localNow(await timeZoneOf(ctx, userId), now);
    if (!onlyUser && (local.weekday !== 'Mon' || local.minutes < FROM_MINUTES || local.minutes >= UNTIL_MINUTES)) { skip(userId, 'not-due'); continue; }
    // Monday of the week just gone (with --user on another day: the last full week).
    const back = { Mon: 7, Tue: 8, Wed: 9, Thu: 10, Fri: 11, Sat: 12, Sun: 13 }[local.weekday];
    const weekStart = addDays(local.date, -back);

    const wants = await ctx.emails.prefs.forUser(userId);
    if (!wants.weekly) { skip(userId, 'unsubscribed'); continue; }

    const [logs, goals, prefs] = await Promise.all([
      logsBetween(kv, userId, addDays(weekStart, -7), addDays(weekStart, 6)),
      goalsOf(kv, userId),
      ctx.prefs.forUser(userId),
    ]);
    const r = weekReport({ weekStart, logs, goals, waterGoal: prefs.waterGoal });
    if (!r) { skip(userId, 'too-few-days'); continue; }

    const message = ctx.emails.templates.weekly({ r, links: ctx.emails.links(userId) });
    const res = await ctx.emails.send(userId, message, { kind: 'weekly', dedupeKey: `weekly:${userId}:${weekStart}`, dryRun });
    if (res.status === 'sent') summary.sent++;
    else if (res.status !== 'dry-run') summary.skipped[res.status] = (summary.skipped[res.status] || 0) + 1;
    summary.results.push({ userId, status: res.status, week: weekStart, subject: message.subject });
  }
  if (summary.sent || dryRun) logger.log(`[jobs] weekly-report: ${summary.sent} sent, ${JSON.stringify(summary.skipped)}`);
  return summary;
}

module.exports = { runWeeklyReport, mondayMorningSomewhere };
