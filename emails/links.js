/**
 * Addresses used inside emails. The email-settings and unsubscribe links carry a signed
 * token naming the recipient, so they work without signing in, and only for that address.
 * Tokens don't expire: an unsubscribe link in an old email must keep working.
 *   EMAIL_LINK_SECRET  signs them (falls back to JWT_SECRET)
 *   PUBLIC_URL         the site address (default https://macrostracker.iamsreehari.in)
 */

const crypto = require('crypto');

function siteUrl(env = process.env) {
  return (env.PUBLIC_URL || 'https://macrostracker.iamsreehari.in').replace(/\/+$/, '');
}

function secretOf(env) {
  const s = env.EMAIL_LINK_SECRET || env.JWT_SECRET;
  if (!s) throw new Error('EMAIL_LINK_SECRET or JWT_SECRET is required for email links');
  return s;
}

function signature(email, secret) {
  return crypto.createHmac('sha256', secret).update(`email-prefs:${email}`).digest('base64url').slice(0, 32);
}

/** A token for this address's email settings. */
function prefsToken(email, env = process.env) {
  const e = String(email).toLowerCase();
  return `${Buffer.from(e).toString('base64url')}.${signature(e, secretOf(env))}`;
}

/** The address a token was made for, or null if it was changed or made up. */
function readPrefsToken(token, env = process.env) {
  const [b64, sig] = String(token || '').split('.');
  if (!b64 || !sig) return null;
  let email;
  try {
    email = Buffer.from(b64, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const want = Buffer.from(signature(email, secretOf(env)));
  const got = Buffer.from(sig);
  return got.length === want.length && crypto.timingSafeEqual(got, want) ? email : null;
}

/** Every link one email needs. */
function linksFor(email, env = process.env) {
  const base = siteUrl(env);
  const t = email ? encodeURIComponent(prefsToken(email, env)) : '';
  return {
    site: base,
    app: `${base}/web-app/tabs/today`,
    week: `${base}/web-app/tabs/charts`,
    preferences: `${base}/email/preferences?t=${t}`,
    unsubscribe: (kind) => `${base}/email/unsubscribe?t=${t}&k=${encodeURIComponent(kind)}`,
    image: (name) => `${base}/brand/email/${name}.png`,
  };
}

module.exports = { siteUrl, prefsToken, readPrefsToken, linksFor };
