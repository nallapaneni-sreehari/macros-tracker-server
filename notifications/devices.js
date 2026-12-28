/**
 * Phones that can receive push, one document per FCM token (collection push_devices):
 *   { token, userId, platform, timeZone, appVersion, locale, createdAt, lastSeenAt }
 * The app registers on every start, which keeps lastSeenAt fresh and the time zone current.
 * A token belongs to one user: signing in with another account on the same phone moves it.
 */

const { safeTimeZone } = require('./time');

const DEVICES = 'push_devices';
const TOKEN_RE = /^[\w:.\-]{20,4096}$/;

function isValidToken(token) {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

function createDeviceStore(db) {
  const col = db.collection(DEVICES);

  return {
    async ensureIndexes() {
      await col.createIndex({ token: 1 }, { unique: true });
      await col.createIndex({ userId: 1 });
      await col.createIndex({ lastSeenAt: -1 });
    },

    /** Add or refresh a phone. Returns the stored device. */
    async register(userId, { token, platform = 'android', timeZone, appVersion, locale } = {}) {
      if (!isValidToken(token)) throw Object.assign(new Error('Invalid push token'), { status: 400 });
      const now = new Date();
      const set = {
        userId,
        platform: ['android', 'ios', 'web'].includes(platform) ? platform : 'android',
        timeZone: safeTimeZone(timeZone),
        appVersion: typeof appVersion === 'string' ? appVersion.slice(0, 20) : null,
        locale: typeof locale === 'string' ? locale.slice(0, 20) : null,
        lastSeenAt: now,
      };
      await col.updateOne({ token }, { $set: set, $setOnInsert: { token, createdAt: now } }, { upsert: true });
      return { token, ...set };
    },

    /** Remove a phone (sign out, notifications turned off). Only the owner can remove it. */
    async unregister(userId, token) {
      const r = await col.deleteOne({ token, userId });
      return r.deletedCount > 0;
    },

    /** A user's phones, most recently seen first. */
    forUser(userId) {
      return col.find({ userId }, { projection: { _id: 0 } }).sort({ lastSeenAt: -1 }).toArray();
    },

    /** Users with at least one phone seen in the last `seenWithinDays` days. */
    activeUserIds({ seenWithinDays = 60 } = {}) {
      const since = new Date(Date.now() - seenWithinDays * 86400000);
      return col.distinct('userId', { lastSeenAt: { $gte: since } });
    },

    /** Drop tokens FCM said are gone (app uninstalled, data cleared). */
    async removeTokens(tokens) {
      if (!tokens.length) return 0;
      const r = await col.deleteMany({ token: { $in: tokens } });
      return r.deletedCount;
    },

    async removeUser(userId) {
      const r = await col.deleteMany({ userId });
      return r.deletedCount;
    },
  };
}

module.exports = { DEVICES, isValidToken, createDeviceStore };
