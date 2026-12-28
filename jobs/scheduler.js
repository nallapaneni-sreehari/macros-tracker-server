/**
 * Runs jobs inside the API process, on the clock (:00, :15, :30, :45 for a
 * 15-minute job). Turned on with PUSH_SCHEDULER=on. Run only one server with
 * it on; even so, a double run can't double-send, because every send is claimed in push_log.
 * To run jobs from cron or a batch system instead, leave it off and call
 * `node jobs/run.js <job>`.
 */

const { JOBS } = require('./index');

function startScheduler(ctx, { jobs = JOBS, logger = console } = {}) {
  const timers = [];
  const running = new Set();

  Object.entries(jobs).forEach(([name, job]) => {
    const every = job.everyMinutes * 60000;
    const tick = async () => {
      if (running.has(name)) return logger.warn(`[jobs] ${name} still running, skipping this turn`);
      running.add(name);
      try {
        await job.run({ ctx, now: new Date(), logger });
      } catch (err) {
        logger.error(`[jobs] ${name} failed: ${err.stack || err.message}`);
      } finally {
        running.delete(name);
      }
    };
    // Line up with the clock, with a few seconds of slack after the boundary.
    const wait = every - (Date.now() % every) + 5000;
    timers.push(setTimeout(() => {
      tick();
      timers.push(setInterval(tick, every));
    }, wait));
    logger.log(`[jobs] ${name} every ${job.everyMinutes} min, first in ${Math.round(wait / 1000)}s`);
  });

  return { stop: () => timers.forEach((t) => { clearTimeout(t); clearInterval(t); }) };
}

module.exports = { startScheduler };
