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

module.exports = { usersWithLogsOn, logsBetween, timeZoneOf, goalsOf, isDemo, hasFood };
