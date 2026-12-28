/**
 * Emails, wired together (see README.md in this folder):
 *
 *   const emails = createEmails(db);
 *   await emails.send(to, emails.templates.welcome({ name, links: emails.links(to) }), { kind: 'welcome', dedupeKey });
 *
 *   templates.js    the words and the look (design E3 "Green hero")
 *   weekly.js       the weekly report's numbers and tip
 *   links.js        site, app and signed email-settings links
 *   preferences.js  which optional emails a user wants (email_prefs)
 *
 * Sent emails are recorded in email_log. A send with a dedupeKey is claimed there first,
 * so a job that runs twice can't send twice; a failed send gives the claim back so the
 * next run tries again. Without SMTP settings emails are written to the log, not sent.
 */

const nodemailer = require('nodemailer');
const templates = require('./templates');
const { linksFor } = require('./links');
const { createEmailPrefs } = require('./preferences');

const LOG = 'email_log';
/** One-click unsubscribe (RFC 8058) for these kinds; they're the ones a user can turn off. */
const OPTIONAL = { weekly: 'weekly', 'miss-you': 'nudges' };

function createSmtpTransport(env) {
  const port = parseInt(env.SMTP_PORT || '587', 10);
  const t = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  return { name: 'smtp', send: (m) => t.sendMail(m).then((info) => ({ ok: true, id: info.messageId })) };
}

/** Prints instead of sending (no SMTP settings, local development). */
function createLogTransport(logger = console) {
  return {
    name: 'log',
    async send(m) {
      logger.log(`[email:log] → ${String(m.to).replace(/(?<=.{3}).(?=.*@)/g, '*')} "${m.subject}"`);
      return { ok: true, id: 'logged' };
    },
  };
}

/** Keeps emails in memory (tests). */
function createMemoryTransport() {
  const sent = [];
  return { name: 'memory', sent, async send(m) { sent.push(m); return { ok: true, id: `mem-${sent.length}` }; } };
}

function createEmails(db, { env = process.env, logger = console, transport } = {}) {
  const t = transport || (env.SMTP_HOST ? createSmtpTransport(env) : createLogTransport(logger));
  const log = db.collection(LOG);
  const prefs = createEmailPrefs(db);
  const from = `"Milo from MacroTracker" <${env.SMTP_FROM || env.SMTP_USER || 'no-reply@macrostracker.iamsreehari.in'}>`;

  return {
    templates,
    prefs,
    transport: t,
    get live() { return t.name === 'smtp'; },
    links: (email) => linksFor(email, env),

    async ensureIndexes() {
      await log.createIndex({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
      await log.createIndex({ userId: 1, kind: 1, sentAt: -1 });
      await log.createIndex({ userId: 1, kind: 1, spell: 1 }, { partialFilterExpression: { spell: { $type: 'string' } } });
    },

    /** When this kind of email last went to this user (null if never). */
    async lastSent(userId, kind) {
      const doc = await log.find({ userId, kind, status: 'sent' }).sort({ sentAt: -1 }).limit(1).next();
      return doc ? doc.sentAt : null;
    },

    /** Emails of this kind already sent in one spell (the win-back series), oldest first. */
    sentInSpell(userId, kind, spell) {
      return log.find({ userId, kind, spell, status: 'sent' }, { projection: { _id: 0, sentAt: 1, stage: 1 } }).sort({ sentAt: 1 }).toArray();
    },

    /**
     * Send one email.
     * @param to      the address (= the user id)
     * @param message a template's { subject, preheader, html, text }
     * @param kind    'sign-in' | 'welcome' | 'weekly' | 'miss-you'
     * @param dedupeKey  at most one email per key, ever
     * @param meta     extra fields kept in email_log (e.g. { spell, stage })
     * @returns { status: 'sent' | 'duplicate' | 'dry-run' | 'failed', error? }
     */
    async send(to, message, { kind, dedupeKey, meta = {}, dryRun = false } = {}) {
      if (dryRun) return { status: 'dry-run', to, subject: message.subject };
      const userId = String(to).toLowerCase();
      if (dedupeKey) {
        try {
          await log.insertOne({ ...meta, dedupeKey, userId, kind, status: 'sending', createdAt: new Date() });
        } catch (err) {
          if (err.code === 11000) return { status: 'duplicate' };
          throw err;
        }
      }
      const headers = {};
      if (OPTIONAL[kind]) {
        headers['List-Unsubscribe'] = `<${linksFor(userId, env).unsubscribe(OPTIONAL[kind])}>`;
        headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
      }
      try {
        const r = await t.send({ from, to: userId, subject: message.subject, html: message.html, text: message.text, headers });
        const doc = { ...meta, userId, kind, status: 'sent', subject: message.subject, sentAt: new Date(), messageId: r.id };
        if (dedupeKey) await log.updateOne({ dedupeKey }, { $set: doc });
        else if (kind !== 'sign-in') await log.insertOne(doc); // codes aren't kept
        return { status: 'sent' };
      } catch (err) {
        if (dedupeKey) await log.deleteOne({ dedupeKey }); // let the next run try again
        logger.error(`[email] ${kind} failed: ${err.message}`);
        return { status: 'failed', error: err.message };
      }
    },

    /** Account deleted: forget what we sent. */
    async removeUser(userId) {
      await log.deleteMany({ userId });
    },
  };
}

module.exports = { createEmails, createLogTransport, createMemoryTransport, templates };
