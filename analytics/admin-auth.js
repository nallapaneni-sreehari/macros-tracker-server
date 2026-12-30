/**
 * The dashboard's password. A correct password sets a signed cookie for 30 days; the
 * signature includes the password, so changing ADMIN_PASSWORD signs everyone out.
 * Five wrong tries from one address lock the form for 15 minutes.
 */
const crypto = require('crypto');

const COOKIE = 'mt_admin';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TRIES = 5;
const LOCK_MS = 15 * 60 * 1000;

function createAdminAuth({ password, secret }) {
  const enabled = typeof password === 'string' && password.length > 0;
  const key = crypto.createHash('sha256').update(`${password}\u0000${secret}`).digest();
  const tries = new Map(); // address → { count, lockedUntil }

  const sign = (expires) => crypto.createHmac('sha256', key).update(String(expires)).digest('base64url');

  function isSignedIn(req) {
    if (!enabled) return false;
    const value = readCookie(req, COOKIE);
    const [expires, mac] = (value || '').split('.');
    if (!expires || !mac || Number(expires) < Date.now()) return false;
    return safeEqual(mac, sign(expires));
  }

  function login(req, res) {
    if (!enabled) return res.status(503).send('The analytics page is off.');
    const who = clientAddress(req);
    const now = Date.now();
    const t = tries.get(who) || { count: 0, lockedUntil: 0 };
    if (t.lockedUntil > now) return res.redirect(303, '/admin?locked=1');

    if (!safeEqual(String(req.body?.password || ''), password)) {
      t.count += 1;
      if (t.count >= MAX_TRIES) Object.assign(t, { count: 0, lockedUntil: now + LOCK_MS });
      tries.set(who, t);
      return res.redirect(303, t.lockedUntil > now ? '/admin?locked=1' : '/admin?wrong=1');
    }

    tries.delete(who);
    const expires = now + SESSION_MS;
    res.cookie(COOKIE, `${expires}.${sign(expires)}`, {
      httpOnly: true, sameSite: 'strict', secure: isHttps(req), path: '/admin', maxAge: SESSION_MS,
    });
    res.redirect(303, '/admin');
  }

  function logout(req, res) {
    res.clearCookie(COOKIE, { path: '/admin' });
    res.redirect(303, '/admin');
  }

  function requireSignIn(req, res, next) {
    if (isSignedIn(req)) return next();
    res.status(401).json({ error: 'Sign in at /admin' });
  }

  return { enabled, isSignedIn, login, logout, requireSignIn };
}

function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function clientAddress(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}

function isHttps(req) {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').startsWith('https');
}

module.exports = { createAdminAuth };
