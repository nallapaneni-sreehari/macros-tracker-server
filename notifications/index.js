/**
 * Notifications, wired together. Everything a scheduler or batch job needs
 * (push to phones, and email through ctx.emails):
 *
 *   const push = createNotifications(db);
 *   await push.notifier.notifyUser(userId, push.templates.missedMeal({...}), { dedupeKey });
 *
 * Pieces (each usable on its own):
 *   time.js          local time in the user's zone
 *   preferences.js   what a user wants (from their app settings)
 *   devices.js       their phones (push_devices)
 *   delivery-log.js  what was sent (push_log): no repeats, daily cap
 *   templates.js     the words
 *   fcm.js           delivery through Firebase Cloud Messaging
 *   notifier.js      the rules, applied to one send
 *
 * Without FCM credentials messages are written to the log instead of sent, so
 * jobs can be developed and run anywhere.
 */

const { loadServiceAccount, createFcmTransport } = require('./fcm');
const { createDeviceStore } = require('./devices');
const { createDeliveryLog } = require('./delivery-log');
const { createPreferenceStore } = require('./preferences');
const { createNotifier } = require('./notifier');
const templates = require('./templates');
const { createEmails } = require('../emails');

/** Prints instead of sending (push not set up, or local development). */
function createLogTransport(logger = console) {
  return {
    name: 'log',
    async send(m) {
      logger.log(`[push:log] → …${String(m.token).slice(-8)} "${m.title}" — ${m.body}`);
      return { ok: true, id: 'logged' };
    },
  };
}

/** Keeps messages in memory (tests). Tokens in `deadTokens` behave like uninstalled apps. */
function createMemoryTransport({ deadTokens = [] } = {}) {
  const sent = [];
  return {
    name: 'memory',
    sent,
    async send(m) {
      if (deadTokens.includes(m.token)) return { ok: false, error: 'UNREGISTERED', dead: true, retryable: false };
      sent.push(m);
      return { ok: true, id: `mem-${sent.length}` };
    },
  };
}

function transportFromEnv(env, logger) {
  try {
    const sa = loadServiceAccount(env);
    if (sa) {
      logger.log(`[push] FCM ready for project ${sa.project_id}`);
      return createFcmTransport(sa);
    }
  } catch (err) {
    logger.error(`[push] FCM credentials unusable: ${err.message}`);
  }
  logger.log('[push] FCM not configured: notifications are logged, not sent');
  return createLogTransport(logger);
}

function createNotifications(db, { env = process.env, logger = console, transport, emailTransport } = {}) {
  const devices = createDeviceStore(db);
  const log = createDeliveryLog(db);
  const prefs = createPreferenceStore(db);
  const t = transport || transportFromEnv(env, logger);
  const notifier = createNotifier({ devices, log, prefs, transport: t, logger });
  const emails = createEmails(db, { env, logger, transport: emailTransport });
  return {
    db,
    devices,
    log,
    prefs,
    templates,
    transport: t,
    notifier,
    /** Email: sign-in codes, welcome, weekly report, we miss you (../emails). */
    emails,
    /** True when messages really reach phones. */
    get live() { return t.name === 'fcm'; },
    async ensureIndexes() {
      await devices.ensureIndexes();
      await log.ensureIndexes();
      await emails.ensureIndexes();
    },
    /** Account deleted: forget the phones and the history (push and email). */
    async removeUser(userId) {
      await devices.removeUser(userId);
      await log.removeUser(userId);
      await emails.removeUser(userId);
    },
  };
}

module.exports = { createNotifications, createLogTransport, createMemoryTransport, templates };
