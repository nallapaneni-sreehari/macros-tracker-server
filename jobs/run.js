#!/usr/bin/env node
/**
 * Run a notification job once, from a terminal, cron or a batch system:
 *   node jobs/run.js missed-meals                   send what is due now
 *   node jobs/run.js missed-meals --dry-run         show what would be sent
 *   node jobs/run.js missed-meals --user a@b.com    only this user
 *   node jobs/run.js missed-meals --at 2026-12-28T05:15:00Z   pretend it's this time
 *   node jobs/run.js --list
 * Uses the same .env as the server (MONGO_URI, DB_NAME, FCM_SERVICE_ACCOUNT_*).
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { MongoClient } = require('mongodb');
const { createNotifications } = require('../notifications');
const { JOBS } = require('./index');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const name = process.argv[2];
  if (!name || name === '--list' || !JOBS[name]) {
    console.log('Jobs:');
    Object.entries(JOBS).forEach(([n, j]) => console.log(`  ${n.padEnd(16)} every ${j.everyMinutes} min  ${j.description}`));
    process.exitCode = name && name !== '--list' ? 1 : 0;
    return;
  }
  const at = arg('--at');
  const now = at ? new Date(at) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error(`Bad --at time: ${at}`);

  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const ctx = createNotifications(client.db(process.env.DB_NAME || 'macro_tracker'));
    await ctx.ensureIndexes();
    const summary = await JOBS[name].run({ ctx, now, dryRun: process.argv.includes('--dry-run'), onlyUser: arg('--user')?.toLowerCase() });
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
