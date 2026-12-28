/**
 * Notification jobs. Add a job here and both the scheduler and the CLI
 * (node jobs/run.js <name>) can run it. A job is
 *   { everyMinutes, description, run({ ctx, now, dryRun, onlyUser, logger }) → summary }
 * and must be safe to run twice (use a dedupeKey per send).
 */

const { runMissedMeals } = require('./missed-meals');
const { runWater } = require('./water');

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
};

module.exports = { JOBS };
