/**
 * Sample data for a user's account: realistic Indian meals sized to their
 * calorie goal, written straight into kv_store as daily logs.
 *
 * Same shape and ids as the app's own "Sample data" (Settings), so the app's
 * "Remove sample data" clears these too: every meal and item id starts with
 * "sample-". Days that already have a log are never touched.
 */

const SAMPLE_PREFIX = 'sample-';
const LOG_PREFIX = 'daily_log_';
const MAX_DAYS = 365;

// [name, size, unit, kcal, protein, carbs, fat, fiber] — kept in step with buildSampleDay in the app's meal.service.ts
const SAMPLE_MEALS = [
  { name: 'Breakfast', icon: 'sunny-outline', share: 0.25, options: [
    [['Idli', 3, 'piece', 175, 6, 36, 1, 2], ['Sambar', 1, 'bowl', 140, 7, 20, 4, 5], ['Filter coffee', 1, 'cup', 90, 3, 11, 4, 0]],
    [['Masala dosa', 1, 'piece', 380, 8, 52, 15, 4], ['Coconut chutney', 2, 'tbsp', 70, 1, 3, 6, 2]],
    [['Oats with milk', 1, 'bowl', 300, 12, 45, 8, 6], ['Banana', 1, 'piece', 105, 1, 27, 0, 3], ['Boiled eggs', 2, 'piece', 155, 13, 1, 11, 0]],
    [['Poha', 1, 'plate', 270, 5, 48, 7, 3], ['Greek yogurt', 150, 'g', 145, 15, 6, 6, 0]],
  ] },
  { name: 'Lunch', icon: 'restaurant-outline', share: 0.35, options: [
    [['Chicken biryani', 1, 'plate', 620, 32, 72, 22, 3], ['Raita', 1, 'bowl', 115, 4, 6, 4, 0]],
    [['Rice', 1, 'cup', 205, 4, 45, 0, 1], ['Dal tadka', 1, 'bowl', 190, 10, 24, 6, 6], ['Paneer butter masala', 1, 'bowl', 330, 14, 12, 26, 2], ['Salad', 1, 'bowl', 45, 2, 9, 0, 3]],
    [['Roti', 3, 'piece', 315, 9, 54, 6, 6], ['Rajma', 1, 'bowl', 240, 13, 36, 4, 10], ['Curd', 1, 'bowl', 100, 6, 7, 5, 0]],
    [['Grilled chicken', 200, 'g', 330, 62, 0, 7, 0], ['Brown rice', 1, 'cup', 215, 5, 45, 2, 4], ['Sauteed vegetables', 1, 'bowl', 110, 3, 12, 6, 4]],
  ] },
  { name: 'Snack', icon: 'nutrition-outline', share: 0.12, options: [
    [['Whey shake', 1, 'scoop', 120, 24, 3, 2, 0], ['Apple', 1, 'piece', 95, 0, 25, 0, 4]],
    [['Roasted chana', 50, 'g', 185, 10, 30, 3, 8], ['Masala chai', 1, 'cup', 105, 3, 14, 4, 0]],
    [['Almonds', 30, 'g', 175, 6, 6, 15, 4], ['Banana', 1, 'piece', 105, 1, 27, 0, 3]],
  ] },
  { name: 'Dinner', icon: 'moon-outline', share: 0.28, options: [
    [['Roti', 2, 'piece', 210, 6, 36, 4, 4], ['Palak paneer', 1, 'bowl', 280, 14, 10, 20, 4], ['Dal', 1, 'bowl', 160, 9, 22, 4, 5]],
    [['Fish curry', 1, 'bowl', 290, 30, 8, 15, 1], ['Rice', 1, 'cup', 205, 4, 45, 0, 1]],
    [['Egg bhurji', 3, 'egg', 270, 19, 5, 20, 1], ['Roti', 2, 'piece', 210, 6, 36, 4, 4]],
    [['Chicken tikka', 6, 'piece', 290, 40, 6, 12, 1], ['Quinoa salad', 1, 'bowl', 220, 8, 32, 7, 5]],
  ] },
];

/** Small deterministic PRNG: the same date always gives the same sample day. */
function sampleRandom(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

/** One day of meals around `goal` kcal: mostly near it, sometimes under, now and then over. */
function buildSampleDay(date, goal) {
  const rand = sampleRandom(date);
  rand(); // the app uses this draw to skip ~1 day in 10; here every requested day is filled
  const roll = rand();
  const dayFactor = roll < 0.6 ? 0.92 + rand() * 0.16 : roll < 0.85 ? 0.7 + rand() * 0.2 : 1.1 + rand() * 0.2;
  const skipSnack = rand() < 0.3;

  const meals = [];
  for (const def of SAMPLE_MEALS) {
    if (def.name === 'Snack' && skipSnack) continue;
    const foods = def.options[Math.floor(rand() * def.options.length)];
    const base = foods.reduce((sum, f) => sum + f[3], 0);
    const scale = (goal * def.share * dayFactor) / base;
    const mealId = `${SAMPLE_PREFIX}${date}-${def.name.toLowerCase()}`;
    meals.push({
      id: mealId,
      name: def.name,
      icon: def.icon,
      completed: true,
      items: foods.map(([name, size, unit, kcal, p, c, f, fib], j) => ({
        id: `${mealId}-${j}`,
        name,
        servingSize: unit === 'g' ? Math.max(5, Math.round((size * scale) / 5) * 5) : Math.max(0.5, Math.round(size * scale * 2) / 2),
        servingUnit: unit,
        autoFetched: false,
        macros: {
          calories: Math.round(kcal * scale),
          protein: r1(p * scale),
          carbs: r1(c * scale),
          fat: r1(f * scale),
          fiber: r1(fib * scale),
        },
      })),
    });
  }
  return { date, meals, waterIntake: Math.round((1.5 + rand() * 2) * 4) / 4 };
}

/** YYYY-MM-DD for `daysAgo` days before `today` (a YYYY-MM-DD string), calendar arithmetic only. */
function dateKey(today, daysAgo) {
  const [y, m, d] = today.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - daysAgo));
  return t.toISOString().slice(0, 10);
}

/** Today's date on this server, as YYYY-MM-DD. */
function serverToday() {
  const n = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

/**
 * Fills `days` days, today and the days before it, for `email`.
 * @param {object} opts
 * @param {import('mongodb').Collection} opts.collection  kv_store
 * @param {(log: object) => object} opts.daySummary       the server's day totals function
 * @param {string} opts.email
 * @param {number} opts.days                               1..365
 * @param {string} [opts.today]                            YYYY-MM-DD; defaults to the server's date
 */
async function seedSampleData({ collection, daySummary, email, days, today = serverToday() }) {
  const userId = String(email).trim().toLowerCase();
  const prefix = `${userId}:${LOG_PREFIX}`;
  const dates = Array.from({ length: days }, (_, i) => dateKey(today, i)); // newest first

  const goalsDoc = await collection.findOne({ key: `${userId}:macro_goals` }, { projection: { value: 1 } });
  const goal = Number(goalsDoc?.value?.calories) || 2000;

  const existing = await collection
    .find({ key: { $in: dates.map((d) => prefix + d) } }, { projection: { _id: 0, key: 1 } })
    .toArray();
  const taken = new Set(existing.map((d) => d.key.slice(prefix.length)));
  const toFill = dates.filter((d) => !taken.has(d));

  let collisions = 0;
  if (toFill.length) {
    const docs = toFill.map((date) => {
      const log = buildSampleDay(date, goal);
      return { key: prefix + date, userId, value: log, summary: daySummary(log) };
    });
    try {
      await collection.insertMany(docs, { ordered: false });
    } catch (err) {
      // A day logged by the user in the meantime wins: ignore only duplicate-key errors.
      const errors = err.writeErrors || (err.code === 11000 ? [err] : []);
      if (!errors.length || !errors.every((e) => e.code === 11000)) throw err;
      collisions = errors.length;
    }
  }

  return {
    email: userId,
    from: dates[dates.length - 1],
    to: dates[0],
    goal,
    filled: toFill.length - collisions,
    skipped: [...taken].sort(), // days that already had a log
  };
}

module.exports = { seedSampleData, MAX_DAYS, SAMPLE_PREFIX };
