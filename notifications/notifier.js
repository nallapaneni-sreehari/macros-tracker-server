/**
 * Sends one message to one user, applying the house rules every job shares:
 *   1. the user turned notifications on
 *   2. never the same dedupeKey twice
 *   3. at most `dailyCap` of a kind (capCategory) a day; 0 = no cap
 *   4. to every phone they have, dropping phones that no longer exist
 * Jobs decide *what* to send and *to whom*; this decides *whether* and *how*.
 *
 * notifyUser resolves to { status, ... } where status is one of
 *   sent | disabled | duplicate | capped | no-devices | failed | dry-run
 */

const { localNow } = require('./time');

function createNotifier({ devices, log, prefs, transport, logger = console }) {
  async function notifyUser(userId, message, opts = {}) {
    const {
      dedupeKey,
      localDate: givenDate,
      dailyCap,
      capCategory,
      dryRun = false,
      force = false, // tests from Settings: skip the switch and the cap
    } = opts;
    const p = opts.prefs || (await prefs.forUser(userId));
    if (!force && !p.enabled) return { status: 'disabled' };

    const phones = opts.devices || (await devices.forUser(userId));
    if (!phones.length) return { status: 'no-devices' };

    const now = localNow(phones[0].timeZone, opts.now);
    const localDate = givenDate || now.date;

    if (dedupeKey && (await log.alreadySent(userId, dedupeKey))) return { status: 'duplicate' };
    const cap = dailyCap ?? p.dailyCap;
    if (!force && cap && (await log.countForDay(userId, localDate, capCategory)) >= cap) return { status: 'capped' };

    if (dryRun) return { status: 'dry-run', title: message.title, body: message.body, devices: phones.length };

    const claim = await log.claim({ userId, dedupeKey, category: message.category, localDate, title: message.title, body: message.body });
    if (!claim) return { status: 'duplicate' };

    const results = await Promise.all(phones.map((d) => transport.send({ ...message, token: d.token }).catch((err) => ({ ok: false, error: err.message, retryable: true }))));
    const dead = phones.filter((d, i) => results[i].dead).map((d) => d.token);
    const delivered = results.filter((r) => r.ok).length;
    const failed = results.length - delivered;
    if (dead.length) await devices.removeTokens(dead);

    const errors = results.filter((r) => !r.ok).map((r) => r.error);
    if (!delivered && results.every((r) => r.ok || r.retryable)) {
      // Nothing got through, for a reason that may pass: let the next run try again.
      await log.release(claim);
      logger.warn?.(`[push] ${userId}: will retry (${errors.join('; ')})`);
      return { status: 'failed', retry: true, errors };
    }
    await log.complete(claim, { delivered, failed, removedTokens: dead.length, error: errors[0] });
    return delivered ? { status: 'sent', delivered, failed, removedTokens: dead.length } : { status: 'failed', errors, removedTokens: dead.length };
  }

  /**
   * Many users, a few at a time.
   * @param jobs  [{ userId, message, opts }]
   */
  async function notifyMany(jobs, { concurrency = 8 } = {}) {
    const out = new Array(jobs.length);
    let next = 0;
    async function worker() {
      while (next < jobs.length) {
        const i = next++;
        const j = jobs[i];
        try {
          out[i] = { userId: j.userId, ...(await notifyUser(j.userId, j.message, j.opts)) };
        } catch (err) {
          logger.error?.(`[push] ${j.userId}: ${err.message}`);
          out[i] = { userId: j.userId, status: 'error', error: err.message };
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
    return out;
  }

  return { notifyUser, notifyMany };
}

module.exports = { createNotifier };
