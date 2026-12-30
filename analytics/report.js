/**
 * The dashboard's numbers. One row per person who ever signed in, joined from:
 *   analytics_users   first and last activity, app opens, platform (recorded from now on)
 *   push_devices      when their phone registered and was last seen (fills in the past)
 *   email_log         when their welcome email went out (≈ first sign-in, fills in the past)
 *   kv_store          their day logs: days with food, meals, first and last food day
 * The joined list is cached for a minute; the app has hundreds of people, not millions.
 */
const { daySummary } = require('../lib/day-summary');
const { EVENTS, USERS } = require('./tracking');

const DAY = 86400000;
const CACHE_MS = 60 * 1000;
const LOG_KEY = /^([^:]+):daily_log_(\d{4}-\d{2}-\d{2})$/;
const SEGMENTS = ['all', 'active', 'slipping', 'gone', 'never'];

function createReport({ getDb, excluded = new Set() }) {
  let cache = null; // { at, people }

  async function everyone() {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache.people;
    const people = await loadPeople(getDb(), excluded);
    cache = { at: Date.now(), people };
    return people;
  }

  async function summary(rangeDays) {
    const db = getDb();
    const now = Date.now();
    const since = rangeDays ? new Date(now - rangeDays * DAY) : null;
    const people = await everyone();
    const [events, firstEvent] = await Promise.all([
      db.collection(EVENTS).aggregate([
        { $match: since ? { at: { $gte: since } } : {} },
        { $group: { _id: { type: '$type', vid: '$vid' } } },
        { $group: { _id: '$_id.type', people: { $sum: 1 } } },
      ]).toArray(),
      db.collection(EVENTS).find({}, { projection: { at: 1 } }).sort({ at: 1 }).limit(1).next(),
    ]);
    const unique = Object.fromEntries(events.map((e) => [e._id, e.people]));
    const sinceDay = since ? since.toISOString().slice(0, 10) : '';
    const signedIn = people.filter((p) => !since || (p.firstSeen && p.firstSeen >= since)).length;

    return {
      rangeDays,
      trackingSince: firstEvent ? firstEvent.at : null,
      funnel: {
        visits: unique.visit || 0,
        downloads: unique.download || 0,
        webApp: unique.webapp || 0,
        signedIn,
        loggedFood: people.filter((p) => p.lastFoodDay && p.lastFoodDay >= sinceDay).length,
        active7: people.filter((p) => p.status === 'active').length,
      },
      // Installs are anonymous, so this is visitors who clicked download or web app minus new sign-ins.
      downloadedNotSignedInEstimate: Math.max(0, (unique.download || 0) + (unique.webapp || 0) - signedIn),
      segments: Object.fromEntries(SEGMENTS.map((s) => [s, inSegment(people, s).length])),
    };
  }

  async function people({ segment = 'all', q = '', offset = 0, limit = 50 } = {}) {
    const rows = filtered(await everyone(), segment, q);
    const start = Math.max(0, parseInt(offset, 10) || 0);
    const size = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    return { total: rows.length, people: rows.slice(start, start + size).map(publicRow) };
  }

  async function peopleCsv({ segment = 'all', q = '' } = {}) {
    const head = ['email', 'first_seen', 'last_seen', 'days_inactive', 'days_with_food', 'meals_logged', 'app_opens', 'platform', 'status', 'never_logged_food'];
    const lines = filtered(await everyone(), segment, q).map((p) => [
      p.email, iso(p.firstSeen), iso(p.lastSeen), p.daysInactive ?? '', p.foodDays, p.meals, p.opens, p.platform, p.status, p.foodDays === 0 ? 'yes' : 'no',
    ].map(csvCell).join(','));
    return [head.join(','), ...lines].join('\r\n') + '\r\n';
  }

  async function person(email) {
    const p = (await everyone()).find((x) => x.email === email.trim().toLowerCase());
    if (!p) return null;
    const db = getDb();
    const prefix = `${p.email}:daily_log_`;
    const [days, emails, devices] = await Promise.all([
      db.collection('kv_store').find({ key: { $gte: prefix, $lt: `${prefix}~` } }, { projection: { _id: 0, key: 1, summary: 1, value: 1 } })
        .sort({ key: -1 }).limit(14).toArray(),
      db.collection('email_log').find({ userId: p.email, status: 'sent' }, { projection: { _id: 0, kind: 1, subject: 1, sentAt: 1 } })
        .sort({ sentAt: -1 }).limit(10).toArray(),
      db.collection('push_devices').find({ userId: p.email }, { projection: { _id: 0, platform: 1, appVersion: 1, createdAt: 1, lastSeenAt: 1 } }).toArray(),
    ]);
    return {
      ...publicRow(p),
      recentDays: days.map((d) => {
        const s = d.summary || daySummary(d.value);
        return { date: d.key.slice(prefix.length), meals: s.meals, items: s.items, calories: Math.round(s.calories) };
      }),
      emails,
      devices,
    };
  }

  return { summary, people, peopleCsv, person };
}

/** Everyone who ever signed in, with their activity, newest activity first. */
async function loadPeople(db, excluded) {
  const kv = db.collection('kv_store');
  const [owners, tracked, devices, welcomes, summarised, unsummarised] = await Promise.all([
    kv.aggregate([{ $group: { _id: { $arrayElemAt: [{ $split: ['$key', ':'] }, 0] } } }]).toArray(),
    db.collection(USERS).find({}).toArray(),
    db.collection('push_devices').aggregate([{ $group: {
      _id: '$userId', created: { $min: '$createdAt' }, seen: { $max: '$lastSeenAt' }, platform: { $last: '$platform' },
    } }]).toArray(),
    db.collection('email_log').aggregate([
      { $match: { kind: 'welcome', status: 'sent' } },
      { $group: { _id: '$userId', at: { $min: '$sentAt' } } },
    ]).toArray(),
    kv.find({ key: /:daily_log_\d{4}-\d{2}-\d{2}$/, summary: { $exists: true } }, { projection: { _id: 0, key: 1, 'summary.meals': 1, 'summary.items': 1 } }).toArray(),
    kv.find({ key: /:daily_log_\d{4}-\d{2}-\d{2}$/, summary: { $exists: false } }, { projection: { _id: 0, key: 1, value: 1 } }).toArray(),
  ]);

  const map = new Map();
  const get = (email) => {
    const e = String(email || '').toLowerCase();
    if (!e.includes('@') || excluded.has(e)) return null;
    if (!map.has(e)) map.set(e, { email: e, firstSeen: null, lastSeen: null, opens: 0, platform: null, foodDays: 0, meals: 0, firstFoodDay: null, lastFoodDay: null });
    return map.get(e);
  };

  owners.forEach((o) => get(o._id));
  for (const t of tracked) {
    const p = get(t.email);
    if (!p) continue;
    p.firstSeen = earliest(p.firstSeen, t.firstSeen);
    p.lastSeen = latest(p.lastSeen, t.lastSeen);
    p.opens = t.opens || 0;
    p.platform = t.platform || p.platform;
  }
  for (const d of devices) {
    const p = get(d._id);
    if (!p) continue;
    p.firstSeen = earliest(p.firstSeen, d.created);
    p.lastSeen = latest(p.lastSeen, d.seen);
    p.platform ||= d.platform;
  }
  for (const w of welcomes) {
    const p = get(w._id);
    if (p) p.firstSeen = earliest(p.firstSeen, w.at);
  }
  const addDay = (key, s) => {
    const m = key.match(LOG_KEY);
    const p = m && get(m[1]);
    if (!p || !(s?.items > 0)) return;
    const day = m[2];
    p.foodDays += 1;
    p.meals += s.meals || 0;
    if (!p.firstFoodDay || day < p.firstFoodDay) p.firstFoodDay = day;
    if (!p.lastFoodDay || day > p.lastFoodDay) p.lastFoodDay = day;
  };
  summarised.forEach((d) => addDay(d.key, d.summary));
  unsummarised.forEach((d) => addDay(d.key, daySummary(d.value)));

  const now = Date.now();
  const people = [...map.values()];
  for (const p of people) {
    if (p.firstFoodDay) p.firstSeen = earliest(p.firstSeen, dayDate(p.firstFoodDay));
    if (p.lastFoodDay) p.lastSeen = latest(p.lastSeen, dayDate(p.lastFoodDay));
    p.lastSeen = latest(p.lastSeen, p.firstSeen); // signing in is being seen
    p.platform ||= 'unknown';
    p.daysInactive = p.lastSeen ? Math.max(0, Math.floor((now - p.lastSeen.getTime()) / DAY)) : null;
    p.status = p.daysInactive === null || p.daysInactive > 30 ? 'gone' : p.daysInactive > 7 ? 'slipping' : 'active';
  }
  return people.sort((a, b) => (b.lastSeen?.getTime() || 0) - (a.lastSeen?.getTime() || 0));
}

function inSegment(people, segment) {
  if (segment === 'never') return people.filter((p) => p.foodDays === 0);
  if (segment === 'active' || segment === 'slipping' || segment === 'gone') return people.filter((p) => p.status === segment);
  return people;
}

function filtered(people, segment, q) {
  const seg = SEGMENTS.includes(segment) ? segment : 'all';
  const needle = String(q || '').trim().toLowerCase();
  let rows = inSegment(people, seg);
  if (needle) rows = rows.filter((p) => p.email.includes(needle));
  // People who never logged food: newest sign-ins first, the ones most worth a nudge.
  if (seg === 'never') rows = [...rows].sort((a, b) => (b.firstSeen?.getTime() || 0) - (a.firstSeen?.getTime() || 0));
  return rows;
}

function publicRow(p) {
  return {
    email: p.email, firstSeen: p.firstSeen, lastSeen: p.lastSeen, daysInactive: p.daysInactive,
    foodDays: p.foodDays, meals: p.meals, opens: p.opens, platform: p.platform, status: p.status, neverLogged: p.foodDays === 0,
  };
}

const earliest = (a, b) => (!b ? a : !a || b < a ? new Date(b) : a);
const latest = (a, b) => (!b ? a : !a || b > a ? new Date(b) : a);
const dayDate = (day) => new Date(`${day}T12:00:00Z`);
const iso = (d) => (d ? d.toISOString() : '');
/** A CSV cell; a leading = + - @ is defused so a spreadsheet never runs it as a formula. */
function csvCell(value) {
  let v = String(value);
  if (/^[=+\-@]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

module.exports = { createReport };
