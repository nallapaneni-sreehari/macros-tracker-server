/**
 * What a user wants to be notified about. The app saves these in its settings
 * (kv_store key "<email>:app_settings"), so they sync like every other setting:
 *   remindersEnabled       master switch; on unless the user turned it off (missing = on)
 *   mealReminders          { Breakfast: '10:30', Lunch: '14:30', Snack: null, Dinner: '21:30' }
 *                          remind after this local time if nothing is logged; null = off
 *   waterReminderEvery     minutes between water reminders (60, 90, 120, 180); null = off; missing = 120
 *   waterGoal              litres a day (water reminders stop once it's reached)
 *   defaultMeals           the meals the user tracks; only these get reminders
 * The name comes from "<email>:user_profile".
 */

const DEFAULT_MEAL_REMINDERS = Object.freeze({ Breakfast: '10:30', Lunch: '14:30', Snack: null, Dinner: '21:30' });
/** Water reminders only in the day: from 8 AM, the last one by 9 PM. */
const WATER_WINDOW = Object.freeze({ start: '08:00', end: '21:00' });
const WATER_INTERVALS = [60, 90, 120, 180];
const DEFAULT_WATER_EVERY = 120;
const DEFAULT_MEALS = ['Breakfast', 'Lunch', 'Dinner'];
/** At most this many meal reminders a user gets in one local day. */
const DEFAULT_DAILY_CAP = 4;

/** Merge stored settings with the defaults (a pure function, easy to test). */
function resolvePreferences(settings, profile) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const stored = s.mealReminders && typeof s.mealReminders === 'object' ? s.mealReminders : {};
  const mealReminders = { ...DEFAULT_MEAL_REMINDERS };
  Object.keys(stored).forEach((meal) => {
    const v = stored[meal];
    mealReminders[meal] = typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : null;
  });
  const every = s.waterReminderEvery === undefined ? DEFAULT_WATER_EVERY : Number(s.waterReminderEvery);
  return {
    enabled: s.remindersEnabled !== false,
    meals: Array.isArray(s.defaultMeals) && s.defaultMeals.length ? s.defaultMeals.map(String) : DEFAULT_MEALS,
    mealReminders,
    waterReminderEvery: WATER_INTERVALS.includes(every) ? every : null,
    waterGoal: Number(s.waterGoal) > 0 ? Number(s.waterGoal) : 3,
    dailyCap: DEFAULT_DAILY_CAP,
    name: profile && typeof profile.name === 'string' ? profile.name.trim().split(/\s+/)[0] || '' : '',
  };
}

function createPreferenceStore(db, { collection = 'kv_store' } = {}) {
  const col = db.collection(collection);
  return {
    /** One user's preferences, with defaults filled in. */
    async forUser(userId) {
      const docs = await col
        .find({ key: { $in: [`${userId}:app_settings`, `${userId}:user_profile`] } }, { projection: { _id: 0, key: 1, value: 1 } })
        .toArray();
      const byKey = Object.fromEntries(docs.map((d) => [d.key.slice(userId.length + 1), d.value]));
      return resolvePreferences(byKey.app_settings, byKey.user_profile);
    },
  };
}

module.exports = { DEFAULT_MEAL_REMINDERS, WATER_WINDOW, WATER_INTERVALS, DEFAULT_MEALS, DEFAULT_DAILY_CAP, resolvePreferences, createPreferenceStore };
