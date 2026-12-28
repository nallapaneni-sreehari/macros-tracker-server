/**
 * Every notification sent (collection push_log), so that jobs can run as often
 * as they like without sending the same thing twice, and so a user never gets
 * more than a few of a kind a day.
 *   { userId, dedupeKey, category, localDate, title, body, status, delivered, failed, createdAt }
 * dedupeKey is unique per user ("missed-meal:2026-12-28:Breakfast"): a job claims it
 * before sending, so two runs at the same moment can't both send. Entries expire after 60 days.
 */

const LOG = 'push_log';
const KEEP_DAYS = 60;

function createDeliveryLog(db) {
  const col = db.collection(LOG);

  return {
    async ensureIndexes() {
      await col.createIndex({ userId: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
      await col.createIndex({ userId: 1, localDate: 1 });
      await col.createIndex({ createdAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 86400 });
    },

    async alreadySent(userId, dedupeKey) {
      if (!dedupeKey) return false;
      return !!(await col.findOne({ userId, dedupeKey }, { projection: { _id: 1 } }));
    },

    /** How many notifications (optionally of one category) went to a user on a local day. Tests don't count. */
    countForDay(userId, localDate, category) {
      const q = { userId, localDate, status: 'sent', category: category || { $ne: 'test' } };
      return col.countDocuments(q);
    },

    /**
     * Reserve a send. Resolves to an id, or null when this dedupeKey was already claimed
     * (sent before, or another run is sending it right now).
     */
    async claim({ userId, dedupeKey, category, localDate, title, body }) {
      try {
        const r = await col.insertOne({ userId, dedupeKey: dedupeKey || null, category, localDate, title, body, status: 'sending', createdAt: new Date() });
        return r.insertedId;
      } catch (err) {
        if (err && err.code === 11000) return null;
        throw err;
      }
    },

    /** Store the outcome of a claimed send. */
    async complete(id, { delivered, failed, removedTokens, error }) {
      await col.updateOne({ _id: id }, { $set: { status: delivered > 0 ? 'sent' : 'failed', delivered, failed, removedTokens, error: error || null, doneAt: new Date() } });
    },

    /** Free a claim whose send failed for a passing reason, so the next run can try again. */
    async release(id) {
      await col.deleteOne({ _id: id });
    },

    recent(userId, limit = 20) {
      return col.find({ userId }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(limit).toArray();
    },

    async removeUser(userId) {
      const r = await col.deleteMany({ userId });
      return r.deletedCount;
    },
  };
}

module.exports = { LOG, createDeliveryLog };
