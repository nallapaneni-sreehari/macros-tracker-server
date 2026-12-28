/**
 * Which optional emails a user wants. Kept apart from the app's settings, under the key
 * "<email>:email_prefs", so the app saving its settings can never undo an unsubscribe:
 *   weekly   the Monday weekly report (missing = on)
 *   nudges   "we miss you" after a few quiet days (missing = on)
 * The sign-in code and the welcome email are always sent.
 */

const KEY = 'email_prefs';
const KINDS = ['weekly', 'nudges'];

function resolveEmailPrefs(v) {
  const s = v && typeof v === 'object' ? v : {};
  return { weekly: s.weekly !== false, nudges: s.nudges !== false };
}

function createEmailPrefs(db, { collection = 'kv_store' } = {}) {
  const col = db.collection(collection);
  return {
    KINDS,
    async forUser(userId) {
      const doc = await col.findOne({ key: `${userId}:${KEY}` }, { projection: { _id: 0, value: 1 } });
      return resolveEmailPrefs(doc?.value);
    },
    /** Change some of them, e.g. { weekly: false }; the others stay as they are. */
    async set(userId, patch) {
      const $set = { userId };
      KINDS.forEach((k) => { if (typeof patch[k] === 'boolean') $set[`value.${k}`] = patch[k]; });
      // On insert, the key comes from the filter.
      await col.updateOne({ key: `${userId}:${KEY}` }, { $set }, { upsert: true });
      return this.forUser(userId);
    },
  };
}

module.exports = { EMAIL_PREFS_KEY: KEY, EMAIL_KINDS: KINDS, resolveEmailPrefs, createEmailPrefs };
