/**
 * Notification jobs (push and email). Add a job here and both the scheduler and the CLI
 * (node jobs/run.js <name>) can run it. A job is
 *   { everyMinutes, description, run({ ctx, now, dryRun, onlyUser, logger }) → summary }
 * and must be safe to run twice (use a dedupeKey per send).
 */

const { runMissedMeals } = require('./missed-meals');
const { runWater } = require('./water');
const { runWeeklyReport } = require('./weekly-report');
const { runMissYou } = require('./miss-you');

const JOBS = {
  'missed-meals': {
    everyMinutes: 15,
    description: "Remind users who haven't logged a meal a while after its usual time",
    run: runMissedMeals,
  },
  water: {
    everyMinutes: 15,
    description: 'Water reminders on each user\'s interval, while they are behind their goal',
    run: runWater,
  },
  'weekly-report': {
    everyMinutes: 15,
    description: 'Weekly report email, Monday 8 am in each user\'s time zone, about the week just gone',
    run: runWeeklyReport,
  },
  'miss-you': {
    everyMinutes: 60,
    description: '"We miss you" win-back emails for quiet users (after 5 quiet days, then 9, 16 and 30 days apart; 4 at most), in the evening',
    run: runMissYou,
  },
};

module.exports = { JOBS };
