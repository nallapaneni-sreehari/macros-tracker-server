/**
 * Shared by the email jobs: who logged food on which days, where they are, their goals.
 * Email jobs reach everyone who uses the app, with a phone or only on the web, so users
 * come from their day logs rather than from push_devices.
 */

const { safeTimeZone, DEFAULT_TIME_ZONE } = require('../notifications/time');

const LOG_PREFIX = 'daily_log_';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Users with a day log on any of these dates (logs with no food still count here; callers
 * check). One query; it scans the keys, which is fine at today's size (see emails/README.md).
 * → Set of user ids
 */
async function usersWithLogsOn(kv, dates) {
  if (!dates.length) return new Set();
  const re = new RegExp(`:${LOG_PREFIX}(${dates.map((d) => d.replace(/-/g, '\\-')).join('|')})$`);
  const docs = await kv.find({ key: { $regex: re } }, { projection: { _id: 0, key: 1 } }).toArray();
  return new Set(docs.map((d) => d.key.slice(0, d.key.indexOf(`:${LOG_PREFIX}`))).filter((u) => EMAIL_RE.test(u)));
}

/** Everyone with an account: anyone with something stored (keys are "<email>:<name>"). */
async function allUserIds(kv) {
  const docs = await kv.find({}, { projection: { _id: 0, key: 1 } }).toArray();
  const ids = new Set();
  docs.forEach((d) => {
    const u = String(d.key || '').slice(0, String(d.key || '').indexOf(':'));
    if (EMAIL_RE.test(u)) ids.add(u.toLowerCase());
  });
  return ids;
}

const hasWater = (log) => Number(log?.waterIntake) > 0;

/**
 * When the user last did anything: the latest day with food or water logged.
 * → { lastActive: 'YYYY-MM-DD' | null, everFood: bool, firstSeen: 'YYYY-MM-DD' }
 * firstSeen is when their first value was stored (the sign-up, near enough).
 */
async function activityOf(kv, userId) {
  const prefix = `${userId}:${LOG_PREFIX}`;
  const logs = await kv
    .find({ key: { $gte: prefix, $lt: `${prefix}\uffff` } }, { projection: { _id: 0, key: 1, value: 1 } })
    .sort({ key: -1 })
    .limit(2000)
    .toArray();
  let lastActive = null;
  let everFood = false;
  for (const d of logs) {
    const food = hasFood(d.value);
    if (!lastActive && (food || hasWater(d.value))) lastActive = d.key.slice(prefix.length);
    if (food) { everFood = true; if (lastActive) break; }
  }
  const esc = `${userId}:`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = await kv.find({ key: { $regex: `^${esc}` } }, { projection: { _id: 1 } }).sort({ _id: 1 }).limit(1).next();
  const firstSeen = first ? first._id.getTimestamp().toISOString().slice(0, 10) : null;
  return { lastActive, everFood, firstSeen };
}

/** One user's day logs from `from` to `to` (inclusive) → { date: log } */
async function logsBetween(kv, userId, from, to) {
  const prefix = `${userId}:${LOG_PREFIX}`;
  const docs = await kv.find({ key: { $gte: prefix + from, $lte: prefix + to } }, { projection: { _id: 0, key: 1, value: 1 } }).toArray();
  const out = {};
  docs.forEach((d) => { if (d.value) out[d.key.slice(prefix.length)] = d.value; });
  return out;
}

/** The user's time zone: from their most recent phone, else the server default. */
async function timeZoneOf(ctx, userId) {
  const phones = await ctx.devices.forUser(userId);
  return phones.length ? safeTimeZone(phones[0].timeZone) : DEFAULT_TIME_ZONE;
}

async function goalsOf(kv, userId) {
  const doc = await kv.findOne({ key: `${userId}:macro_goals` }, { projection: { _id: 0, value: 1 } });
  return doc?.value || {};
}

/** The reviewers' demo account never gets emails. */
function isDemo(userId, env = process.env) {
  const demo = (env.DEMO_EMAIL || '').trim().toLowerCase();
  return !!demo && userId === demo;
}

const hasFood = (log) => (log?.meals || []).some((m) => Array.isArray(m?.items) && m.items.length);

module.exports = { usersWithLogsOn, allUserIds, activityOf, logsBetween, timeZoneOf, goalsOf, isDemo, hasFood };
