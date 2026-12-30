/**
 * Analytics: a private dashboard of how people move from the landing page to logging food.
 *
 *   const analytics = createAnalytics({ getDb: () => db, jwtSecret });
 *   app.use(analytics.middleware);   // before the routes: notes sign-ins and app activity
 *   app.use(analytics.router);       // /analytics/* (public beacon) and /admin/* (password)
 *
 * It only reads the app's own collections (kv_store, push_devices, email_log) and writes
 * to its own (analytics_events, analytics_users). Nothing else in the server depends on it.
 *
 * Environment:
 *   ADMIN_PASSWORD   opens /admin (the page is off when this is not set)
 *   DEMO_EMAIL       the store reviewers' account, left out of every number
 */
const path = require('path');
const express = require('express');
const { createAdminAuth } = require('./admin-auth');
const { createTracking } = require('./tracking');
const { createReport } = require('./report');

const PUBLIC = path.join(__dirname, 'public');

function createAnalytics({ getDb, jwtSecret, env = process.env }) {
  const excluded = new Set([String(env.DEMO_EMAIL || '').trim().toLowerCase()].filter(Boolean));
  const auth = createAdminAuth({ password: env.ADMIN_PASSWORD, secret: jwtSecret });
  const tracking = createTracking({ getDb, jwtSecret });
  const report = createReport({ getDb, excluded });

  const router = express.Router();
  const noIndex = (req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); };

  // Public: the landing page's visit counter
  router.get('/analytics/beacon.js', (req, res) => res.sendFile(path.join(PUBLIC, 'beacon.js')));
  router.post('/analytics/event', express.json({ limit: '2kb' }), tracking.recordEvent);

  // Private: the dashboard
  router.use('/admin', noIndex);
  router.use('/admin/assets', express.static(path.join(PUBLIC, 'assets')));
  router.get('/admin', (req, res) => {
    if (!auth.enabled) return res.status(503).send('The analytics page is off: set ADMIN_PASSWORD on the server.');
    res.sendFile(path.join(PUBLIC, auth.isSignedIn(req) ? 'dashboard.html' : 'login.html'));
  });
  router.post('/admin/login', express.urlencoded({ extended: false, limit: '2kb' }), auth.login);
  router.post('/admin/logout', auth.logout);

  const api = express.Router();
  api.use(auth.requireSignIn);
  api.get('/summary', wrap(async (req, res) => res.json(await report.summary(rangeDays(req.query.range)))));
  api.get('/people', wrap(async (req, res) => res.json(await report.people(req.query))));
  api.get('/people.csv', wrap(async (req, res) => {
    const segment = String(req.query.segment || 'all').replace(/[^a-z-]/g, '');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="macrotracker-${segment}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(await report.peopleCsv(req.query));
  }));
  api.get('/person', wrap(async (req, res) => {
    const person = await report.person(String(req.query.email || ''));
    person ? res.json(person) : res.status(404).json({ error: 'Not found' });
  }));
  router.use('/admin/api', api);

  return { router, middleware: tracking.middleware };
}

/** 7, 30, 90 or 0 (all time). */
function rangeDays(value) {
  const n = parseInt(value, 10);
  return [7, 30, 90].includes(n) ? n : 0;
}

function wrap(handler) {
  return (req, res) => handler(req, res).catch((err) => {
    console.error('[ANALYTICS]', err.message);
    res.status(500).json({ error: 'Something went wrong' });
  });
}

module.exports = { createAnalytics };
