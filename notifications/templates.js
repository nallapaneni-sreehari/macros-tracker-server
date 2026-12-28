/**
 * The words of each notification, kept apart from the logic that decides to
 * send it. A template returns a message a transport can deliver:
 *   { title, body, data, channelId, tag, ttlSeconds, priority, category, imageUrl }
 * `data.route` is where a tap opens the app; `data.action` asks the screen to do something.
 * New kinds of notification (streaks, weekly report, water...) get a function here.
 */

const CHANNEL = 'reminders';

/**
 * Milo, the app's helper, shows his mood as the notification's picture (Android shows it as
 * the thumbnail, and full width when expanded). The PNGs are served from views/brand/.
 * PUBLIC_URL overrides the site address, e.g. for a staging server.
 */
const MILO_MOODS = ['happy', 'hungry', 'thirsty', 'proud'];
function miloImage(mood, env = process.env) {
  const base = (env.PUBLIC_URL || 'https://macrostracker.iamsreehari.in').replace(/\/+$/, '');
  return `${base}/brand/milo-${MILO_MOODS.includes(mood) ? mood : 'happy'}.png`;
}

/** Same choice for the same user/day/meal, a different one on other days, so copy doesn't repeat word for word. */
function pick(list, seed) {
  let h = 0;
  for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

const MEAL_WORD = { Breakfast: 'breakfast', Lunch: 'lunch', Dinner: 'dinner', Snack: 'snack' };

/**
 * "You haven't logged breakfast": sent after the user's reminder time when the meal is empty.
 * @param usual  up to 2 foods the user often has at this meal, to make logging one tap away
 */
function missedMeal({ meal, name, usual = [], date, userId = '' }) {
  const word = MEAL_WORD[meal] || String(meal).toLowerCase();
  const hi = name ? `${name}, ` : '';
  const seed = `${userId}:${date}:${meal}`;
  const titles = [
    `${hi}did you have ${word}?`.replace(/^./, (c) => c.toUpperCase()),
    `${meal} isn't logged yet`,
    `Quick ${word} check`,
  ];
  let body;
  if (usual.length) {
    const foods = usual.slice(0, 2).join(' or ');
    body = pick([
      `Had ${foods} again? Log it in a few seconds.`,
      `Tap to add ${word}. Your usual: ${foods}.`,
    ], seed + 'b');
  } else {
    body = pick([
      `Log it now while you remember. Just say what you ate.`,
      `A quick log keeps today's totals right.`,
      `Tap, say what you ate, done.`,
    ], seed + 'b');
  }
  return {
    category: 'missed-meal',
    title: pick(titles, seed),
    body,
    channelId: CHANNEL,
    tag: `missed-meal-${date}`, // a later meal's reminder replaces this one in the shade
    ttlSeconds: 2 * 3600, // stale after two hours: no breakfast reminder at dinner time
    priority: 'high',
    data: { type: 'missed-meal', meal, date, route: '/tabs/today', action: 'log' },
    imageUrl: miloImage('hungry'),
  };
}

const litres = (l) => `${Math.round(l * 10) / 10} L`;

/**
 * "Time for some water": sent on the user's interval while they are behind
 * their daily goal for the time of day.
 * @param intake  litres logged today   @param goal  litres a day
 * @param everyMinutes  the user's interval (the message expires when the next one is due)
 */
function water({ intake, goal, date, slot, everyMinutes, userId = '' }) {
  const seed = `${userId}:${date}:${slot}`;
  const left = Math.max(0, goal - intake);
  const title = pick(['Time for a glass of water', 'Water break', 'Stay hydrated'], seed);
  const body = intake > 0
    ? pick([
        `You're at ${litres(intake)} of ${litres(goal)} today. A glass now keeps you on pace.`,
        `${litres(left)} to go today. Have a glass and tap to log it.`,
      ], seed + 'b')
    : pick([
        `No water logged yet today. Start with a glass now.`,
        `Your goal is ${litres(goal)} today. A glass now is a good start.`,
      ], seed + 'b');
  return {
    category: 'water',
    title,
    body,
    channelId: CHANNEL,
    tag: `water-${date}`, // each one replaces the last
    ttlSeconds: Math.max(30, everyMinutes) * 60,
    priority: 'normal',
    data: { type: 'water', date, route: '/tabs/today', action: 'water' },
    imageUrl: miloImage('thirsty'),
  };
}

/** From Settings → "Send a test notification". */
function test({ name } = {}) {
  return {
    category: 'test',
    title: 'Notifications are on',
    body: `${name ? name + ', you' : 'You'}'ll get a nudge when a meal isn't logged or you're behind on water.`,
    channelId: CHANNEL,
    tag: 'test',
    ttlSeconds: 600,
    priority: 'high',
    data: { type: 'test', route: '/tabs/settings' },
    imageUrl: miloImage('happy'),
  };
}

module.exports = { CHANNEL, MILO_MOODS, miloImage, missedMeal, water, test };
