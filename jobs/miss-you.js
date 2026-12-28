/**
 * "We miss you": a short win-back series for anyone who has gone quiet, in the evening of
 * their time zone (18:00–21:00). Runs every hour.
 *
 * Quiet = no food and no water logged for at least QUIET_DAYS days (people who signed up and
 * never logged anything count from the day they signed up). A quiet spell gets at most
 * SERIES.length emails, each at least its gap after the one before:
 *   1  after 5 quiet days            "It's been N days" / "It's been a while" / "Your first meal is waiting"
 *   2  9 days later  (≈ day 14)      "One meal is enough" / "Not sure where to start?"
 *   3  16 days later (≈ day 30)      "Your goals are still here" / "Want me to suggest a meal?"
 *   4  30 days later (≈ day 60)      "Should I stop writing?": Milo's last note
 * Then nothing more until they log again, which ends the spell; a later spell starts over.
 * Someone already quiet for months when this started simply gets email 1 first.
 * The words follow the person: never logged food → "let's log your first meal";
 * quiet for over LONG_DAYS → "it's been a while" (no big day counts).
 * Never sent to people who switched it off (email_prefs.nudges) or the demo account.
 */

const { localNow } = require('../notifications/time');
const { allUserIds, activityOf, timeZoneOf, goalsOf, isDemo } = require('./email-helpers');

const QUIET_DAYS = 5;
const LONG_DAYS = 30;
/** Minimum days after the previous email in the same spell (the first: after QUIET_DAYS). */
const SERIES = [0, 9, 16, 30];
const FROM_MINUTES = 18 * 60;
const UNTIL_MINUTES = 21 * 60;

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * Whether to send, and which email (pure, for tests).
 * @param activity  { lastActive, everFood, firstSeen } from activityOf()
 * @param sent      emails already sent in this spell: [{ sentAt }], oldest first
 * @returns { send, reason, spell, stage, quietDays, variant: 'first-meal' | 'long' | 'recent', last }
 */
function missYouDue({ activity, today, sent = [], now }) {
  const since = activity.lastActive || activity.firstSeen;
  if (!since) return { send: false, reason: 'unknown' };
  const spell = activity.lastActive ? since : `signup-${since}`;
  const quietDays = daysBetween(since, today);
  if (quietDays < QUIET_DAYS) return { send: false, reason: 'active', spell, quietDays };
  if (sent.length >= SERIES.length) return { send: false, reason: 'series-done', spell, quietDays };
  const prev = sent[sent.length - 1];
  if (prev && now - new Date(prev.sentAt).getTime() < SERIES[sent.length] * 86400000) {
    return { send: false, reason: 'waiting', spell, quietDays };
  }
  const stage = sent.length + 1;
  const variant = !activity.everFood ? 'first-meal' : quietDays > LONG_DAYS ? 'long' : 'recent';
  return { send: true, reason: 'due', spell, stage, quietDays, variant, last: stage === SERIES.length };
}

async function runMissYou({ ctx, now = new Date(), dryRun = false, onlyUser, logger = console } = {}) {
  const summary = { job: 'miss-you', at: now.toISOString(), users: 0, sent: 0, dryRun, skipped: {}, results: [] };
  const skip = (userId, reason, extra = {}) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; summary.results.push({ userId, status: reason, ...extra }); };
  const kv = ctx.db.collection('kv_store');
  const userIds = onlyUser ? [onlyUser] : [...(await allUserIds(kv))];
  summary.users = userIds.length;

  for (const userId of userIds) {
    if (isDemo(userId)) { skip(userId, 'demo'); continue; }
    const local = localNow(await timeZoneOf(ctx, userId), now);
    if (!onlyUser && (local.minutes < FROM_MINUTES || local.minutes >= UNTIL_MINUTES)) { skip(userId, 'not-evening'); continue; }
    const wants = await ctx.emails.prefs.forUser(userId);
    if (!wants.nudges) { skip(userId, 'unsubscribed'); continue; }

    const activity = await activityOf(kv, userId);
    const spellOf = activity.lastActive || (activity.firstSeen ? `signup-${activity.firstSeen}` : null);
    const sent = spellOf ? await ctx.emails.sentInSpell(userId, 'miss-you', spellOf) : [];
    const due = missYouDue({ activity, today: local.date, sent, now: now.getTime() });
    if (!due.send) { skip(userId, due.reason, { quietDays: due.quietDays }); continue; }

    const [goals, prefs] = await Promise.all([goalsOf(kv, userId), ctx.prefs.forUser(userId)]);
    const message = ctx.emails.templates.missYou({
      name: prefs.name, days: due.quietDays, goals, variant: due.variant, stage: due.stage, links: ctx.emails.links(userId),
    });
    const res = await ctx.emails.send(userId, message, {
      kind: 'miss-you', dedupeKey: `miss-you:${userId}:${due.spell}:${due.stage}`, meta: { spell: due.spell, stage: due.stage }, dryRun,
    });
    if (res.status === 'sent') summary.sent++;
    else if (res.status !== 'dry-run') summary.skipped[res.status] = (summary.skipped[res.status] || 0) + 1;
    summary.results.push({ userId, status: res.status, quietDays: due.quietDays, stage: due.stage, variant: due.variant, subject: message.subject });
  }
  if (summary.sent || dryRun) logger.log(`[jobs] miss-you: ${summary.sent} sent, ${JSON.stringify(summary.skipped)}`);
  return summary;
}

module.exports = { runMissYou, missYouDue, QUIET_DAYS, LONG_DAYS, SERIES };
