/**
 * What gets recorded, and where:
 *
 *   analytics_events  the landing page's anonymous counter (beacon.js):
 *                     { type: 'visit' | 'download' | 'webapp', vid, device, ref, at }
 *                     vid is a random id kept in the visitor's browser; no cookies, no IP.
 *   analytics_users   one row per signed-in person, from the app's own API calls:
 *                     { email, firstSeen, lastSeen, opens, signIns, lastSignIn, platform }
 *
 * The middleware only watches finished requests; it never changes a request or a reply.
 */
const jwt = require('jsonwebtoken');

const EVENTS = 'analytics_events';
const USERS = 'analytics_users';
const EVENT_TYPES = new Set(['visit', 'download', 'webapp']);
const KEEP_EVENTS_DAYS = 400;
const NEW_OPEN_AFTER_MS = 30 * 60 * 1000;  // a gap this long between API calls counts as a new app open
const WRITE_EVERY_MS = 5 * 60 * 1000;      // write someone's lastSeen at most this often
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;
const SIGN_IN = '/api/auth/verify-otp';
const NOT_ACTIVITY = new Set(['/api/health', '/api/app/latest', '/api/auth/send-otp', SIGN_IN]);

function createTracking({ getDb, jwtSecret }) {
  const lastWrite = new Map(); // email → time of the last lastSeen write
  let indexed = null;

  function collections() {
    const db = getDb();
    if (!db) return null;
    indexed ||= Promise.all([
      db.collection(EVENTS).createIndex({ at: 1 }, { expireAfterSeconds: KEEP_EVENTS_DAYS * 86400 }),
      db.collection(EVENTS).createIndex({ type: 1, at: 1 }),
      db.collection(USERS).createIndex({ email: 1 }, { unique: true }),
    ]).catch((err) => { indexed = null; throw err; });
    return { events: db.collection(EVENTS), users: db.collection(USERS), ready: indexed };
  }

  /** POST /analytics/event — one landing page event. Always answers 204. */
  async function recordEvent(req, res) {
    res.status(204).end();
    const { type, vid, ref } = req.body || {};
    const ua = String(req.headers['user-agent'] || '');
    if (!EVENT_TYPES.has(type) || typeof vid !== 'string' || !/^[\w-]{8,64}$/.test(vid) || BOT.test(ua)) return;
    try {
      const c = collections();
      if (!c) return;
      await c.ready;
      await c.events.insertOne({
        type, vid, at: new Date(),
        device: /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop',
        ref: referrerHost(ref),
      });
    } catch (err) {
      console.error('[ANALYTICS] event:', err.message);
    }
  }

  /** Notes sign-ins and app activity once each request has finished. */
  function middleware(req, res, next) {
    if (req.path.startsWith('/api/')) res.on('finish', () => noteRequest(req, res).catch((err) => console.error('[ANALYTICS] activity:', err.message)));
    next();
  }

  async function noteRequest(req, res) {
    if (res.statusCode >= 400) return;
    const platform = platformOf(req);
    if (req.method === 'POST' && req.path === SIGN_IN) {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (email) await noteSignIn(email, platform);
      return;
    }
    if (NOT_ACTIVITY.has(req.path)) return;
    const email = emailFromToken(req.headers.authorization, jwtSecret);
    if (email) await noteActivity(email, platform);
  }

  async function noteSignIn(email, platform) {
    const c = collections();
    if (!c) return;
    await c.ready;
    const now = new Date();
    await c.users.updateOne(
      { email },
      { $set: { lastSignIn: now, lastSeen: now, platform }, $inc: { signIns: 1, opens: 1 }, $setOnInsert: { email, firstSeen: now } },
      { upsert: true },
    );
    lastWrite.set(email, now.getTime());
  }

  async function noteActivity(email, platform) {
    const now = Date.now();
    if (now - (lastWrite.get(email) || 0) < WRITE_EVERY_MS) return;
    lastWrite.set(email, now);
    const c = collections();
    if (!c) return;
    await c.ready;
    const at = new Date(now);
    const newOpen = { $lt: [{ $ifNull: ['$lastSeen', new Date(0)] }, new Date(now - NEW_OPEN_AFTER_MS)] };
    await c.users.updateOne({ email }, [{
      $set: {
        email,
        firstSeen: { $ifNull: ['$firstSeen', at] },
        opens: { $add: [{ $ifNull: ['$opens', 0] }, { $cond: [newOpen, 1, 0] }] },
        lastSeen: at,
        platform,
      },
    }], { upsert: true });
  }

  return { recordEvent, middleware };
}

/** The Android app's web view calls from https://localhost; everything else is the web app. */
function platformOf(req) {
  return /^https?:\/\/localhost$/.test(String(req.headers.origin || '')) ? 'android' : 'web';
}

function emailFromToken(authorization, secret) {
  const m = String(authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try {
    const payload = jwt.verify(m[1], secret, { issuer: 'macro-tracker' });
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

function referrerHost(ref) {
  try { return ref ? new URL(String(ref)).hostname.slice(0, 100) : null; } catch { return null; }
}

module.exports = { createTracking, EVENTS, USERS };
