/**
 * Firebase Cloud Messaging (HTTP v1) transport, with no extra packages: the
 * service account signs a JWT (RS256, Node's crypto), which is exchanged for
 * an access token (cached ~55 min), then each message is one POST.
 *
 * A transport only knows how to deliver one message to one phone:
 *   send({ token, title, body, data, channelId, tag, ttlSeconds, priority, imageUrl })
 *     → { ok: true, id } | { ok: false, error, dead, retryable }
 * `dead` means the token will never work again (app uninstalled): drop it.
 */

const crypto = require('crypto');
const fs = require('fs');

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const ICON = 'ic_stat_notify';
const COLOR = '#059669'; // Sprout green: tints the small icon and app name

/**
 * The service account from the environment, or null when push isn't set up:
 *   FCM_SERVICE_ACCOUNT_FILE   path to the JSON key from Firebase (Project settings → Service accounts)
 *   FCM_SERVICE_ACCOUNT_JSON   the same JSON inline, or base64 of it (handy in .env files)
 */
function loadServiceAccount(env = process.env) {
  let raw = null;
  if (env.FCM_SERVICE_ACCOUNT_JSON) {
    raw = env.FCM_SERVICE_ACCOUNT_JSON.trim();
    if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  } else if (env.FCM_SERVICE_ACCOUNT_FILE) {
    raw = fs.readFileSync(env.FCM_SERVICE_ACCOUNT_FILE, 'utf8');
  }
  if (!raw) return null;
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('FCM service account is missing client_email, private_key or project_id');
  return sa;
}

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** FCM data values must all be strings. */
function stringData(data) {
  const out = {};
  Object.entries(data || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null) out[k] = typeof v === 'string' ? v : JSON.stringify(v);
  });
  return out;
}

/** The v1 message body for one phone. */
function buildFcmMessage(m) {
  const android = {
    priority: m.priority === 'high' ? 'HIGH' : 'NORMAL',
    ttl: `${Math.max(0, Math.round(m.ttlSeconds ?? 3600))}s`,
    notification: { icon: ICON, color: COLOR, channel_id: m.channelId || 'reminders' },
  };
  if (m.tag) {
    // A newer notification with the same tag replaces the old one in the shade.
    android.collapse_key = m.tag;
    android.notification.tag = m.tag;
  }
  const notification = { title: m.title, body: m.body };
  if (m.imageUrl) notification.image = m.imageUrl;
  return { message: { token: m.token, notification, data: stringData(m.data), android } };
}

/** Sort an FCM error into dead token / try again later / other. */
function classifyError(status, payload) {
  const err = (payload && payload.error) || {};
  const codes = (err.details || []).map((d) => d.errorCode).filter(Boolean);
  const text = `${err.status || ''} ${codes.join(' ')} ${err.message || ''}`;
  const dead =
    status === 404 ||
    codes.includes('UNREGISTERED') ||
    codes.includes('SENDER_ID_MISMATCH') ||
    (status === 400 && /registration token/i.test(err.message || ''));
  const retryable = !dead && (status === 429 || status >= 500 || codes.includes('UNAVAILABLE') || codes.includes('QUOTA_EXCEEDED') || codes.includes('INTERNAL'));
  return { error: text.trim() || `HTTP ${status}`, dead, retryable };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param serviceAccount  parsed service-account JSON
 * @param opts.fetch      fetch implementation (tests pass a fake)
 * @param opts.apiBase    'https://fcm.googleapis.com' (tests point it at a local server)
 */
function createFcmTransport(serviceAccount, opts = {}) {
  const doFetch = opts.fetch || fetch;
  const apiBase = opts.apiBase || 'https://fcm.googleapis.com';
  const tokenUrl = opts.tokenUrl || serviceAccount.token_uri || 'https://oauth2.googleapis.com/token';
  const endpoint = `${apiBase}/v1/projects/${serviceAccount.project_id}/messages:send`;
  let cached = null; // { token, expiresAt }

  async function accessToken(force = false) {
    if (!force && cached && cached.expiresAt > Date.now() + 5 * 60000) return cached.token;
    const iat = Math.floor(Date.now() / 1000);
    const head = b64url({ alg: 'RS256', typ: 'JWT' });
    const claims = b64url({ iss: serviceAccount.client_email, scope: SCOPE, aud: tokenUrl, iat, exp: iat + 3600 });
    const signature = crypto.createSign('RSA-SHA256').update(`${head}.${claims}`).sign(serviceAccount.private_key).toString('base64url');
    const res = await doFetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${signature}` }).toString(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) throw new Error(`FCM auth failed: HTTP ${res.status} ${json.error || ''}`.trim());
    cached = { token: json.access_token, expiresAt: Date.now() + (json.expires_in || 3600) * 1000 };
    return cached.token;
  }

  async function send(message) {
    const body = JSON.stringify(buildFcmMessage(message));
    let authRetried = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      let token;
      try {
        token = await accessToken(authRetried);
      } catch (err) {
        return { ok: false, error: err.message, dead: false, retryable: true };
      }
      let res;
      try {
        res = await doFetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body });
      } catch (err) {
        if (attempt < 2) { await sleep(400 * 2 ** attempt); continue; }
        return { ok: false, error: `network: ${err.message}`, dead: false, retryable: true };
      }
      const json = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, id: json.name };
      if (res.status === 401 && !authRetried) { authRetried = true; continue; }
      const c = classifyError(res.status, json);
      if (c.retryable && attempt < 2) { await sleep(400 * 2 ** attempt); continue; }
      return { ok: false, ...c };
    }
    return { ok: false, error: 'gave up', dead: false, retryable: true };
  }

  return { name: 'fcm', send };
}

module.exports = { loadServiceAccount, buildFcmMessage, classifyError, createFcmTransport };
