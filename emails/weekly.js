/**
 * The weekly report's numbers and Milo's one tip, from a user's day logs (pure, for tests).
 * A week is Monday to Sunday in the user's time zone; averages are over the days logged.
 */

const { daySummary } = require('../lib/day-summary');
const { addDays } = require('../notifications/time');

const MIN_DAYS = 2;
const MAIN_MEALS = ['Breakfast', 'Lunch', 'Dinner'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** "21–27 Dec", or "29 Dec – 4 Jan" across months. */
function weekRange(start) {
  const end = addDays(start, 6);
  const [, m1, d1] = start.split('-').map(Number);
  const [, m2, d2] = end.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`;
}

const mealOf = (log, name) => (log?.meals || []).find((m) => m?.name === name && Array.isArray(m.items) && m.items.length);
const sum = (items, f) => items.reduce((t, i) => t + (Number(i?.macros?.[f]) || 0), 0);
const round1 = (n) => Math.round(n * 10) / 10;

/** Averages over the days with food. */
function averages(summaries) {
  const n = summaries.length || 1;
  return {
    calories: Math.round(summaries.reduce((t, s) => t + s.calories, 0) / n),
    protein: Math.round(summaries.reduce((t, s) => t + s.protein, 0) / n),
    water: round1(summaries.reduce((t, s) => t + s.water, 0) / n),
  };
}

/** The one thing Milo says: the biggest gap first, else praise. */
function pickInsight({ logged, avg, goals, days }) {
  const meals = MAIN_MEALS.map((name) => {
    const had = logged.map((d) => mealOf(d.log, name)).filter(Boolean);
    return {
      name,
      missing: logged.length - had.length,
      protein: had.length ? sum(had.flatMap((m) => m.items), 'protein') / had.length : null,
      calories: had.length ? sum(had.flatMap((m) => m.items), 'calories') / had.length : null,
      had: had.length,
    };
  });
  const try_ = (text) => ({ title: 'Next week, try this', text });

  if (goals.protein > 0 && avg.protein < goals.protein * 0.9) {
    const low = meals.filter((m) => m.had >= 2).sort((a, b) => a.protein - b.protein)[0];
    const gap = Math.round(goals.protein - avg.protein);
    if (low) return try_(`${low.name} brought the least protein, ${Math.round(low.protein)} g on average. Eggs, curd or paneer there would close most of your ${gap} g gap.`);
    return try_(`Protein averaged ${avg.protein} g, ${gap} g short of your goal. Add a protein-rich food to one meal a day.`);
  }
  const skipped = meals.filter((m) => m.missing >= 3).sort((a, b) => b.missing - a.missing)[0];
  if (skipped) return try_(`${skipped.name} was missing on ${skipped.missing} days. Even a small one makes the rest of the day easier.`);
  if (goals.water > 0 && avg.water < goals.water * 0.8) {
    return try_(`Water averaged ${avg.water.toFixed(1)} L of ${goals.water} L. A glass with each meal would get you there.`);
  }
  const overDays = days.filter((d) => d.over).length;
  if (overDays >= 3) {
    const big = meals.filter((m) => m.had).sort((a, b) => b.calories - a.calories)[0];
    return try_(`Calories went over on ${overDays} days${big ? `, and ${big.name.toLowerCase()} was the biggest meal` : ''}. A smaller portion there is the easiest fix.`);
  }
  const hit = days.filter((d) => d.proteinHit).length;
  return { title: "Milo's note", text: `Protein goal hit on ${hit} ${hit === 1 ? 'day' : 'days'} and calories close to goal. Keep the same rhythm next week.` };
}

/**
 * @param weekStart  Monday, YYYY-MM-DD
 * @param logs       { 'YYYY-MM-DD': dailyLog } covering this week and the one before
 * @param goals      { calories, protein } (macro_goals)
 * @param waterGoal  litres
 * @returns the report, or null when fewer than MIN_DAYS days were logged
 */
function weekReport({ weekStart, logs, goals = {}, waterGoal = 3 }) {
  const g = { calories: Number(goals.calories) || 2000, protein: Number(goals.protein) || 0, water: Number(waterGoal) || 3 };
  const days = LABELS.map((label, i) => {
    const date = addDays(weekStart, i);
    const log = logs[date] || null;
    const s = daySummary(log);
    const logged = s.items > 0;
    return {
      date, label, log, logged,
      calories: Math.round(s.calories),
      protein: s.protein,
      water: s.water,
      over: logged && s.calories > g.calories * 1.1,
      proteinHit: logged && g.protein > 0 && s.protein >= g.protein,
    };
  });
  const logged = days.filter((d) => d.logged);
  if (logged.length < MIN_DAYS) return null;
  const avg = averages(logged.map((d) => ({ calories: d.calories, protein: d.protein, water: d.water })));

  // Protein against the week before (only when that week had enough days to compare).
  const before = LABELS.map((_, i) => daySummary(logs[addDays(weekStart, i - 7)] || null)).filter((s) => s.items > 0);
  const prevProtein = before.length >= MIN_DAYS ? averages(before).protein : 0;
  const proteinChange = prevProtein > 0 ? Math.round(((avg.protein - prevProtein) / prevProtein) * 100) : null;

  const proteinDays = days.filter((d) => d.proteinHit).length;
  const range = weekRange(weekStart);
  const up = proteinChange !== null && proteinChange >= 5;
  const subject = `Your week: ${logged.length} of 7 days logged${up ? `, protein up ${proteinChange}%` : ''}`;
  const heroSub = `Your week, ${range}.${up ? ` Protein up ${proteinChange}%.` : g.protein > 0 ? ` Protein goal hit ${proteinDays} of 7 days.` : ''}`;
  return {
    weekStart,
    range,
    daysLogged: logged.length,
    avg,
    goals: g,
    days: days.map(({ log, ...d }) => d),
    proteinDays,
    proteinChange,
    insight: pickInsight({ logged, avg, goals: g, days }),
    subject,
    heroSub,
    mood: proteinDays >= 4 || logged.length >= 6 ? 'proud' : 'happy',
  };
}

module.exports = { weekReport, weekRange, MIN_DAYS };
